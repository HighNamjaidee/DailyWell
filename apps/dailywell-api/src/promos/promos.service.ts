import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import type pg from 'pg';
import { DatabaseService } from '../database/database.service.js';
import { nextRunningCode } from '../common/running-numbers.js';
import { CartLine, PromoEvaluator, PromoPackage } from './promo-evaluator.js';

interface AuthContext { userCode: string; shopCode: string; role: string; branchCode: string }

@Injectable()
export class PromosService {
  constructor(private readonly database: DatabaseService) {}

  async list(context: AuthContext) {
    const result = await this.database.query(
      `SELECT p.*, COALESCE(json_agg(json_build_object(
         'promo_item_id', i.promo_item_id, 'menu_id', i.menu_id,
         'role_in_promo', i.role_in_promo, 'required_qty', i.required_qty,
         'deduct_bom_stock', i.deduct_bom_stock, 'slot_index', i.slot_index,
         'scope_type', i.scope_type, 'category_name', i.category_name,
         'is_charged', i.is_charged
       ) ORDER BY i.slot_index, i.promo_item_id) FILTER (WHERE i.promo_item_id IS NOT NULL), '[]') AS items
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
    if (!body.promo_name || !body.promo_type) {
      throw new BadRequestException('promo_name and promo_type are required');
    }
    const pricingModeValue = body.pricing_mode ?? 'LEGACY';
    if (typeof pricingModeValue !== 'string' ||
        !['LEGACY', 'FIXED_BUNDLE', 'SELECTIVE_SLOTS'].includes(pricingModeValue)) {
      throw new BadRequestException('Invalid promotion pricing mode');
    }
    const pricingMode = pricingModeValue;

    return this.database.transaction(async (client) => {
      const promoCode = await nextRunningCode(client, context.shopCode, 'promotion');
      const promo = await client.query(
        `INSERT INTO dailywell.product_promo_packages
         (promo_code, shop_code, branch_scope, promo_name, promo_type, buy_qty, free_qty,
          discount_type, discount_value, is_active, start_date, end_date,
          pricing_mode, fixed_bundle_price, show_on_customer_display)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         RETURNING *`,
        [
          promoCode, context.shopCode, body.branch_scope ?? 'ALL', body.promo_name,
          body.promo_type, body.buy_qty ?? 2, body.free_qty ?? 0,
          body.discount_type ?? 'FIXED_AMOUNT', body.discount_value ?? 0,
          body.is_active ?? true, body.start_date ?? null, body.end_date ?? null,
          pricingMode, body.fixed_bundle_price ?? null, body.show_on_customer_display ?? false,
        ],
      );

      await this.replaceItems(client, promoCode, Array.isArray(body.items) ? body.items : []);
      await this.audit(client, context, 'CREATE_PROMO_PACKAGE', 'product_promo_packages', promoCode, body);
      return promo.rows[0];
    });
  }

  async patch(context: AuthContext, promoCode: string, body: Record<string, unknown>) {
    if (context.role === 'MANAGER') {
      if (body.branch_scope !== undefined && body.branch_scope !== context.branchCode) {
        throw new ForbiddenException('Promotion branch scope is outside assigned branch');
      }
      const current = await this.database.query<{ branch_scope: string }>(
        `SELECT branch_scope FROM dailywell.product_promo_packages
         WHERE shop_code=$1 AND promo_code=$2 AND is_deleted=FALSE`,
        [context.shopCode, promoCode],
      );
      if (!current.rows.length) throw new BadRequestException('Promotion package not found');
      if (current.rows[0].branch_scope !== context.branchCode) {
        throw new ForbiddenException('Promotion is outside assigned branch');
      }
    }

    const allowed = new Set([
      'branch_scope', 'promo_name', 'promo_type', 'buy_qty', 'free_qty',
      'discount_type', 'discount_value', 'is_active', 'start_date', 'end_date',
      'pricing_mode', 'fixed_bundle_price', 'show_on_customer_display',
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

      await this.audit(client, context, 'UPDATE_PROMO_PACKAGE', 'product_promo_packages', promoCode, body);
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
    const menuIds = [...new Set(cart.map((line) => String(line.menuId)))];
    const menuRows = menuIds.length
      ? client
        ? await client.query('SELECT menu_id, category FROM dailywell.menu_items WHERE shop_code=$1 AND menu_id=ANY($2::bigint[])', [context.shopCode, menuIds])
        : await this.database.query('SELECT menu_id, category FROM dailywell.menu_items WHERE shop_code=$1 AND menu_id=ANY($2::bigint[])', [context.shopCode, menuIds])
      : { rows: [] };
    const categoryByMenuId = new Map(menuRows.rows.map((row: Record<string, unknown>) => [String(row.menu_id), String(row.category)]));
    const cartWithCategories = cart.map((line) => ({ ...line, category: categoryByMenuId.get(String(line.menuId)) ?? '' }));

    const query = `SELECT p.*, i.promo_item_id, i.menu_id, i.role_in_promo, i.required_qty, i.deduct_bom_stock,
                          i.slot_index, i.scope_type, i.category_name, i.is_charged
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
      const rowPricingMode = row.pricing_mode;
      const pricingMode: PromoPackage['pricingMode'] =
        rowPricingMode === 'FIXED_BUNDLE' || rowPricingMode === 'SELECTIVE_SLOTS'
          ? rowPricingMode
          : 'LEGACY';
      if (!grouped.has(code)) {
        grouped.set(code, {
          promoCode: code,
          promoName: String(row.promo_name),
          promoType: row.promo_type as PromoPackage['promoType'],
          buyQty: Number(row.buy_qty),
          freeQty: Number(row.free_qty),
          discountType: row.discount_type as PromoPackage['discountType'],
          discountValue: Number(row.discount_value),
          pricingMode,
          fixedBundlePrice: row.fixed_bundle_price == null ? null : Number(row.fixed_bundle_price),
          items: [],
        });
      }
      if (row.promo_item_id) {
        grouped.get(code)?.items.push({
          menuId: typeof row.menu_id === 'string' || typeof row.menu_id === 'number'
            ? String(row.menu_id)
            : null,
          role: row.role_in_promo as 'REQUIRED' | 'ELIGIBLE_BUY' | 'FREE_REWARD',
          requiredQty: Number(row.required_qty),
          slotIndex: Number(row.slot_index),
          scopeType: String(row.scope_type) as 'PRODUCT' | 'CATEGORY',
          categoryName: typeof row.category_name === 'string' ? row.category_name : null,
          isCharged: Boolean(row.is_charged),
        });
      }
    }

    const promotions = Array.from(grouped.values())
      .map((promo) => PromoEvaluator.evaluate(cartWithCategories, promo))
      .filter((result): result is NonNullable<typeof result> => result !== null);

    const discount = Math.round((promotions.reduce((sum, promo) => sum + promo.discount, 0) + Number.EPSILON) * 100) / 100;
    const netTotal = PromoEvaluator.capNet(subtotal, discount);
    return { subtotal, discount, netTotal, promotions };
  }

