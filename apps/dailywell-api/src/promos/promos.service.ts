import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import type pg from 'pg';
import { DatabaseService } from '../database/database.service.js';
import { CartLine, PromoEvaluator, PromoPackage } from './promo-evaluator.js';

interface AuthContext { userCode: string; shopCode: string; role: string; branchCode: string }

@Injectable()
export class PromosService {
  constructor(private readonly database: DatabaseService) {}

  async list(context: AuthContext) {
    const result = await this.database.query(
      `SELECT p.*, COALESCE(json_agg(json_build_object(
         'promo_item_id', i.promo_item_id, 'menu_code', i.menu_code,
         'role_in_promo', i.role_in_promo, 'required_qty', i.required_qty,
         'deduct_bom_stock', i.deduct_bom_stock
       ) ORDER BY i.promo_item_id) FILTER (WHERE i.promo_item_id IS NOT NULL), '[]') AS items
       FROM dailywell.product_promo_packages p
       LEFT JOIN dailywell.product_promo_package_items i ON i.promo_code = p.promo_code
       WHERE p.shop_code = $1 AND p.is_deleted = FALSE
       GROUP BY p.promo_pkg_id
       ORDER BY p.promo_code`,
      [context.shopCode],
    );
    return result.rows;
  }

  async create(context: AuthContext, body: Record<string, unknown>) {
    if (!body.promo_code || !body.promo_name || !body.promo_type) {
      throw new BadRequestException('promo_code, promo_name and promo_type are required');
    }

    return this.database.transaction(async (client) => {
      const promo = await client.query(
        `INSERT INTO dailywell.product_promo_packages
         (promo_code, shop_code, branch_scope, promo_name, promo_type, buy_qty, free_qty,
          discount_type, discount_value, is_active, start_date, end_date)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         RETURNING *`,
        [
          body.promo_code, context.shopCode, body.branch_scope ?? 'ALL', body.promo_name,
          body.promo_type, body.buy_qty ?? 2, body.free_qty ?? 0,
          body.discount_type ?? 'FIXED_AMOUNT', body.discount_value ?? 0,
          body.is_active ?? true, body.start_date ?? null, body.end_date ?? null,
        ],
      );

      await this.replaceItems(client, String(body.promo_code), Array.isArray(body.items) ? body.items : []);
      await this.audit(context, 'CREATE_PROMO_PACKAGE', 'product_promo_packages', String(body.promo_code), body);
      return promo.rows[0];
    });
  }

  async patch(context: AuthContext, promoCode: string, body: Record<string, unknown>) {
    const allowed = new Set([
      'branch_scope', 'promo_name', 'promo_type', 'buy_qty', 'free_qty',
      'discount_type', 'discount_value', 'is_active', 'start_date', 'end_date',
    ]);
    const entries = Object.entries(body).filter(([key]) => allowed.has(key));
    if (!entries.length && !Array.isArray(body.items)) throw new BadRequestException('No supported changes provided');

    return this.database.transaction(async (client) => {
      let promoRow: Record<string, unknown> | undefined;
      if (entries.length) {
        const setClause = entries.map((entry, index) => `${entry[0]} = $${index + 3}`).join(', ');
        const result: { rows: Array<Record<string, unknown>> } = await client.query(
          `UPDATE dailywell.product_promo_packages
           SET ${setClause}, updated_at = NOW()
           WHERE shop_code = $1 AND promo_code = $2 AND is_deleted = FALSE
           RETURNING *`,
          [context.shopCode, promoCode, ...entries.map((entry) => entry[1])],
        );
        promoRow = result.rows[0];
      }

      if (!promoRow) {
        const existing = await client.query(
          `SELECT * FROM dailywell.product_promo_packages
           WHERE shop_code = $1 AND promo_code = $2 AND is_deleted = FALSE`,
          [context.shopCode, promoCode],
        );
        promoRow = existing.rows[0];
      }
      if (!promoRow) throw new BadRequestException('Promotion package not found');

      if (Array.isArray(body.items)) {
        await this.replaceItems(client, promoCode, body.items);
      }

      await this.audit(context, 'UPDATE_PROMO_PACKAGE', 'product_promo_packages', promoCode, body);
      return promoRow;
    });
  }

