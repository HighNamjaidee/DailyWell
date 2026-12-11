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

  private validateImageUrl(value: unknown) {
    if (value == null || value === '') return null;
    if (typeof value !== 'string' || value.length > 2048) throw new BadRequestException('Invalid image_url');
    try {
      const url = new URL(value.trim());
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Invalid image URL');
      return url.toString();
    } catch {
      throw new BadRequestException('Invalid image_url');
    }
  }

  private async ensureCatalogClassificationSchema() {
    await this.database.query(
      `ALTER TABLE dailywell.menu_items
       ADD COLUMN IF NOT EXISTS category_id BIGINT,
       ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
       ADD COLUMN IF NOT EXISTS seasons JSONB NOT NULL DEFAULT '["YEAR_ROUND"]'::jsonb,
       ADD COLUMN IF NOT EXISTS prep_steps JSONB NOT NULL DEFAULT '[]'::jsonb`,
    );
    await this.database.query(
      `CREATE TABLE IF NOT EXISTS dailywell.menu_categories (
         category_id BIGSERIAL PRIMARY KEY,
         shop_code VARCHAR(40) NOT NULL,
         category_name VARCHAR(120) NOT NULL,
         sort_order INTEGER NOT NULL DEFAULT 0,
         is_active BOOLEAN NOT NULL DEFAULT TRUE,
         is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
         created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
         updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
       )`,
    );
    await this.database.query(
      `CREATE TABLE IF NOT EXISTS dailywell.menu_tags (
         tag_id BIGSERIAL PRIMARY KEY,
         shop_code VARCHAR(40) NOT NULL,
         tag_name VARCHAR(120) NOT NULL,
         sort_order INTEGER NOT NULL DEFAULT 0,
         is_active BOOLEAN NOT NULL DEFAULT TRUE,
         is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
         created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
         updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
       )`,
    );
    await this.database.query(
      `CREATE TABLE IF NOT EXISTS dailywell.menu_item_tags (
         menu_id BIGINT NOT NULL,
         tag_id BIGINT NOT NULL,
         shop_code VARCHAR(40) NOT NULL,
         created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
         PRIMARY KEY (menu_id, tag_id)
       )`,
    );
  }

  async listCategories(context: AuthContext) {
    await this.ensureCatalogClassificationSchema();
    const result = await this.database.query(
      `SELECT category_id, category_name, product_prefix, sort_order, is_active
       FROM dailywell.menu_categories
       WHERE shop_code=$1 AND is_deleted=FALSE
       ORDER BY sort_order, category_name`,
      [context.shopCode],
    );
    return result.rows;
  }

  async createCategory(context: AuthContext, body: Record<string, unknown>) {
    await this.ensureCatalogClassificationSchema();
    const name = String(body.category_name ?? '').trim();
    if (!name || name.length > 120) throw new BadRequestException('Invalid category_name');
    const prefix = this.validateProductPrefix(body.product_prefix);
    const result = await this.database.query(
      `INSERT INTO dailywell.menu_categories
       (shop_code, category_name, product_prefix, sort_order, is_active)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (shop_code, product_prefix) DO NOTHING
       RETURNING category_id, category_name, product_prefix, sort_order, is_active`,
      [context.shopCode, name, prefix, Number(body.sort_order ?? 0), body.is_active !== false],
    );
    if (!result.rows.length) throw new BadRequestException('Product prefix is already in use');
    return result.rows[0];
  }

  private validateProductPrefix(value: unknown): string {
    if (typeof value !== 'string' || !/^[A-Z][A-Z0-9]{0,19}$/.test(value.trim().toUpperCase())) {
      throw new BadRequestException('Product prefix must contain 1-20 letters or numbers and start with a letter');
    }
    return value.trim().toUpperCase();
  }

  async patchCategory(context: AuthContext, categoryId: number, body: Record<string, unknown>) {
    await this.ensureCatalogClassificationSchema();
    const allowed = new Set(['category_name', 'product_prefix', 'sort_order', 'is_active']);
    const entries = Object.entries(body).filter(([key]) => allowed.has(key));
    if (!entries.length) throw new BadRequestException('No supported changes provided');
    const setClause = entries.map(([key], index) => `${key}=$${index + 3}`).join(', ');
    const values = entries.map(([key, value]) => key === 'category_name' ? String(value).trim() : key === 'product_prefix' ? this.validateProductPrefix(value) : value);
    let result;
    try {
      result = await this.database.query(
      `UPDATE dailywell.menu_categories SET ${setClause}, updated_at=NOW()
       WHERE shop_code=$1 AND category_id=$2 AND is_deleted=FALSE
       RETURNING category_id, category_name, product_prefix, sort_order, is_active`,
      [context.shopCode, categoryId, ...values],
      );
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === '23505' &&
          'constraint' in error && error.constraint === 'menu_categories_shop_product_prefix_key') {
        throw new BadRequestException('Product prefix is already in use');
      }
      throw error;
    }
    if (!result.rows.length) throw new BadRequestException('Category not found');
    return result.rows[0];
  }

  async listTags(context: AuthContext) {
    await this.ensureCatalogClassificationSchema();
    const result = await this.database.query(
      `SELECT tag_id, tag_name, sort_order, is_active
       FROM dailywell.menu_tags
       WHERE shop_code=$1 AND is_deleted=FALSE
       ORDER BY sort_order, tag_name`,
      [context.shopCode],
    );
    return result.rows;
  }

  async createTag(context: AuthContext, body: Record<string, unknown>) {
    await this.ensureCatalogClassificationSchema();
    const name = String(body.tag_name ?? '').trim();
    if (!name || name.length > 120) throw new BadRequestException('Invalid tag_name');
    const result = await this.database.query(
      `INSERT INTO dailywell.menu_tags
       (shop_code, tag_name, sort_order, is_active)
       VALUES ($1,$2,$3,$4)
       RETURNING tag_id, tag_name, sort_order, is_active`,
      [context.shopCode, name, Number(body.sort_order ?? 0), body.is_active !== false],
    );
    return result.rows[0];
  }

  async patchTag(context: AuthContext, tagId: number, body: Record<string, unknown>) {
    await this.ensureCatalogClassificationSchema();
    const allowed = new Set(['tag_name', 'sort_order', 'is_active']);
    const entries = Object.entries(body).filter(([key]) => allowed.has(key));
    if (!entries.length) throw new BadRequestException('No supported changes provided');
    const setClause = entries.map(([key], index) => `${key}=$${index + 3}`).join(', ');
    const values = entries.map(([key, value]) => key === 'tag_name' ? String(value).trim() : value);
    const result = await this.database.query(
      `UPDATE dailywell.menu_tags SET ${setClause}, updated_at=NOW()
       WHERE shop_code=$1 AND tag_id=$2 AND is_deleted=FALSE
       RETURNING tag_id, tag_name, sort_order, is_active`,
      [context.shopCode, tagId, ...values],
    );
    if (!result.rows.length) throw new BadRequestException('Tag not found');
    return result.rows[0];
  }

  async listIngredients(context: AuthContext) {
    const result = await this.database.query(
      `SELECT ingredient_id, shop_code, item_name, item_scope,
              purchase_unit, purchase_cost_thb, pack_to_recipe_qty,
              recipe_unit, yield_percent, image_url, category, supplier,
              seasons, auto_deduct_on_sale
       FROM dailywell.ingredients_catalog
       WHERE shop_code = $1 AND is_deleted = FALSE
       ORDER BY ingredient_id`,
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
    if (typeof body.item_scope !== 'string' || !['INGREDIENT', 'PACKAGING'].includes(body.item_scope)) throw new BadRequestException('Invalid item scope');
    const { item_scope, ...fields } = body;
    const validated = this.validateIngredientFields(fields);
    if (!validated.item_name) throw new BadRequestException('item_name is required');
    return this.database.transaction(async (client) => {
      const result = await client.query(
        `INSERT INTO dailywell.ingredients_catalog
         (shop_code, item_name, item_scope, purchase_unit, purchase_cost_thb,
          pack_to_recipe_qty, recipe_unit, yield_percent, image_url, category,
          supplier, seasons, auto_deduct_on_sale)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         RETURNING *`,
        [
          context.shopCode, validated.item_name, item_scope,
          validated.purchase_unit ?? 'kg', validated.purchase_cost_thb ?? 0,
          validated.pack_to_recipe_qty ?? 1000, validated.recipe_unit ?? 'g',
          validated.yield_percent ?? 100, validated.image_url ?? null,
          validated.category ?? 'ผักและผลไม้สด',
          validated.supplier ?? 'แม็คโคร (Makro)',
          validated.seasons ?? ['YEAR_ROUND'],
          validated.auto_deduct_on_sale ?? true,
        ],
      );
      if (!result.rows.length) throw new BadRequestException('Unable to create ingredient');
      await this.audit(context, 'CREATE_INGREDIENT', 'ingredients_catalog', String(result.rows[0].ingredient_id), result.rows[0], client);
      return result.rows[0];
    });
  }

  async patchIngredient(context: AuthContext, ingredientId: string, body: Record<string, unknown>) {
    if (!/^[1-9][0-9]*$/.test(ingredientId)) throw new BadRequestException('Invalid ingredient ID');
    const values = this.validateIngredientFields(body);
    const entries = Object.entries(values);
    if (!entries.length) throw new BadRequestException('No changes provided');
    return this.database.transaction(async (client) => {
      const setClause = entries.map(([key], index) => `${key}=$${index + 3}`).join(', ');
      const result = await client.query(
        `UPDATE dailywell.ingredients_catalog SET ${setClause}, updated_at=NOW()
         WHERE shop_code=$1 AND ingredient_id=$2 AND is_deleted=FALSE RETURNING *`,
        [context.shopCode, ingredientId, ...entries.map(([, value]) => value)],
      );
      if (!result.rows.length) throw new BadRequestException('Item not found');
      await this.audit(context, 'UPDATE_INGREDIENT', 'ingredients_catalog', ingredientId, result.rows[0], client);
      return result.rows[0];
    });
  }

  private validateIngredientFields(body: Record<string, unknown>) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequestException('Invalid ingredient');
    const result: Record<string, string | number | string[] | boolean | null> = {};
    const stringFields: Record<string, number> = {
      item_name: 200,
      purchase_unit: 32,
      recipe_unit: 32,
      category: 100,
      supplier: 150,
    };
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
      } else if (key === 'seasons') {
        const validSeasons = new Set(['YEAR_ROUND', 'SUMMER', 'RAINY', 'WINTER']);
        if (
          !Array.isArray(raw) ||
          raw.length === 0 ||
          raw.length > validSeasons.size ||
          raw.some((season) => typeof season !== 'string' || !validSeasons.has(season)) ||
          new Set(raw).size !== raw.length
        ) throw new BadRequestException('Invalid seasons');
        result[key] = [...raw];
      } else if (key === 'auto_deduct_on_sale') {
        if (typeof raw !== 'boolean') throw new BadRequestException('Invalid auto_deduct_on_sale');
        result[key] = raw;
      } else throw new BadRequestException(`Unsupported field ${key}`);
    }
    return result;
  }

  async listMenus(context: AuthContext) {
    await this.ensureCatalogClassificationSchema();
    const canViewFinancials = ['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(context.role);
    const costSelect = canViewFinancials
      ? `,
              COALESCE((
                SELECT SUM(
                  i.purchase_cost_thb / NULLIF(i.pack_to_recipe_qty, 0)
                  * b.qty_per_unit / (i.yield_percent / 100)
                  * (1 + b.waste_percent / 100)
                )
                FROM dailywell.recipe_bom b
                JOIN dailywell.ingredients_catalog i ON i.ingredient_id = b.ingredient_id
                WHERE b.shop_code=mi.shop_code AND b.menu_id=mi.menu_id
                  AND b.is_deleted=FALSE AND i.is_deleted=FALSE
              ), 0) AS ingredient_and_packaging_cost`
      : '';
    const result = await this.database.query(
      `SELECT menu_id, mi.shop_code, menu_name, category, container_type,
              serving_unit, pos_price_thb, delivery_price_thb,
              target_gp_percent, image_url, mi.is_active, mi.stock_deduction_enabled, mi.category_id,
              c.product_prefix || '-' || lpad(mi.product_number::text, GREATEST(2, length(mi.product_number::text)), '0') AS product_code,
              description, seasons, prep_steps${costSelect},
              COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                  'tag_id', t.tag_id, 'tag_name', t.tag_name
                ) ORDER BY t.sort_order, t.tag_name)
                FROM dailywell.menu_item_tags mit
                JOIN dailywell.menu_tags t ON t.tag_id=mit.tag_id
                WHERE mit.menu_id=mi.menu_id AND mit.shop_code=$1
                  AND t.is_deleted=FALSE AND t.is_active=TRUE
              ), '[]'::jsonb) AS tags,
              COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                  'ingredient_id', i.ingredient_id, 'item_name', i.item_name,
                  'qty_per_unit', b.qty_per_unit, 'recipe_unit', b.recipe_unit
                ) ORDER BY b.bom_id)
                FROM dailywell.recipe_bom b
                JOIN dailywell.ingredients_catalog i ON i.ingredient_id = b.ingredient_id
                WHERE b.menu_id=mi.menu_id AND b.shop_code=mi.shop_code
                  AND b.is_deleted=FALSE AND i.is_deleted=FALSE
              ), '[]'::jsonb) AS bom_items
       FROM dailywell.menu_items mi
       JOIN dailywell.menu_categories c ON c.category_id=mi.category_id AND c.shop_code=mi.shop_code
       WHERE mi.shop_code = $1 AND mi.is_deleted = FALSE
       ORDER BY menu_id`,
      [context.shopCode],
    );

    if (!canViewFinancials) {
      return result.rows.map((row: Record<string, unknown>) => {
        const { target_gp_percent, delivery_price_thb, ingredient_and_packaging_cost, ...publicRow } = row;
        return publicRow;
      });
    }
    return result.rows;
  }

  async createMenu(context: AuthContext, body: Record<string, unknown>) {
    await this.ensureCatalogClassificationSchema();
    const menuName = typeof body.menu_name === 'string' ? body.menu_name.trim() : '';
    const initialCategory = typeof body.category === 'string' ? body.category.trim() : '';
    if (!menuName || menuName.length > 200 || !initialCategory || initialCategory.length > 60) {
      throw new BadRequestException('menu_name and category are required');
    }
    if (body.bom !== undefined && !['OWNER', 'SUPER_ADMIN'].includes(context.role)) {
      throw new BadRequestException('Only owners can update recipe BOM');
    }
    const description = this.validateDescription(body.description ?? '');
    const seasons = this.validateSeasons(body.seasons ?? ['YEAR_ROUND']);
    const prepSteps = this.validatePrepSteps(body.prep_steps ?? []);
    const posPrice = this.validateNonNegativeNumber(body.pos_price_thb ?? 65, 'pos_price_thb');
    const deliveryPrice = this.validateNonNegativeNumber(body.delivery_price_thb ?? 75, 'delivery_price_thb');
    const targetGp = this.validateNonNegativeNumber(body.target_gp_percent ?? 49.47, 'target_gp_percent');
    if (targetGp > 95) throw new BadRequestException('target_gp_percent must not exceed 95');
    if (body.is_active !== undefined && typeof body.is_active !== 'boolean') throw new BadRequestException('Invalid is_active');
    if (body.stock_deduction_enabled !== undefined && typeof body.stock_deduction_enabled !== 'boolean') {
      throw new BadRequestException('Invalid stock_deduction_enabled');
    }
    return this.database.transaction(async (client) => {
      let categoryName = initialCategory;
      let categoryId: number | null = body.category_id == null ? null : Number(body.category_id);
      if (categoryId !== null && (!Number.isInteger(categoryId) || categoryId <= 0)) throw new BadRequestException('Invalid category_id');
      if (categoryId !== null) {
        const category = await client.query(
          `SELECT category_name FROM dailywell.menu_categories
           WHERE category_id=$1 AND shop_code=$2 AND is_deleted=FALSE AND is_active=TRUE`,
          [categoryId, context.shopCode],
        );
        if (!category.rows.length) throw new BadRequestException('Category not found');
        categoryName = String(category.rows[0].category_name);
      }
      const result = await client.query(
        `INSERT INTO dailywell.menu_items
         (shop_code, menu_name, category, category_id, container_type, serving_unit,
          pos_price_thb, delivery_price_thb, target_gp_percent, image_url, is_active,
          description, seasons, prep_steps, stock_deduction_enabled)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb,$15)
         RETURNING *`,
        [
          context.shopCode, menuName, categoryName, categoryId,
          body.container_type ?? 'BOX', body.serving_unit ?? 'กล่อง',
          posPrice, deliveryPrice, targetGp, this.validateImageUrl(body.image_url),
          body.is_active ?? true, description, JSON.stringify(seasons), JSON.stringify(prepSteps),
          body.stock_deduction_enabled ?? false,
        ],
      );
      await this.replaceMenuTags(client, context, Number(result.rows[0].menu_id), body.tags);
      if (body.bom !== undefined) await this.replaceMenuBom(client, context, Number(result.rows[0].menu_id), body.bom);
      await this.audit(context, 'CREATE_MENU', 'menu_items', String(result.rows[0].menu_id), result.rows[0], client);
      return result.rows[0];
    });
  }

  private async replaceMenuTags(client: pg.PoolClient, context: AuthContext, menuId: number, rawTags: unknown) {
    if (rawTags === undefined) return;
    if (!Array.isArray(rawTags)) throw new BadRequestException('tags must be an array');
    const tagIds = rawTags.map((value) => Number(value)).filter((value) => Number.isInteger(value) && value > 0);
    if (tagIds.length !== rawTags.length) throw new BadRequestException('Invalid tag id');
    await client.query(
      `DELETE FROM dailywell.menu_item_tags WHERE menu_id=$1 AND shop_code=$2`,
      [menuId, context.shopCode],
    );
    for (const tagId of new Set(tagIds)) {
      const tag = await client.query(
        `SELECT tag_id FROM dailywell.menu_tags
         WHERE tag_id=$1 AND shop_code=$2 AND is_deleted=FALSE AND is_active=TRUE`,
        [tagId, context.shopCode],
      );
      if (!tag.rows.length) throw new BadRequestException('Tag not found');
      await client.query(
        `INSERT INTO dailywell.menu_item_tags (menu_id, tag_id, shop_code)
         VALUES ($1,$2,$3) ON CONFLICT (menu_id, tag_id) DO NOTHING`,
        [menuId, tagId, context.shopCode],
      );
    }
  }

  private validateNonNegativeNumber(value: unknown, field: string) {
    if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !value.trim())) {
      throw new BadRequestException(`Invalid ${field}`);
    }
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0 || number > 9_999_999_999.99) throw new BadRequestException(`Invalid ${field}`);
    return number;
  }

  private validateDescription(value: unknown) {
    if (typeof value !== 'string' || value.length > 2000) throw new BadRequestException('Invalid description');
    return value.trim();
  }

  private validateSeasons(value: unknown) {
    const allowed = new Set(['YEAR_ROUND', 'SUMMER', 'RAINY', 'WINTER']);
    if (!Array.isArray(value) || value.length > allowed.size || value.some((season) => typeof season !== 'string' || !allowed.has(season))) {
      throw new BadRequestException('Invalid seasons');
    }
    const seasons = [...new Set(value as string[])];
    return seasons.length ? seasons : ['YEAR_ROUND'];
  }

  private validatePrepSteps(value: unknown) {
    if (!Array.isArray(value) || value.length > 100 || value.some((step) => typeof step !== 'string' || step.length > 2000)) {
      throw new BadRequestException('Invalid prep_steps');
    }
    return value.map((step) => (step as string).trim());
  }

  private validateMenuPatchValue(key: string, value: unknown) {
    if (key === 'menu_name') {
      if (typeof value !== 'string' || !value.trim() || value.trim().length > 200) throw new BadRequestException('Invalid menu_name');
      return value.trim();
    }
    if (key === 'category') {
      if (typeof value !== 'string' || !value.trim() || value.trim().length > 60) throw new BadRequestException('Invalid category');
      return value.trim();
    }
    if (key === 'serving_unit') {
      if (typeof value !== 'string' || !value.trim() || value.trim().length > 32) throw new BadRequestException('Invalid serving_unit');
      return value.trim();
    }
    if (key === 'image_url') return this.validateImageUrl(value);
    if (key === 'description') return this.validateDescription(value);
    if (key === 'seasons') return JSON.stringify(this.validateSeasons(value));
    if (key === 'prep_steps') return JSON.stringify(this.validatePrepSteps(value));
    if (key === 'is_active') {
      if (typeof value !== 'boolean') throw new BadRequestException('Invalid is_active');
      return value;
    }
    if (key === 'stock_deduction_enabled') {
      if (typeof value !== 'boolean') throw new BadRequestException('Invalid stock_deduction_enabled');
      return value;
    }
    if (['pos_price_thb', 'delivery_price_thb', 'target_gp_percent'].includes(key)) {
      const number = this.validateNonNegativeNumber(value, key);
      if (key === 'target_gp_percent' && number > 95) throw new BadRequestException('target_gp_percent must not exceed 95');
      return number;
    }
    return value;
  }

  async patchMenu(context: AuthContext, menuId: string, body: Record<string, unknown>) {
    if (!/^[1-9][0-9]*$/.test(menuId)) throw new BadRequestException('Invalid menu ID');
    await this.ensureCatalogClassificationSchema();
    if (!body || Object.keys(body).length === 0) throw new BadRequestException('No changes provided');
    const hasBom = body.bom !== undefined;
    if (hasBom && !['OWNER', 'SUPER_ADMIN'].includes(context.role)) {
      throw new BadRequestException('Only owners can update recipe BOM');
    }

    const allowed = new Set([
      'menu_name', 'category', 'category_id', 'container_type', 'serving_unit', 'pos_price_thb',
      'delivery_price_thb', 'target_gp_percent', 'image_url', 'is_active',
      'description', 'seasons', 'prep_steps', 'stock_deduction_enabled',
    ]);
    const entries = Object.entries(body).filter(([key]) => allowed.has(key));
    if (!entries.length && body.tags === undefined && !hasBom) throw new BadRequestException('No supported changes provided');
    return this.database.transaction(async (client) => {
      if (body.category_id === undefined && body.category !== undefined) {
        const categoryName = this.validateMenuPatchValue('category', body.category);
        const category = await client.query(
          `SELECT category_id FROM dailywell.menu_categories
           WHERE shop_code=$1 AND category_name=$2 AND is_deleted=FALSE AND is_active=TRUE
           ORDER BY category_id LIMIT 1`,
          [context.shopCode, categoryName],
        );
        if (!category.rows.length) throw new BadRequestException('Category not found');
        entries.push(['category_id', category.rows[0].category_id]);
      }
      if (body.category_id !== undefined) {
        const categoryId = body.category_id == null ? null : Number(body.category_id);
        if (categoryId !== null && (!Number.isInteger(categoryId) || categoryId <= 0)) throw new BadRequestException('Invalid category_id');
        if (categoryId !== null) {
          const category = await client.query(
            `SELECT category_name FROM dailywell.menu_categories
             WHERE category_id=$1 AND shop_code=$2 AND is_deleted=FALSE AND is_active=TRUE`,
            [categoryId, context.shopCode],
          );
          if (!category.rows.length) throw new BadRequestException('Category not found');
          const categoryEntry = entries.find(([key]) => key === 'category');
          if (categoryEntry) categoryEntry[1] = String(category.rows[0].category_name);
          else entries.push(['category', String(category.rows[0].category_name)]);
        } else {
          if (!entries.some(([key]) => key === 'category')) throw new BadRequestException('Category is required');
        }
      }
      if (entries.length) {
        const setClause = entries.map(([key], index) => `${key} = $${index + 3}${['seasons', 'prep_steps'].includes(key) ? '::jsonb' : ''}`).join(', ');
        await client.query(
          `UPDATE dailywell.menu_items
           SET ${setClause}, updated_at = NOW()
           WHERE shop_code = $1 AND menu_id = $2 AND is_deleted = FALSE`,
          [context.shopCode, menuId, ...entries.map(([key, value]) => this.validateMenuPatchValue(key, value))],
        );
      }
      const menu = await client.query(
        `SELECT menu_id FROM dailywell.menu_items
         WHERE shop_code=$1 AND menu_id=$2 AND is_deleted=FALSE`,
        [context.shopCode, menuId],
      );
      if (!menu.rows.length) throw new BadRequestException('Menu not found');
      await this.replaceMenuTags(client, context, Number(menu.rows[0].menu_id), body.tags);
      if (hasBom) await this.replaceMenuBom(client, context, Number(menu.rows[0].menu_id), body.bom);
      await this.audit(context, 'UPDATE_MENU', 'menu_items', menuId, body, client);
      const result = await client.query(
        `SELECT * FROM dailywell.menu_items
         WHERE shop_code=$1 AND menu_id=$2 AND is_deleted=FALSE`,
        [context.shopCode, menuId],
      );
      return result.rows[0];
    });
  }

  async getBom(context: AuthContext, menuId: string) {
    if (!/^[1-9][0-9]*$/.test(menuId)) throw new BadRequestException('Invalid menu ID');
    const result = await this.database.query(
      `SELECT b.bom_id, b.menu_id, b.ingredient_id, i.item_name, i.item_scope,
              b.qty_per_unit, b.recipe_unit, b.waste_percent,
              i.purchase_cost_thb, i.pack_to_recipe_qty, i.yield_percent,
              i.image_url
       FROM dailywell.recipe_bom b
       JOIN dailywell.ingredients_catalog i ON i.ingredient_id = b.ingredient_id
       WHERE b.shop_code = $1 AND b.menu_id = $2 AND b.is_deleted = FALSE
       ORDER BY b.bom_id`,
      [context.shopCode, menuId],
    );

    if (context.role === 'CASHIER' || context.role === 'KITCHEN_PREP') {
      return result.rows.map((row: Record<string, unknown>) => {
        const { purchase_cost_thb, pack_to_recipe_qty, yield_percent, ...publicRow } = row;
        return publicRow;
      });
    }
    return result.rows;
  }

  private async replaceMenuBom(client: pg.PoolClient, context: AuthContext, menuId: number, rawLines: unknown) {
    if (!Array.isArray(rawLines) || rawLines.length > 200) throw new BadRequestException('Invalid BOM lines');
    await client.query(
      `UPDATE dailywell.recipe_bom SET is_deleted = TRUE, deleted_at = NOW(), deleted_by = $1
       WHERE shop_code = $2 AND menu_id = $3 AND is_deleted = FALSE`,
      [context.userCode, context.shopCode, menuId],
    );
    const saved: Array<Record<string, unknown>> = [];
    for (const raw of rawLines) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new BadRequestException('Invalid BOM line');
      const line = raw as Record<string, unknown>;
      const ingredientId = String(line.ingredient_id ?? '');
      const qty = Number(line.qty_per_unit);
      const waste = Number(line.waste_percent ?? 0);
      const recipeUnit = typeof line.recipe_unit === 'string' ? line.recipe_unit.trim() : 'g';
      if (!/^[1-9][0-9]*$/.test(ingredientId) || !Number.isFinite(qty) || qty <= 0 ||
          !Number.isFinite(waste) || waste < 0 || waste >= 100 || !recipeUnit || recipeUnit.length > 32) {
        throw new BadRequestException('Invalid BOM line');
      }

      const item = await client.query(
        `SELECT ingredient_id FROM dailywell.ingredients_catalog
         WHERE shop_code = $1 AND ingredient_id = $2 AND is_deleted = FALSE`,
        [context.shopCode, ingredientId],
      );
      if (!item.rows.length) throw new BadRequestException(`Ingredient not found: ${ingredientId}`);

      const result: { rows: Array<Record<string, unknown>> } = await client.query(
        `INSERT INTO dailywell.recipe_bom
         (shop_code, menu_id, ingredient_id, qty_per_unit, recipe_unit, waste_percent)
         VALUES ($1,$2,$3,$4,$5,$6)
         RETURNING *`,
        [context.shopCode, menuId, ingredientId, qty, recipeUnit, waste],
      );
      saved.push(result.rows[0]);
    }
    return saved;
  }

  async putBom(context: AuthContext, menuId: string, lines: unknown[]) {
    if (!/^[1-9][0-9]*$/.test(menuId)) throw new BadRequestException('Invalid menu ID');
    if (!['OWNER', 'SUPER_ADMIN'].includes(context.role)) throw new BadRequestException('Only owners can update recipe BOM');
    return this.database.transaction(async (client) => {
      const menu = await client.query(
        `SELECT menu_id FROM dailywell.menu_items
         WHERE shop_code = $1 AND menu_id = $2 AND is_deleted = FALSE`,
        [context.shopCode, menuId],
      );
      if (!menu.rows.length) throw new BadRequestException('Menu not found');
      const saved = await this.replaceMenuBom(client, context, Number(menu.rows[0].menu_id), lines);
      await this.audit(context, 'PUT_MENU_BOM', 'recipe_bom', menuId, { lineCount: saved.length });
      return saved;
    });
  }

  async calculateMenuCost(context: AuthContext, menuId: string) {
    if (!/^[1-9][0-9]*$/.test(menuId)) throw new BadRequestException('Invalid menu ID');
    if (!['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(context.role)) {
      throw new BadRequestException('Costing is not available for this role');
    }

    const menuResult = await this.database.query(
      `SELECT menu_id, pos_price_thb, delivery_price_thb, target_gp_percent
       FROM dailywell.menu_items
       WHERE shop_code = $1 AND menu_id = $2 AND is_deleted = FALSE`,
      [context.shopCode, menuId],
    );
    if (!menuResult.rows.length) throw new BadRequestException('Menu not found');

    const bomResult = await this.database.query<BomCostRow>(
      `SELECT i.purchase_cost_thb, i.pack_to_recipe_qty, b.qty_per_unit,
              i.yield_percent, b.waste_percent
       FROM dailywell.recipe_bom b
       JOIN dailywell.ingredients_catalog i ON i.ingredient_id = b.ingredient_id
       WHERE b.shop_code = $1 AND b.menu_id = $2 AND b.is_deleted = FALSE`,
      [context.shopCode, menuId],
    );

    const cost = CostingService.calculateBomCost(bomResult.rows);
    const menu = menuResult.rows[0] as Record<string, unknown>;
    const posPrice = Number(menu.pos_price_thb);
    const deliveryPrice = Number(menu.delivery_price_thb);

    return {
      menu_id: menuId,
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