  async listCustomerSlides(context: AuthContext, requestedBranchScope?: string, effective = false) {
    const branchScope = await this.resolveBranchScope(context, requestedBranchScope ?? context.branchCode);
    const loadSettings = (scope: string) => Promise.all([
      this.database.query(
        `SELECT slide_duration_seconds, recommended_menu_ids
         FROM dailywell.customer_display_settings
         WHERE shop_code=$1 AND branch_scope=$2`,
        [context.shopCode, scope],
      ),
      this.database.query(
        `SELECT slide_id, slide_code, slide_order, badge, price_tag, title,
                subtitle, image_url, is_active
         FROM dailywell.customer_display_slides
         WHERE shop_code=$1 AND branch_scope=$2
         ORDER BY slide_order, slide_id`,
        [context.shopCode, scope],
      ),
    ]);
    let [settings, slides] = await loadSettings(branchScope);
    let effectiveScope = branchScope;
    if (effective && branchScope !== 'ALL' && !settings.rows.length) {
      [settings, slides] = await loadSettings('ALL');
      if (settings.rows.length) effectiveScope = 'ALL';
    }

    return {
      branch_scope: effectiveScope,
      slide_duration_seconds: Number(settings.rows[0]?.slide_duration_seconds ?? 4.5),
      recommended_menu_ids: settings.rows[0]?.recommended_menu_ids ?? [],
      slides: slides.rows,
    };
  }

