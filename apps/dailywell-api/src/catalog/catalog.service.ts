import { BadRequestException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { BomCostRow, CostingService } from './costing.service.js';
import type pg from 'pg';

interface AuthContext {
  userCode: string;
  shopCode: string;
  role: string;
  branchCode: string;
}

@Injectable()
export class CatalogService {
  constructor(private readonly database: DatabaseService) {}

  async listIngredients(context: AuthContext) {
    const result = await this.database.query(
      `SELECT ingredient_id, item_code, shop_code, item_name, item_scope,
              purchase_unit, purchase_cost_thb, pack_to_recipe_qty,
              recipe_unit, yield_percent, image_url
       FROM dailywell.ingredients_catalog
       WHERE shop_code = $1 AND is_deleted = FALSE
       ORDER BY item_code`,
      [context.shopCode],
    );

    if (context.role === 'CASHIER' || context.role === 'KITCHEN_PREP') {
      return result.rows.map((row: Record<string, unknown>) => {
        const { purchase_cost_thb, pack_to_recipe_qty, yield_percent, ...publicRow } = row;
        return publicRow;
      });
    }
    return result.rows;
  }

  async createIngredient(context: AuthContext, body: Record<string, unknown>) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequestException('Invalid ingredient');
    const itemCode = typeof body.item_code === 'string' ? body.item_code.trim() : '';
    if (!itemCode || itemCode.length > 40 || typeof body.item_scope !== 'string' || !['INGREDIENT', 'PACKAGING'].includes(body.item_scope)) throw new BadRequestException('Invalid item code or scope');
    const { item_code, item_scope, ...fields } = body;
    const validated = this.validateIngredientFields(fields);
    if (!validated.item_name) throw new BadRequestException('item_name is required');
    return this.database.transaction(async (client) => {
      const result = await client.query(
        `INSERT INTO dailywell.ingredients_catalog
         (item_code, shop_code, item_name, item_scope, purchase_unit, purchase_cost_thb, pack_to_recipe_qty, recipe_unit, yield_percent, image_url)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (item_code) DO NOTHING RETURNING *`,
        [itemCode, context.shopCode, validated.item_name, item_scope, validated.purchase_unit ?? 'kg', validated.purchase_cost_thb ?? 0, validated.pack_to_recipe_qty ?? 1000, validated.recipe_unit ?? 'g', validated.yield_percent ?? 100, validated.image_url ?? null],
      );
      if (!result.rows.length) throw new BadRequestException('Item code is already in use');
      await this.audit(context, 'CREATE_INGREDIENT', 'ingredients_catalog', itemCode, result.rows[0], client);
      return result.rows[0];
    });
  }

  async patchIngredient(context: AuthContext, itemCode: string, body: Record<string, unknown>) {
    const values = this.validateIngredientFields(body);
    const entries = Object.entries(values);
    if (!entries.length) throw new BadRequestException('No changes provided');
    return this.database.transaction(async (client) => {
      const setClause = entries.map(([key], index) => `${key}=$${index + 3}`).join(', ');
      const result = await client.query(
        `UPDATE dailywell.ingredients_catalog SET ${setClause}, updated_at=NOW()
         WHERE shop_code=$1 AND item_code=$2 AND is_deleted=FALSE RETURNING *`,
        [context.shopCode, itemCode, ...entries.map(([, value]) => value)],
      );
      if (!result.rows.length) throw new BadRequestException('Item not found');
      await this.audit(context, 'UPDATE_INGREDIENT', 'ingredients_catalog', itemCode, result.rows[0], client);
      return result.rows[0];
    });
  }

  private validateIngredientFields(body: Record<string, unknown>) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequestException('Invalid ingredient');
    const result: Record<string, string | number | null> = {};
    const stringFields: Record<string, number> = { item_name: 200, purchase_unit: 32, recipe_unit: 32 };
    const numericFields = ['purchase_cost_thb', 'pack_to_recipe_qty', 'yield_percent'];
    for (const [key, raw] of Object.entries(body)) {
      if (Object.hasOwn(stringFields, key)) {
        if (typeof raw !== 'string' || !raw.trim() || raw.trim().length > stringFields[key]) throw new BadRequestException(`Invalid ${key}`);
        result[key] = raw.trim();
      } else if (numericFields.includes(key)) {
        if ((typeof raw !== 'number' && typeof raw !== 'string') || (typeof raw === 'string' && !raw.trim())) throw new BadRequestException(`Invalid ${key}`);
        const value = Number(raw);
        if (!Number.isFinite(value) || value < 0 || (key === 'pack_to_recipe_qty' && value < 0.0001) || (key === 'yield_percent' && (value < 0.01 || value > 100)) || (key !== 'yield_percent' && value > 99999999.9999)) throw new BadRequestException(`Invalid ${key}`);
        result[key] = value;
      } else if (key === 'image_url') {
        if (raw !== null && typeof raw !== 'string') throw new BadRequestException('Invalid image_url');
        const value = typeof raw === 'string' ? raw.trim() : '';
        if (value) {
          try { const url = new URL(value); if (value.length > 2048 || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Invalid URL'); }
          catch { throw new BadRequestException('Invalid image_url'); }
        }
        result[key] = value || null;
      } else throw new BadRequestException(`Unsupported field ${key}`);
    }
    return result;
  }

  async listMenus(context: AuthContext) {
    const result = await this.database.query(
      `SELECT menu_id, menu_code, shop_code, menu_name, category, container_type,
              serving_unit, pos_price_thb, delivery_price_thb,
              target_gp_percent, image_url, is_active
       FROM dailywell.menu_items
       WHERE shop_code = $1 AND is_deleted = FALSE
       ORDER BY menu_code`,
      [context.shopCode],
    );

    if (context.role === 'CASHIER') {
      return result.rows.map((row: Record<string, unknown>) => {
        const { target_gp_percent, delivery_price_thb, ...publicRow } = row;
        return publicRow;
      });
    }
    return result.rows;
  }

  async createMenu(context: AuthContext, body: Record<string, unknown>) {
    if (!body.menu_code || !body.menu_name || !body.category) {
      throw new BadRequestException('menu_code, menu_name and category are required');
    }

    const result = await this.database.query(
      `INSERT INTO dailywell.menu_items
       (menu_code, shop_code, menu_name, category, container_type, serving_unit,
        pos_price_thb, delivery_price_thb, target_gp_percent, image_url, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING *`,
      [
        body.menu_code, context.shopCode, body.menu_name, body.category,
        body.container_type ?? 'BOX', body.serving_unit ?? 'กล่อง',
        body.pos_price_thb ?? 65, body.delivery_price_thb ?? 75,
        body.target_gp_percent ?? 49.47, body.image_url ?? null,
        body.is_active ?? true,
      ],
    );

    await this.audit(context, 'CREATE_MENU', 'menu_items', String(body.menu_code), body);
    return result.rows[0];
  }

  async patchMenu(context: AuthContext, menuCode: string, body: Record<string, unknown>) {
    if (!body || Object.keys(body).length === 0) throw new BadRequestException('No changes provided');

    const allowed = new Set([
      'menu_name', 'category', 'container_type', 'serving_unit', 'pos_price_thb',
      'delivery_price_thb', 'target_gp_percent', 'image_url', 'is_active',
    ]);
    const entries = Object.entries(body).filter(([key]) => allowed.has(key));
    if (!entries.length) throw new BadRequestException('No supported changes provided');

    const setClause = entries.map((entry, index) => `${entry[0]} = $${index + 3}`).join(', ');
    const result = await this.database.query(
      `UPDATE dailywell.menu_items
       SET ${setClause}, updated_at = NOW()
       WHERE shop_code = $1 AND menu_code = $2 AND is_deleted = FALSE
       RETURNING *`,
      [context.shopCode, menuCode, ...entries.map((entry) => entry[1])],
    );

    if (!result.rows.length) throw new BadRequestException('Menu not found');
    await this.audit(context, 'UPDATE_MENU', 'menu_items', menuCode, body);
    return result.rows[0];
  }

  async getBom(context: AuthContext, menuCode: string) {
    const result = await this.database.query(
      `SELECT b.bom_id, b.menu_code, b.item_code, i.item_name, i.item_scope,
              b.qty_per_unit, b.recipe_unit, b.waste_percent,
              i.purchase_cost_thb, i.pack_to_recipe_qty, i.yield_percent,
              i.image_url
       FROM dailywell.recipe_bom b
       JOIN dailywell.ingredients_catalog i ON i.item_code = b.item_code
       WHERE b.shop_code = $1 AND b.menu_code = $2 AND b.is_deleted = FALSE
       ORDER BY b.bom_id`,
      [context.shopCode, menuCode],
    );

    if (context.role === 'CASHIER' || context.role === 'KITCHEN_PREP') {
      return result.rows.map((row: Record<string, unknown>) => {
        const { purchase_cost_thb, pack_to_recipe_qty, yield_percent, ...publicRow } = row;
        return publicRow;
      });
    }
    return result.rows;
  }

  async putBom(context: AuthContext, menuCode: string, lines: unknown[]) {
    if (!Array.isArray(lines)) throw new BadRequestException('lines must be an array');

    return this.database.transaction(async (client) => {
      const menu = await client.query(
        `SELECT menu_code FROM dailywell.menu_items
         WHERE shop_code = $1 AND menu_code = $2 AND is_deleted = FALSE`,
        [context.shopCode, menuCode],
      );
      if (!menu.rows.length) throw new BadRequestException('Menu not found');

      await client.query(
        `UPDATE dailywell.recipe_bom SET is_deleted = TRUE, deleted_at = NOW(), deleted_by = $1
         WHERE shop_code = $2 AND menu_code = $3 AND is_deleted = FALSE`,
        [context.userCode, context.shopCode, menuCode],
      );

      const saved: Array<Record<string, unknown>> = [];
      for (const raw of lines) {
        const line = raw as Record<string, unknown>;
        const itemCode = String(line.item_code ?? '');
        const qty = Number(line.qty_per_unit);
        const waste = Number(line.waste_percent ?? 0);
        if (!itemCode || qty <= 0 || waste < 0 || waste >= 100) {
          throw new BadRequestException('Invalid BOM line');
        }

        const item = await client.query(
          `SELECT item_code FROM dailywell.ingredients_catalog
           WHERE shop_code = $1 AND item_code = $2 AND is_deleted = FALSE`,
          [context.shopCode, itemCode],
        );
        if (!item.rows.length) throw new BadRequestException(`Ingredient not found: ${itemCode}`);

        const result: { rows: Array<Record<string, unknown>> } = await client.query(
          `INSERT INTO dailywell.recipe_bom
           (shop_code, menu_code, item_code, qty_per_unit, recipe_unit, waste_percent)
           VALUES ($1,$2,$3,$4,$5,$6)
           RETURNING *`,
          [context.shopCode, menuCode, itemCode, qty, line.recipe_unit ?? 'g', waste],
        );
        saved.push(result.rows[0]);
      }

      await this.audit(context, 'PUT_MENU_BOM', 'recipe_bom', menuCode, { lineCount: saved.length });
      return saved;
    });
  }

  async calculateMenuCost(context: AuthContext, menuCode: string) {
    if (context.role === 'CASHIER') {
      throw new BadRequestException('Costing is not available for CASHIER');
    }

    const menuResult = await this.database.query(
      `SELECT menu_code, pos_price_thb, delivery_price_thb, target_gp_percent
       FROM dailywell.menu_items
       WHERE shop_code = $1 AND menu_code = $2 AND is_deleted = FALSE`,
      [context.shopCode, menuCode],
    );
    if (!menuResult.rows.length) throw new BadRequestException('Menu not found');

    const bomResult = await this.database.query<BomCostRow>(
      `SELECT i.purchase_cost_thb, i.pack_to_recipe_qty, b.qty_per_unit,
              i.yield_percent, b.waste_percent
       FROM dailywell.recipe_bom b
       JOIN dailywell.ingredients_catalog i ON i.item_code = b.item_code
       WHERE b.shop_code = $1 AND b.menu_code = $2 AND b.is_deleted = FALSE`,
      [context.shopCode, menuCode],
    );

    const cost = CostingService.calculateBomCost(bomResult.rows);
    const menu = menuResult.rows[0] as Record<string, unknown>;
    const posPrice = Number(menu.pos_price_thb);
    const deliveryPrice = Number(menu.delivery_price_thb);

    return {
      menu_code: menuCode,
      ingredient_and_packaging_cost: cost,
      pos_price_thb: posPrice,
      pos_gp_percent: CostingService.calculateGp(posPrice, cost),
      delivery_price_thb: deliveryPrice,
      delivery_gp_percent: CostingService.calculateGp(deliveryPrice, cost),
      target_gp_percent: Number(menu.target_gp_percent),
    };
  }

  private async audit(context: AuthContext, action: string, table: string, targetId: string, afterData: unknown, client?: pg.PoolClient) {
    const sql = `INSERT INTO dailywell.audit_logs
       (shop_code, branch_code, actor_user_code, actor_role_code, action_type, target_table, target_id, after_data)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`;
    const values = [context.shopCode, context.branchCode, context.userCode, context.role, action, table, targetId, JSON.stringify(afterData)];
    if (client) await client.query(sql, values);
    else await this.database.query(sql, values);
  }
}
