import { BadRequestException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';

interface AuthContext {
  userCode: string;
  shopCode: string;
  role: string;
  branchCode: string;
}

@Injectable()
export class InventoryService {
  constructor(private readonly database: DatabaseService) {}

  async list(context: AuthContext, branchCode?: string) {
    let branchScope = branchCode && branchCode !== 'ALL' ? branchCode : undefined;
    if (context.branchCode !== 'ALL') {
      if (branchScope && context.branchCode !== branchScope) throw new BadRequestException('Branch outside assigned scope');
      branchScope = context.branchCode;
    }

    const result = branchScope
      ? await this.database.query(
          `SELECT i.inventory_id, i.shop_code, i.branch_code, i.ingredient_id,
                  c.item_name, c.item_scope, c.recipe_unit, i.on_hand_recipe_qty,
                  i.reorder_point_qty, i.storage_location
           FROM dailywell.branch_inventory i
           JOIN dailywell.ingredients_catalog c ON c.ingredient_id = i.ingredient_id
           WHERE i.shop_code = $1 AND i.branch_code = $2 AND i.is_deleted = FALSE
           ORDER BY c.item_scope, i.ingredient_id`,
          [context.shopCode, branchScope],
        )
      : await this.database.query(
          `SELECT i.inventory_id, i.shop_code, i.branch_code, i.ingredient_id,
                  c.item_name, c.item_scope, c.recipe_unit, i.on_hand_recipe_qty,
                  i.reorder_point_qty, i.storage_location
           FROM dailywell.branch_inventory i
           JOIN dailywell.ingredients_catalog c ON c.ingredient_id = i.ingredient_id
           WHERE i.shop_code = $1 AND i.is_deleted = FALSE
           ORDER BY i.branch_code, c.item_scope, i.ingredient_id`,
          [context.shopCode],
        );

    return result.rows;
  }

  async updateSettings(context: AuthContext, body: Record<string, unknown>) {
    const branchCode = String(body.branch_code ?? context.branchCode);
    const ingredientId = String(body.ingredient_id ?? '');
    const reorderPoint = Number(body.reorder_point_qty);
    const storageLocation = body.storage_location;
    if (
      branchCode === 'ALL' ||
      !/^[1-9][0-9]*$/.test(ingredientId) ||
      !Number.isFinite(reorderPoint) ||
      reorderPoint < 0 ||
      reorderPoint > 9999999999.9999 ||
      typeof storageLocation !== 'string' ||
      storageLocation.length > 120
    ) throw new BadRequestException('Invalid inventory settings');
    if (context.branchCode !== 'ALL' && context.branchCode !== branchCode) {
      throw new BadRequestException('Branch outside assigned scope');
    }

    return this.database.transaction(async (client) => {
      const branch = await client.query(
        `SELECT branch_code FROM dailywell.branches
         WHERE shop_code=$1 AND branch_code=$2 AND is_deleted=FALSE`,
        [context.shopCode, branchCode],
      );
      if (!branch.rows.length) throw new BadRequestException('Branch not found');
      const item = await client.query(
        `SELECT ingredient_id FROM dailywell.ingredients_catalog
         WHERE shop_code=$1 AND ingredient_id=$2 AND is_deleted=FALSE`,
        [context.shopCode, ingredientId],
      );
      if (!item.rows.length) throw new BadRequestException('Ingredient not found');

      const result = await client.query(
        `INSERT INTO dailywell.branch_inventory
         (shop_code, branch_code, ingredient_id, on_hand_recipe_qty,
          reorder_point_qty, storage_location)
         VALUES ($1,$2,$3,0,$4,$5)
         ON CONFLICT (branch_code, ingredient_id) DO UPDATE SET
           reorder_point_qty=EXCLUDED.reorder_point_qty,
           storage_location=EXCLUDED.storage_location,
           updated_at=NOW()
         RETURNING inventory_id, shop_code, branch_code, ingredient_id,
                   on_hand_recipe_qty, reorder_point_qty, storage_location`,
        [context.shopCode, branchCode, ingredientId, reorderPoint, storageLocation.trim()],
      );
      await client.query(
        `INSERT INTO dailywell.audit_logs
         (shop_code, branch_code, actor_user_code, actor_role_code, action_type,
          target_table, target_id, after_data)
         VALUES ($1,$2,$3,$4,'UPDATE_INVENTORY_SETTINGS','branch_inventory',$5,$6::jsonb)`,
        [
          context.shopCode, branchCode, context.userCode, context.role, ingredientId,
          JSON.stringify({ reorderPoint, storageLocation: storageLocation.trim() }),
        ],
      );
      return result.rows[0];
    });
  }

  async movement(context: AuthContext, body: Record<string, unknown>) {
    const branchCode = String(body.branch_code ?? context.branchCode);
    const ingredientId = String(body.ingredient_id ?? '');
    const quantity = Number(body.qty_delta);
    const movementType = String(body.movement_type ?? '');
    if (branchCode === 'ALL') throw new BadRequestException('Select a branch');
    if (context.branchCode !== 'ALL' && context.branchCode !== branchCode) {
      throw new BadRequestException('Branch outside assigned scope');
    }

    const allowedTypes = new Set([
      'PURCHASE_IN', 'SALE_DEDUCT', 'TRANSFER_IN', 'TRANSFER_OUT',
      'WASTE_ADJ', 'PKG_DEDUCT', 'PROMO_FREE_DEDUCT',
    ]);

    if (!/^[1-9][0-9]*$/.test(ingredientId) || !Number.isFinite(quantity) || quantity === 0 || !allowedTypes.has(movementType)) {
      throw new BadRequestException('Invalid stock movement');
    }

    return this.database.transaction(async (client) => {
      const branch = await client.query(
        `SELECT branch_code FROM dailywell.branches
         WHERE shop_code = $1 AND branch_code = $2 AND is_deleted = FALSE`,
        [context.shopCode, branchCode],
      );
      if (!branch.rows.length) throw new BadRequestException('Branch not found');

      const item = await client.query(
        `SELECT ingredient_id FROM dailywell.ingredients_catalog
         WHERE shop_code = $1 AND ingredient_id = $2 AND is_deleted = FALSE`,
        [context.shopCode, ingredientId],
      );
      if (!item.rows.length) throw new BadRequestException('Ingredient not found');

      if (quantity < 0) {
        const inventory = await client.query(
          `SELECT on_hand_recipe_qty FROM dailywell.branch_inventory
           WHERE shop_code = $1 AND branch_code = $2 AND ingredient_id = $3
           FOR UPDATE`,
          [context.shopCode, branchCode, ingredientId],
        );
        const onHand = Number(inventory.rows[0]?.on_hand_recipe_qty ?? 0);
        if (onHand + quantity < 0) throw new BadRequestException('Insufficient stock');
      }

      const result: { rows: Array<Record<string, unknown>> } = await client.query(
        `INSERT INTO dailywell.branch_inventory
         (shop_code, branch_code, ingredient_id, on_hand_recipe_qty, reorder_point_qty)
         VALUES ($1,$2,$3,GREATEST(0,$4),$5)
         ON CONFLICT (branch_code, ingredient_id) DO UPDATE SET
           on_hand_recipe_qty = GREATEST(0, branch_inventory.on_hand_recipe_qty + $4),
           reorder_point_qty = GREATEST(branch_inventory.reorder_point_qty, EXCLUDED.reorder_point_qty),
           updated_at = NOW()
         RETURNING inventory_id, shop_code, branch_code, ingredient_id,
                   on_hand_recipe_qty, reorder_point_qty`,
        [context.shopCode, branchCode, ingredientId, quantity, body.reorder_point_qty ?? 0],
      );

      await client.query(
        `INSERT INTO dailywell.stock_movements
         (shop_code, branch_code, ingredient_id, movement_type, qty_delta,
          reference_code, note, actor_user_code)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          context.shopCode, branchCode, ingredientId, movementType, quantity,
          body.reference_code ?? null, body.note ?? null, context.userCode,
        ],
      );

      await client.query(
        `INSERT INTO dailywell.audit_logs
         (shop_code, branch_code, actor_user_code, actor_role_code, action_type,
          target_table, target_id, after_data)
         VALUES ($1,$2,$3,$4,'STOCK_MOVEMENT','stock_movements',$5,$6::jsonb)`,
        [
          context.shopCode, branchCode, context.userCode, context.role, ingredientId,
          JSON.stringify({ branchCode, ingredientId, movementType, quantity }),
        ],
      );

      return result.rows[0];
    });
  }

  async transfer(context: AuthContext, body: Record<string, unknown>) {
    const fromBranch = String(body.from_branch_code ?? '');
    const toBranch = String(body.to_branch_code ?? '');
    const ingredientId = String(body.ingredient_id ?? '');
    const quantity = Number(body.quantity);

    if (!fromBranch || !toBranch || fromBranch === toBranch || !/^[1-9][0-9]*$/.test(ingredientId) || !Number.isFinite(quantity) || quantity <= 0) {
      throw new BadRequestException('Invalid stock transfer');
    }

    if (context.branchCode !== 'ALL' && context.branchCode !== fromBranch) {
      throw new BadRequestException('Branch outside assigned scope');
    }

    return this.database.transaction(async (client) => {
      const branches = await client.query(
        `SELECT branch_code FROM dailywell.branches
         WHERE shop_code = $1 AND branch_code = ANY($2::varchar[]) AND is_deleted = FALSE
         FOR UPDATE`,
        [context.shopCode, [fromBranch, toBranch]],
      );
      if (branches.rows.length !== 2) throw new BadRequestException('Transfer branches not found');

      const source = await client.query(
        `SELECT on_hand_recipe_qty FROM dailywell.branch_inventory
         WHERE shop_code = $1 AND branch_code = $2 AND ingredient_id = $3
         FOR UPDATE`,
        [context.shopCode, fromBranch, ingredientId],
      );
      const sourceQty = Number(source.rows[0]?.on_hand_recipe_qty ?? 0);
      if (sourceQty < quantity) throw new BadRequestException('Insufficient stock');

      await client.query(
        `INSERT INTO dailywell.branch_inventory
         (shop_code, branch_code, ingredient_id, on_hand_recipe_qty)
         VALUES ($1,$2,$3,0)
         ON CONFLICT (branch_code, ingredient_id) DO UPDATE SET
           on_hand_recipe_qty = branch_inventory.on_hand_recipe_qty,
           updated_at = NOW()`,
        [context.shopCode, fromBranch, ingredientId],
      );
      await client.query(
        `UPDATE dailywell.branch_inventory
         SET on_hand_recipe_qty = on_hand_recipe_qty - $1, updated_at = NOW()
         WHERE shop_code = $2 AND branch_code = $3 AND ingredient_id = $4`,
        [quantity, context.shopCode, fromBranch, ingredientId],
      );
      await client.query(
        `INSERT INTO dailywell.branch_inventory
         (shop_code, branch_code, ingredient_id, on_hand_recipe_qty)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (branch_code, ingredient_id) DO UPDATE SET
           on_hand_recipe_qty = branch_inventory.on_hand_recipe_qty + EXCLUDED.on_hand_recipe_qty,
           updated_at = NOW()`,
        [context.shopCode, toBranch, ingredientId, quantity],
      );

      await client.query(
        `INSERT INTO dailywell.stock_movements
         (shop_code, branch_code, ingredient_id, movement_type, qty_delta,
          reference_code, note, actor_user_code)
         VALUES
         ($1,$2,$3,'TRANSFER_OUT',$4,$5,$6,$7),
         ($1,$8,$3,'TRANSFER_IN',$4,$5,$6,$7)`,
        [
          context.shopCode, fromBranch, ingredientId, quantity,
          String(body.reference_code ?? `TR-${Date.now()}`),
          body.note ?? null, context.userCode, toBranch,
        ],
      );

      await client.query(
        `INSERT INTO dailywell.audit_logs
         (shop_code, branch_code, actor_user_code, actor_role_code, action_type,
          target_table, target_id, after_data)
         VALUES ($1,$2,$3,$4,'TRANSFER_STOCK','stock_movements',$5,$6::jsonb)`,
        [
          context.shopCode, fromBranch, context.userCode, context.role, ingredientId,
          JSON.stringify({ fromBranch, toBranch, ingredientId, quantity }),
        ],
      );

      return {
        shopCode: context.shopCode,
        fromBranch,
        toBranch,
        ingredientId,
        quantity,
      };
    });
  }
}
