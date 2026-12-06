import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service.js';
import type { LineIdentity } from './line-identity.service.js';
import { PromosService } from '../promos/promos.service.js';
import { z } from 'zod';

interface LiffContext { shopCode: string; branchCode?: string }

const cartPreviewSchema = z.object({
  shop_code: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
  branch_code: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/).refine((value) => value !== 'ALL'),
  items: z.array(z.object({ menu_code: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/), qty: z.number().int().min(1).max(99) })).min(1).max(50),
});

@Injectable()
export class LiffService {
  constructor(private readonly database: DatabaseService, private readonly promos: PromosService) {}

  async previewCart(body: unknown) {
    const parsed = cartPreviewSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Invalid cart');
    const { shop_code: shopCode, branch_code: branchCode, items } = parsed.data;
    if (new Set(items.map((item) => item.menu_code)).size !== items.length) throw new BadRequestException('Duplicate menu item');
    const menus = await this.database.query(
      `SELECT menu_code, menu_name, category, serving_unit, pos_price_thb
       FROM dailywell.menu_items WHERE shop_code=$1 AND menu_code=ANY($2::text[])
         AND is_active=TRUE AND is_deleted=FALSE`,
      [shopCode, items.map((item) => item.menu_code)],
    );
    const byCode = new Map(menus.rows.map((menu) => [menu.menu_code, menu]));
    if (byCode.size !== items.length) throw new BadRequestException('Menu not found');
    const cart = items.map((item) => ({
      menuCode: item.menu_code, quantity: item.qty, unitPrice: Number(byCode.get(item.menu_code)!.pos_price_thb),
    }));
    const result = await this.promos.evaluate({ userCode: 'LIFF', shopCode, branchCode, role: 'CUSTOMER' }, { branch_code: branchCode, cart });
    return {
      items: items.map((item) => {
        const menu = byCode.get(item.menu_code)!;
        return { menu_code: item.menu_code, menu_name: menu.menu_name, category: menu.category,
          serving_unit: menu.serving_unit, unit_price_thb: Number(menu.pos_price_thb), qty: item.qty };
      }),
      subtotal: result.subtotal, discount: result.discount, net_total: result.netTotal,
      promotions: result.promotions.map((promo) => ({ name: promo.promoName, discount: promo.discount, free_lines: promo.freeLines.map((line) => ({ menu_code: line.menuCode, quantity: line.quantity })) })),
    };
  }

  async auth(shopCode: string, identity: LineIdentity) {
    const lineUserId = String(identity?.userId ?? '').trim();
    if (!lineUserId) throw new BadRequestException('line_user_id is required');

    const member = await this.database.query(
      `SELECT member_id, member_code, shop_code, full_name, phone,
              line_user_id, tier_code, points_balance, total_spend_thb
       FROM dailywell.members
       WHERE shop_code=$1 AND line_user_id=$2 AND is_deleted=FALSE
       LIMIT 2`,
      [shopCode, lineUserId],
    );

    if (member.rows.length > 1)
      throw new ConflictException('LINE account is linked to multiple members');
    return member.rows[0] ?? null;
  }