  async evaluate(context: AuthContext, body: { branch_code?: string; cart?: CartLine[] }, client?: pg.PoolClient) {
    const branchCode = body.branch_code ?? context.branchCode;
    if (context.branchCode !== 'ALL' && branchCode !== context.branchCode) {
      throw new ForbiddenException('Branch outside assigned scope');
    }
    if (branchCode !== 'ALL') {
      const query = 'SELECT branch_code FROM dailywell.branches WHERE shop_code=$1 AND branch_code=$2 AND is_deleted=FALSE';
      const values = [context.shopCode, branchCode];
      const branch = client ? await client.query(query, values) : await this.database.query(query, values);
      if (!branch.rows.length) throw new BadRequestException('Branch not found');
    }
    const cart = body.cart ?? [];
    if (!Array.isArray(cart) || cart.length === 0) return { subtotal: 0, discount: 0, netTotal: 0, promotions: [] };

    const subtotal = cart.reduce((total, line) => total + Number(line.quantity) * Number(line.unitPrice), 0);
    const query = `SELECT p.*, i.menu_code, i.role_in_promo, i.required_qty, i.deduct_bom_stock
       FROM dailywell.product_promo_packages p
       LEFT JOIN dailywell.product_promo_package_items i ON i.promo_code = p.promo_code
       WHERE p.shop_code = $1 AND p.is_active = TRUE AND p.is_deleted = FALSE
         AND (p.branch_scope = 'ALL' OR p.branch_scope = $2)
         AND (p.start_date IS NULL OR p.start_date <= CURRENT_DATE)
         AND (p.end_date IS NULL OR p.end_date >= CURRENT_DATE)`;
    const values = [context.shopCode, branchCode];
    const promos = client ? await client.query(query, values) : await this.database.query(query, values);

    const grouped = new Map<string, PromoPackage>();
    for (const row of promos.rows as Array<Record<string, unknown>>) {
      const code = String(row.promo_code);
      if (!grouped.has(code)) {
        grouped.set(code, {
          promoCode: code,
          promoName: String(row.promo_name),
          promoType: row.promo_type as PromoPackage['promoType'],
          buyQty: Number(row.buy_qty),
          freeQty: Number(row.free_qty),
          discountType: row.discount_type as PromoPackage['discountType'],
          discountValue: Number(row.discount_value),
          items: [],
        });
      }
      if (row.menu_code) {
        grouped.get(code)?.items.push({
          menuCode: String(row.menu_code),
          role: row.role_in_promo as 'REQUIRED' | 'ELIGIBLE_BUY' | 'FREE_REWARD',
          requiredQty: Number(row.required_qty),
        });
      }
    }

    const promotions = Array.from(grouped.values())
      .map((promo) => PromoEvaluator.evaluate(cart, promo))
      .filter((result): result is NonNullable<typeof result> => result !== null);

    const discount = Math.round((promotions.reduce((sum, promo) => sum + promo.discount, 0) + Number.EPSILON) * 100) / 100;
    const netTotal = PromoEvaluator.capNet(subtotal, discount);
    return { subtotal, discount, netTotal, promotions };
  }

  private async replaceItems(client: any, promoCode: string, items: unknown[]) {
    await client.query(
      `DELETE FROM dailywell.product_promo_package_items WHERE promo_code = $1`,
      [promoCode],
    );
    for (const raw of items) {
      const item = raw as Record<string, unknown>;
      if (!item.menu_code) throw new BadRequestException('menu_code is required for promotion items');
      await client.query(
        `INSERT INTO dailywell.product_promo_package_items
         (promo_code, menu_code, role_in_promo, required_qty, deduct_bom_stock)
         VALUES ($1,$2,$3,$4,$5)`,
        [
          promoCode, item.menu_code, item.role_in_promo ?? 'REQUIRED',
          item.required_qty ?? 1, item.deduct_bom_stock ?? true,
        ],
      );
    }
  }

  private async audit(context: AuthContext, action: string, table: string, targetId: string, afterData: unknown) {
    await this.database.query(
      `INSERT INTO dailywell.audit_logs
       (shop_code, branch_code, actor_user_code, actor_role_code, action_type,
        target_table, target_id, after_data)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
      [context.shopCode, context.branchCode, context.userCode, context.role, action, table, targetId, JSON.stringify(afterData)],
    );
  }
}