  async saveCustomerSlides(context: AuthContext, body: Record<string, unknown>) {
    const requestedBranchScope = body.branch_scope;
    const branchScope = await this.resolveBranchScope(
      context,
      requestedBranchScope === undefined
        ? context.branchCode
        : typeof requestedBranchScope === 'string' ? requestedBranchScope : '',
    );
    const duration = Number(body.slide_duration_seconds ?? 4.5);
    if (![3.5, 4.5, 6].includes(duration)) throw new BadRequestException('Slide duration must be 3.5, 4.5, or 6 seconds');
    const slides = body.slides;
    if (!Array.isArray(slides)) throw new BadRequestException('slides must be an array');
    const recommendedMenuIds = Array.isArray(body.recommended_menu_ids)
      ? body.recommended_menu_ids.map((id) => String(id))
      : [];
    if (recommendedMenuIds.some((id) => !/^[1-9][0-9]*$/.test(id))) {
      throw new BadRequestException('Invalid recommended menu ID');
    }
    if (recommendedMenuIds.length) {
      const menus = await this.database.query(
        'SELECT menu_id FROM dailywell.menu_items WHERE shop_code=$1 AND menu_id=ANY($2::bigint[]) AND is_deleted=FALSE',
        [context.shopCode, recommendedMenuIds],
      );
      if (menus.rows.length !== new Set(recommendedMenuIds).size) {
        throw new BadRequestException('Recommended menus must belong to this shop and be unique');
      }
    }

    const slideCodes = new Set<string>();
    const normalizedSlides = slides.map((raw, index) => {
      if (!raw || typeof raw !== 'object') throw new BadRequestException('Invalid slide');
      const slide = raw as Record<string, unknown>;
      const slideCode = typeof slide.slide_code === 'string' ? slide.slide_code.trim() : '';
      const title = typeof slide.title === 'string' ? slide.title.trim() : '';
      const imageUrl = typeof slide.image_url === 'string' ? slide.image_url.trim() : '';
      if (!slideCode || slideCode.length > 32 || !title || title.length > 180) {
        throw new BadRequestException('Each slide requires a code and title');
      }
      if (slideCodes.has(slideCode)) throw new BadRequestException('Slide codes must be unique');
      slideCodes.add(slideCode);
      if (imageUrl) {
        let parsed: URL;
        try { parsed = new URL(imageUrl); } catch { throw new BadRequestException('Invalid slide image URL'); }
        if (!['http:', 'https:'].includes(parsed.protocol)) throw new BadRequestException('Invalid slide image URL');
      }
      return {
        slideCode,
        slideOrder: index,
        badge: typeof slide.badge === 'string' ? slide.badge.slice(0, 120) : '',
        priceTag: typeof slide.price_tag === 'string' ? slide.price_tag.slice(0, 120) : '',
        title,
        subtitle: typeof slide.subtitle === 'string' ? slide.subtitle : '',
        imageUrl,
        isActive: slide.is_active !== false,
      };
    });

    return this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO dailywell.customer_display_settings
         (shop_code, branch_scope, slide_duration_seconds, recommended_menu_ids, updated_at)
         VALUES ($1,$2,$3,$4::jsonb,NOW())
         ON CONFLICT (shop_code, branch_scope) DO UPDATE
         SET slide_duration_seconds=EXCLUDED.slide_duration_seconds,
             recommended_menu_ids=EXCLUDED.recommended_menu_ids, updated_at=NOW()`,
        [context.shopCode, branchScope, duration, JSON.stringify(recommendedMenuIds)],
      );
      await client.query(
        'DELETE FROM dailywell.customer_display_slides WHERE shop_code=$1 AND branch_scope=$2',
        [context.shopCode, branchScope],
      );
      for (const slide of normalizedSlides) {
        await client.query(
          `INSERT INTO dailywell.customer_display_slides
           (shop_code, branch_scope, slide_code, slide_order, badge, price_tag,
            title, subtitle, image_url, is_active)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [context.shopCode, branchScope, slide.slideCode, slide.slideOrder, slide.badge,
            slide.priceTag, slide.title, slide.subtitle, slide.imageUrl, slide.isActive],
        );
      }
      await this.audit(client, context, 'UPDATE_CUSTOMER_DISPLAY', 'customer_display_slides', branchScope, body);
      return {
        branch_scope: branchScope,
        slide_duration_seconds: duration,
        recommended_menu_ids: recommendedMenuIds,
        slides: normalizedSlides.map((slide) => ({
          slide_code: slide.slideCode, slide_order: slide.slideOrder, badge: slide.badge,
          price_tag: slide.priceTag, title: slide.title, subtitle: slide.subtitle,
          image_url: slide.imageUrl, is_active: slide.isActive,
        })),
      };
    });
  }

  private async resolveBranchScope(context: AuthContext, branchScope: string) {
    if (context.role === 'MANAGER' && branchScope !== context.branchCode) {
      throw new ForbiddenException('Branch outside assigned scope');
    }
    if (!branchScope || !/^[A-Za-z0-9_-]{1,32}$/.test(branchScope)) {
      throw new BadRequestException('Invalid branch scope');
    }
    if (branchScope !== 'ALL') {
      const branch = await this.database.query(
        'SELECT 1 FROM dailywell.branches WHERE shop_code=$1 AND branch_code=$2 AND is_deleted=FALSE',
        [context.shopCode, branchScope],
      );
      if (!branch.rows.length) throw new BadRequestException('Branch not found');
    }
    return branchScope;
  }

  private async replaceItems(client: any, promoCode: string, items: unknown[]) {
    await client.query(
      `DELETE FROM dailywell.product_promo_package_items WHERE promo_code = $1`,
      [promoCode],
    );
    const seenSlots = new Set<number>();
    for (let index = 0; index < items.length; index += 1) {
      const raw = items[index];
      const item = raw as Record<string, unknown>;
      const rawScopeType = item.scope_type ?? 'PRODUCT';
      if (typeof rawScopeType !== 'string' || !['CATEGORY', 'PRODUCT'].includes(rawScopeType)) {
        throw new BadRequestException('Invalid promotion slot scope');
      }
      const scopeType = rawScopeType as 'CATEGORY' | 'PRODUCT';
      const slotIndex = Number(item.slot_index ?? index);
      if (!Number.isInteger(slotIndex) || slotIndex < 0 || seenSlots.has(slotIndex)) {
        throw new BadRequestException('Promotion slot indexes must be unique non-negative integers');
      }
      seenSlots.add(slotIndex);
      const categoryName = typeof item.category_name === 'string' ? item.category_name.trim() : '';
      const roleValue = item.role_in_promo ?? 'REQUIRED';
      if (typeof roleValue !== 'string' || !['REQUIRED', 'ELIGIBLE_BUY', 'FREE_REWARD'].includes(roleValue)) {
        throw new BadRequestException('Invalid promotion slot role');
      }
      const role = roleValue;
      if (scopeType === 'PRODUCT' &&
          (typeof item.menu_id !== 'string' || !/^[1-9][0-9]*$/.test(item.menu_id))) {
        throw new BadRequestException('Valid menu_id is required for product slots');
      }
      if (scopeType === 'CATEGORY' && !categoryName) {
        throw new BadRequestException('category_name is required for category slots');
      }
      if (scopeType === 'PRODUCT') {
        const menu = await client.query(
          'SELECT 1 FROM dailywell.menu_items WHERE shop_code=(SELECT shop_code FROM dailywell.product_promo_packages WHERE promo_code=$1) AND menu_id=$2 AND is_deleted=FALSE',
          [promoCode, item.menu_id],
        );
        if (!menu.rows.length) throw new BadRequestException('Promotion menu must belong to this shop');
      } else {
        const category = await client.query(
          'SELECT 1 FROM dailywell.menu_items WHERE shop_code=(SELECT shop_code FROM dailywell.product_promo_packages WHERE promo_code=$1) AND category=$2 AND is_deleted=FALSE LIMIT 1',
          [promoCode, categoryName],
        );
        if (!category.rows.length) throw new BadRequestException('Promotion category must belong to this shop');
      }
      await client.query(
        `INSERT INTO dailywell.product_promo_package_items
         (promo_code, menu_id, role_in_promo, required_qty, deduct_bom_stock,
          slot_index, scope_type, category_name, is_charged)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          promoCode, scopeType === 'PRODUCT' ? item.menu_id : null,
          role, item.required_qty ?? 1,
          item.deduct_bom_stock ?? true, slotIndex, scopeType,
          scopeType === 'CATEGORY' ? categoryName : null,
          item.is_charged !== false,
        ],
      );
    }
  }

  private async audit(client: any, context: AuthContext, action: string, table: string, targetId: string, afterData: unknown) {
    await client.query(
      `INSERT INTO dailywell.audit_logs
       (shop_code, branch_code, actor_user_code, actor_role_code, action_type,
        target_table, target_id, after_data)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
      [context.shopCode, context.branchCode, context.userCode, context.role, action, table, targetId, JSON.stringify(afterData)],
    );
  }
}