  async registerWithLine(
    shopCode: string,
    lineUserId: string,
    fullName: string | undefined,
    phone: string,
  ) {
    if (typeof phone !== 'string') throw new BadRequestException('Phone is required');
    const normalizedPhone = phone.replace(/[^0-9]/g, '');
    if (!/^0[0-9]{8,9}$/.test(normalizedPhone)) throw new BadRequestException('Invalid Thai phone number');
    return this.database.transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        shopCode,
      ]);
      const shop = await client.query(
        'SELECT shop_code FROM dailywell.tenants WHERE shop_code=$1 AND is_deleted=FALSE',
        [shopCode],
      );
      if (!shop.rows.length) throw new BadRequestException('Shop not found');
      const existing = await client.query(
        `SELECT member_id, member_code, shop_code, full_name, phone,
              line_user_id, tier_code, points_balance, total_spend_thb
       FROM dailywell.members
       WHERE shop_code=$1 AND (regexp_replace(phone, '[^0-9]', '', 'g')=$2 OR line_user_id=$3) AND is_deleted=FALSE
       FOR UPDATE`,
        [shopCode, normalizedPhone, lineUserId],
      );

      if (existing.rows.length === 1 && existing.rows[0].line_user_id === lineUserId) return existing.rows[0];
      if (existing.rows.length) throw new ConflictException('Cannot register this member; contact the shop');

      const created = await client.query(
        `INSERT INTO dailywell.members
       (member_code, shop_code, full_name, phone, line_user_id, tier_code,
        points_balance, total_spend_thb)
       VALUES ($1,$2,$3,$4,$5,'MEMBER',0,0)
       RETURNING member_id, member_code, shop_code, full_name, phone,
                 line_user_id, tier_code, points_balance, total_spend_thb`,
        [
          `MB-${randomUUID().replaceAll('-', '')}`,
          shopCode,
          (fullName || 'LINE Customer').slice(0, 150),
          normalizedPhone,
          lineUserId,
        ],
      );
      return created.rows[0];
    });
  }

  async me(context: LiffContext, memberCode: string) {
    const member = await this.database.query(
      `SELECT member_id, member_code, shop_code, full_name, phone,
              line_user_id, tier_code, points_balance, total_spend_thb
       FROM dailywell.members
       WHERE shop_code=$1 AND member_code=$2 AND is_deleted=FALSE`,
      [context.shopCode, memberCode],
    );
    if (!member.rows.length) throw new BadRequestException('Member not found');

    const packages = await this.database.query(
      `SELECT mp.member_pkg_id, mp.package_code, pm.package_name,
              mp.remaining_credits, mp.expires_at, mp.status,
              pm.discount_value_thb, pm.cross_branch_valid,
              (mp.status='ACTIVE' AND mp.remaining_credits > 0 AND
               (mp.expires_at IS NULL OR mp.expires_at > NOW()) AND pm.cross_branch_valid) AS can_redeem
       FROM dailywell.member_packages mp
      JOIN dailywell.packages_master pm ON pm.package_code=mp.package_code AND pm.shop_code=mp.shop_code
      WHERE mp.shop_code=$1 AND mp.member_code=$2 AND mp.is_deleted=FALSE AND pm.is_deleted=FALSE
       ORDER BY mp.expires_at ASC NULLS LAST`,
      [context.shopCode, memberCode],
    );

    return { member: member.rows[0], packages: packages.rows };
  }

  async redeemCoupon(
    context: LiffContext,
    memberCode: string,
    packageCode: string,
  ) {
    if (!packageCode) throw new BadRequestException('package_code is required');
    if (!context.branchCode || context.branchCode === 'ALL')
      throw new BadRequestException('Select a branch');

    return this.database.transaction(async (client) => {
      const branch = await client.query(
        'SELECT branch_code FROM dailywell.branches WHERE shop_code=$1 AND branch_code=$2 AND is_deleted=FALSE',
        [context.shopCode, context.branchCode],
      );
      if (!branch.rows.length)
        throw new BadRequestException('Branch not found');
      const pkg = await client.query(
        `SELECT mp.member_pkg_id, mp.remaining_credits, mp.expires_at, mp.status,
                pm.cross_branch_valid
         FROM dailywell.member_packages mp
         JOIN dailywell.packages_master pm ON pm.package_code=mp.package_code AND pm.shop_code=mp.shop_code
         WHERE mp.shop_code=$1 AND mp.member_code=$2 AND mp.package_code=$3
           AND mp.is_deleted=FALSE AND pm.is_deleted=FALSE AND mp.status='ACTIVE'
           AND mp.remaining_credits > 0 AND (mp.expires_at IS NULL OR mp.expires_at > NOW())
         ORDER BY mp.expires_at ASC NULLS LAST, mp.member_pkg_id ASC
         LIMIT 1
         FOR UPDATE`,
        [context.shopCode, memberCode, packageCode],
      );
      if (!pkg.rows.length)
        throw new BadRequestException('Coupon or package not found');

      const row = pkg.rows[0] as Record<string, unknown>;
      if (!row.cross_branch_valid)
        throw new BadRequestException(
          'Package branch eligibility cannot be verified',
        );
      if (row.status !== 'ACTIVE' || Number(row.remaining_credits) < 1) {
        throw new BadRequestException(
          'Coupon or package has no usable credits',
        );
      }
      if (
        row.expires_at &&
        new Date(String(row.expires_at)).getTime() <= Date.now()
      ) {
        throw new BadRequestException('Coupon or package is expired');
      }

      await client.query(
        `UPDATE dailywell.member_packages
         SET remaining_credits=remaining_credits-1,
             status=CASE WHEN remaining_credits-1=0 THEN 'USED_UP' ELSE status END,
             updated_at=NOW()
         WHERE member_pkg_id=$1`,
        [row.member_pkg_id],
      );
      await client.query(
        `INSERT INTO dailywell.package_usage_logs
         (shop_code, branch_code, member_pkg_id, credits_used, order_code)
         VALUES ($1,$2,$3,1,$4)`,
        [context.shopCode, context.branchCode, row.member_pkg_id, null],
      );

      return {
        redeemed: true,
        memberCode,
        packageCode,
        branchCode: context.branchCode,
      };
    });
  }

  async storefront(shopCode: string, branchCode?: string) {
    const branchScope =
      branchCode && branchCode !== 'ALL' ? branchCode : undefined;

    const branches = branchScope
      ? await this.database.query(
          `SELECT branch_code, branch_name, address, phone, open_time, close_time,
                  season_type, operating_days_per_month
           FROM dailywell.branches
           WHERE shop_code=$1 AND branch_code=$2 AND is_deleted=FALSE`,
          [shopCode, branchScope],
        )
      : await this.database.query(
          `SELECT branch_code, branch_name, address, phone, open_time, close_time,
                  season_type, operating_days_per_month
           FROM dailywell.branches
           WHERE shop_code=$1 AND is_deleted=FALSE ORDER BY branch_code`,
          [shopCode],
        );

    const menus = await this.database.query(
      `SELECT menu_code, menu_name, category, container_type, serving_unit,
              pos_price_thb, delivery_price_thb, image_url, is_active
       FROM dailywell.menu_items
       WHERE shop_code=$1 AND is_active=TRUE AND is_deleted=FALSE
       ORDER BY category, menu_code`,
      [shopCode],
    );

    const accounts = branchScope
      ? await this.database.query(
          `SELECT branch_code, promptpay_type, promptpay_id, bank_name,
                  bank_account_no, bank_account_name, qr_payload_or_url, status
           FROM dailywell.branch_payment_accounts
           WHERE shop_code=$1 AND branch_code=$2 AND is_deleted=FALSE AND status='ACTIVE'
           ORDER BY is_primary_account DESC`,
          [shopCode, branchScope],
        )
      : await this.database.query(
          `SELECT branch_code, promptpay_type, promptpay_id, bank_name,
                  bank_account_no, bank_account_name, qr_payload_or_url, status
           FROM dailywell.branch_payment_accounts
           WHERE shop_code=$1 AND is_deleted=FALSE AND status='ACTIVE'
           ORDER BY branch_code, is_primary_account DESC`,
          [shopCode],
        );

    const theme = await this.database.query(
      `SELECT theme_mode, primary_set, primary_hex, secondary_hex, font_size_px,
              text_primary_hex, text_secondary_hex, button_text_hex, radius_card, radius_elem,
              shadow_mode, depth_lift
       FROM dailywell.theme_presets
       WHERE shop_code=$1 AND is_active=TRUE AND is_deleted=FALSE
         AND (branch_code='ALL' OR branch_code=$2)
       ORDER BY CASE WHEN branch_code=$2 THEN 0 ELSE 1 END, theme_preset_id DESC
       LIMIT 1`,
      [shopCode, branchScope ?? 'ALL'],
    );

    return {
      branches: branches.rows,
      menus: menus.rows,
      paymentAccounts: accounts.rows,
      theme: theme.rows[0] ?? null,
    };
  }
}
