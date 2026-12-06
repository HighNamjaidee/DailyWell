import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import type pg from 'pg';
import { DatabaseService } from '../database/database.service.js';
import { DeliveryCalculator } from './delivery-calculator.js';

interface AuthContext { userCode: string; shopCode: string; role: string; branchCode: string }

@Injectable()
export class DeliveryService {
  constructor(private readonly database: DatabaseService) {}

  async listFees(context: AuthContext) {
    const result = await this.database.query(
      `SELECT fee_config_id, shop_code, platform_code, gp_rate_percent, vat_percent
       FROM dailywell.platform_fee_configs
       WHERE shop_code=$1 AND is_deleted=FALSE
       ORDER BY platform_code`,
      [context.shopCode],
    );
    return result.rows;
  }

  async putFees(context: AuthContext, rows: unknown[]) {
    if (!Array.isArray(rows) || !rows.length) throw new BadRequestException('fees must be a non-empty array');

    return this.database.transaction(async (client) => {
      const saved: Array<Record<string, unknown>> = [];
      for (const raw of rows) {
        const row = raw as Record<string, unknown>;
        const platformCode = String(row.platform_code ?? '').toUpperCase();
        if (!['LINEMAN', 'GRABFOOD', 'OTHER'].includes(platformCode)) {
          throw new BadRequestException('Invalid platform code');
        }
        const gpRate = Number(row.gp_rate_percent ?? 30);
        const vatRate = Number(row.vat_percent ?? 7);
        if (!Number.isFinite(gpRate) || gpRate < 0 || !Number.isFinite(vatRate) || vatRate < 0) {
          throw new BadRequestException('Invalid fee rate');
        }

        const result: { rows: Array<Record<string, unknown>> } = await client.query(
          `INSERT INTO dailywell.platform_fee_configs
           (shop_code, platform_code, gp_rate_percent, vat_percent)
           VALUES ($1,$2,$3,$4)
           ON CONFLICT (shop_code, platform_code) DO UPDATE SET
             gp_rate_percent=EXCLUDED.gp_rate_percent,
             vat_percent=EXCLUDED.vat_percent,
             updated_at=NOW(), is_deleted=FALSE
           RETURNING *`,
          [context.shopCode, platformCode, gpRate, vatRate],
        );
        saved.push(result.rows[0]);
      }
      await this.audit(context, 'PUT_PLATFORM_FEES', 'platform_fee_configs', 'bulk', { count: saved.length }, client);
      return saved;
    });
  }

  async list(context: AuthContext, branchCode?: string) {
    let scope = branchCode && branchCode !== 'ALL' ? branchCode : undefined;
    if (context.branchCode !== 'ALL') {
      if (scope && scope !== context.branchCode) throw new ForbiddenException('Branch outside assigned scope');
      scope = context.branchCode;
    }
    const result = scope
      ? await this.database.query(
          `SELECT * FROM dailywell.delivery_orders
           WHERE shop_code=$1 AND branch_code=$2 AND is_deleted=FALSE
           ORDER BY ordered_at DESC, delivery_order_id DESC`,
          [context.shopCode, scope],
        )
      : await this.database.query(
          `SELECT * FROM dailywell.delivery_orders
           WHERE shop_code=$1 AND is_deleted=FALSE
           ORDER BY ordered_at DESC, delivery_order_id DESC`,
          [context.shopCode],
        );
    return result.rows.map((row) => this.visibleOrder(context, row));
  }

  async create(context: AuthContext, body: Record<string, unknown>) {
    const branchCode = String(body.branch_code ?? context.branchCode);
    if (branchCode === 'ALL') throw new BadRequestException('Select a branch');
    if (context.branchCode !== 'ALL' && branchCode !== context.branchCode) throw new ForbiddenException('Branch outside assigned scope');

    const platformCode = String(body.platform_code ?? '').toUpperCase();
    if (!['LINEMAN', 'GRABFOOD', 'OTHER'].includes(platformCode)) {
      throw new BadRequestException('Invalid platform code');
    }

    const grossSales = Number(body.gross_sales_thb);
    if (!Number.isFinite(grossSales) || grossSales < 0) throw new BadRequestException('Invalid gross sales');

    const result = await this.database.transaction(async (client) => {
      const branch = await client.query(
        `SELECT branch_code FROM dailywell.branches
         WHERE shop_code=$1 AND branch_code=$2 AND is_deleted=FALSE`,
        [context.shopCode, branchCode],
      );
      if (!branch.rows.length) throw new BadRequestException('Branch not found');

      const fee = await client.query(
        `SELECT gp_rate_percent, vat_percent FROM dailywell.platform_fee_configs
         WHERE shop_code=$1 AND platform_code=$2 AND is_deleted=FALSE`,
        [context.shopCode, platformCode],
      );
      const gpRate = Number(fee.rows[0]?.gp_rate_percent ?? 30);
      const vatRate = Number(fee.rows[0]?.vat_percent ?? 7);
      const amounts = DeliveryCalculator.calculate(grossSales, gpRate, vatRate);

      const externalCode = String(body.external_order_code ?? `DLV-${Date.now()}`);
      const order = await client.query(
        `INSERT INTO dailywell.delivery_orders
         (external_order_code, shop_code, branch_code, platform_code,
          gross_sales_thb, gp_fee_thb, vat_on_fee_thb, net_payout_thb,
          settlement_status, ordered_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,COALESCE($10,NOW()))
         RETURNING *`,
        [externalCode, context.shopCode, branchCode, platformCode, grossSales,
          amounts.gp_fee_thb, amounts.vat_on_fee_thb, amounts.net_payout_thb,
          body.settlement_status ?? 'PENDING', body.ordered_at ?? null],
      );

      await this.audit(context, 'CREATE_DELIVERY_ORDER', 'delivery_orders', externalCode, amounts, client);
      return order.rows[0];
    });
    return this.visibleOrder(context, result);
  }

  async settle(context: AuthContext, deliveryOrderId: number, status: string) {
    if (!['PENDING', 'SETTLED', 'DISPUTED'].includes(status)) {
      throw new BadRequestException('Invalid settlement status');
    }
    const result = await this.database.query(
      `UPDATE dailywell.delivery_orders
       SET settlement_status=$1, updated_at=NOW()
       WHERE delivery_order_id=$2 AND shop_code=$3 AND is_deleted=FALSE
         AND ($4='ALL' OR branch_code=$4)
       RETURNING *`,
      [status, deliveryOrderId, context.shopCode, context.branchCode],
    );
    if (!result.rows.length) throw new BadRequestException('Delivery order not found');
    await this.audit(context, 'SETTLE_DELIVERY_ORDER', 'delivery_orders', String(deliveryOrderId), { status });
    return result.rows[0];
  }

  private visibleOrder(context: AuthContext, row: Record<string, unknown>) {
    if (context.role !== 'CASHIER' && context.role !== 'KITCHEN_PREP') return row;
    const { gp_fee_thb, vat_on_fee_thb, net_payout_thb, ...visible } = row;
    return visible;
  }

  private async audit(context: AuthContext, action: string, table: string, targetId: string, afterData: unknown, client?: pg.PoolClient) {
    const sql = `INSERT INTO dailywell.audit_logs
       (shop_code, branch_code, actor_user_code, actor_role_code, action_type,
        target_table, target_id, after_data)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`;
    const values = [context.shopCode, context.branchCode, context.userCode, context.role, action, table, targetId, JSON.stringify(afterData)];
    if (client) await client.query(sql, values);
    else await this.database.query(sql, values);
  }
}
