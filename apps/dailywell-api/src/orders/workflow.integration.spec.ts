import 'reflect-metadata';
import { readFile } from 'node:fs/promises';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import bcrypt from 'bcryptjs';
import { PGlite } from '@electric-sql/pglite';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import * as XLSX from 'xlsx';
import { vi } from 'vitest';
import { AuthController } from '../auth/auth.controller.js';
import { AuthService } from '../auth/auth.service.js';
import { JwtStrategy } from '../auth/jwt.strategy.js';
import { BranchesController } from '../branches/branches.controller.js';
import { BranchesService } from '../branches/branches.service.js';
import { CatalogController } from '../catalog/catalog.controller.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { DeliveryController } from '../delivery/delivery.controller.js';
import { DeliveryService } from '../delivery/delivery.service.js';
import { ExcelController } from '../excel/excel.controller.js';
import { ExcelService } from '../excel/excel.service.js';
import { OwnerOnlyGuard } from '../common/owner-only.guard.js';
import { RolesGuard } from '../common/rbac.guard.js';
import { DatabaseService } from '../database/database.service.js';
import { PromosController } from '../promos/promos.controller.js';
import { PromosService } from '../promos/promos.service.js';
import { ReportsController } from '../reports/reports.controller.js';
import { ReportsService } from '../reports/reports.service.js';
import { ShopProfileController } from '../shops/shop-profile.controller.js';
import { ShopProfileService } from '../shops/shop-profile.service.js';
import { ThemesController } from '../themes/themes.controller.js';
import { ThemesService } from '../themes/themes.service.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';

describe('isolated store workflow', () => {
  let database: PGlite;
  let app: INestApplication;
  let jwt: JwtService;
  let owner: { accessToken: string; refreshToken: string };
  let admin: { accessToken: string };
  let manager: { accessToken: string };
  let cashier: { accessToken: string; refreshToken: string };
  let menuIds: { salad: string; dressing: string; iceCream: string };
  let ingredientId: string;

  beforeAll(async () => {
    database = new PGlite();
    const initial = await readFile(new URL('../../prisma/migrations/202612040001_initial_dailywell_schema/migration.sql', import.meta.url), 'utf8');
    await database.exec(initial.replace('CREATE EXTENSION IF NOT EXISTS pgcrypto;', ''));
    for (const migration of ['202612050001_theme_button_text_color', '202612050002_system_default_theme', '202612060001_kitchen_queue', '202612060002_shop_profile', '202612070001_default_pos_pin', '202612070002_default_pos_pin_six_digits', '202612092120_add_menu_categories_tags', '202612092220_remove_catalog_classification_codes', '202612092230_catalog_numeric_ids', '202612092240_running_numbers', '202612092250_loyalty_numeric_ids', '202612092260_theme_preset_numeric_ids', '202612092270_payment_account_numeric_ids', '202612100001_promo_slots_and_customer_slides', '202612100005_catalog_display_codes', '202612100006_pos_checkout_details', '202612100007_menu_stock_deduction', '202612100008_manual_order_discount', '202612100009_ingredient_management_fields']) {
      await database.exec(await readFile(new URL(`../../prisma/migrations/${migration}/migration.sql`, import.meta.url), 'utf8'));
    }
    const menus = await database.query<{ menu_id: string; menu_name: string }>(
      'SELECT menu_id, menu_name FROM dailywell.menu_items',
    );
    menuIds = {
      salad: String(menus.rows.find((row) => row.menu_name === 'สลัดบาร์ชุดเริ่มต้น')?.menu_id),
      dressing: String(menus.rows.find((row) => row.menu_name === 'น้ำสลัดซีซาร์โฮมเมด')?.menu_id),
      iceCream: String(menus.rows.find((row) => row.menu_name === 'ไอศกรีมโฮมเมดรสเสาวรส')?.menu_id),
    };
    const ingredient = await database.query<{ ingredient_id: string }>(
      "SELECT ingredient_id FROM dailywell.ingredients_catalog WHERE item_name='ผักสลัดกรีนโอ๊ค/เรดโอ๊ค'",
    );
    ingredientId = String(ingredient.rows[0].ingredient_id);
    const passwordHash = await bcrypt.hash('test-password', 4);
    await database.query('UPDATE dailywell.users SET password_hash=$1 WHERE user_code=ANY($2)',
      [passwordHash, ['USR-OWNER-01', 'USR-SUPER-01', 'USR-MGR-01', 'USR-CASH-01']]);
    await database.query('UPDATE dailywell.ingredients_catalog SET yield_percent=100 WHERE ingredient_id=$1', [ingredientId]);
    await database.query(
      'INSERT INTO dailywell.recipe_bom (shop_code, menu_id, ingredient_id, qty_per_unit) VALUES ($1,$2,$3,10)',
      ['SHP-DAILYWELL', menuIds.salad, ingredientId],
    );
    await database.query(
      'INSERT INTO dailywell.branch_inventory (shop_code, branch_code, ingredient_id, on_hand_recipe_qty) VALUES ($1,$2,$3,100)',
      ['SHP-DAILYWELL', 'BR-02', ingredientId],
    );
    const adapter = {
      query: (sql: string, values?: unknown[]) => database.query(sql, values),
      transaction: (work: (client: unknown) => Promise<unknown>) => database.transaction((client) => work(client)),
    };
    const secret = 'isolated-test-secret';
    jwt = new JwtService({ secret, signOptions: { expiresIn: '15m' } });
    const config = {
      getOrThrow: (name: string) => name === 'JWT_SECRET' ? secret : undefined,
      get: (name: string, fallback?: string) => name === 'JWT_REFRESH_TTL' ? '30d' : fallback,
    };
    const module = await Test.createTestingModule({
      controllers: [AuthController, ThemesController, OrdersController, PromosController, BranchesController, CatalogController, ExcelController, DeliveryController, ReportsController, ShopProfileController],
      providers: [
        AuthService, JwtStrategy, ThemesService, OrdersService, PromosService, BranchesService, CatalogService, ExcelService, DeliveryService, ReportsService, ShopProfileService, RolesGuard, OwnerOnlyGuard,
        { provide: DatabaseService, useValue: adapter },
        { provide: ConfigService, useValue: config },
        { provide: JwtService, useValue: jwt },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
    const login = async (email: string) => (await request(app.getHttpServer()).post('/auth/login')
      .send({ email, password: 'test-password' }).expect(201)).body;
    owner = await login('owner@dailywell.app');
    admin = await login('superadmin@dailywell.app');
    manager = await login('manager@dailywell.app');
    cashier = await login('cashier@dailywell.app');
  }, 30000);

  afterAll(async () => {
    await app?.close();
    await database?.close();
  });

  it('returns only POS operators for the bound branch and the currently open shift', async () => {
    const operators = await request(app.getHttpServer())
      .get('/auth/pos-operators')
      .auth(cashier.accessToken, { type: 'bearer' })
      .expect(200);
    expect(operators.body.map((operator: { role_code: string }) => operator.role_code).sort())
      .toEqual(['CASHIER', 'MANAGER', 'OWNER']);

    await request(app.getHttpServer())
      .post('/pos/shifts/open')
      .auth(cashier.accessToken, { type: 'bearer' })
      .send({ opening_cash_thb: 500 })
      .expect(201);
    const current = await request(app.getHttpServer())
      .get('/pos/shifts/current')
      .auth(cashier.accessToken, { type: 'bearer' })
      .expect(200);
    expect(current.body).toMatchObject({ status: 'OPEN', branch_code: 'BR-02' });

    await request(app.getHttpServer())
      .post('/auth/pos-unlock')
      .auth(cashier.accessToken, { type: 'bearer' })
      .send({ userCode: 'USR-CASH-01', pin: '0000' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/auth/pos-unlock')
      .auth(cashier.accessToken, { type: 'bearer' })
      .send({ userCode: 'USR-CASH-01', pin: '000000' })
      .expect(201)
      .expect(({ body }) => expect(body.user).toMatchObject({
        userCode: 'USR-CASH-01',
        shopCode: 'SHP-DAILYWELL',
        branchCode: 'BR-02',
        role: 'CASHIER',
      }));
  });

  it('lets a Super Admin operate POS for a selected shop without store staff', async () => {
    const branchSession = await request(app.getHttpServer())
      .post('/auth/switch-branch')
      .auth(admin.accessToken, { type: 'bearer' })
      .send({ branchCode: 'BR-01' })
      .expect(201);
    const operators = await request(app.getHttpServer())
      .get('/auth/pos-operators')
      .auth(branchSession.body.accessToken, { type: 'bearer' })
      .expect(200);
    expect(operators.body).toEqual([
      { user_code: 'USR-SUPER-01', full_name: 'System Super Admin', role_code: 'SUPER_ADMIN' },
    ]);

    await request(app.getHttpServer())
      .post('/auth/pos-unlock')
      .auth(branchSession.body.accessToken, { type: 'bearer' })
      .send({ userCode: 'USR-SUPER-01', pin: '000000' })
      .expect(201)
      .expect(({ body }) => expect(body.user).toMatchObject({
        userCode: 'USR-SUPER-01',
        shopCode: 'SHP-BHOUSE',
        branchCode: 'BR-01',
        role: 'SUPER_ADMIN',
      }));
  });

  it('updates only the current shop profile with validated URL fields and an audit record', async () => {
    await request(app.getHttpServer()).get('/tenants/current/branding').expect(401);
    const branding = await request(app.getHttpServer()).get('/tenants/current/branding').auth(cashier.accessToken, { type: 'bearer' }).expect(200);
    expect(branding.body).toMatchObject({ shop_code: 'SHP-DAILYWELL' });
    expect(branding.body).not.toHaveProperty('contact_email');
    await request(app.getHttpServer()).get('/tenants/current/profile').auth(cashier.accessToken, { type: 'bearer' }).expect(403);
    const manager = jwt.sign({ sub: 'USR-MGR-01', shopCode: 'SHP-DAILYWELL', branchCode: 'BR-02', role: 'MANAGER' });
    await request(app.getHttpServer()).patch('/tenants/current/profile').auth(manager, { type: 'bearer' }).send({ shop_name: 'Denied' }).expect(403);
    await request(app.getHttpServer()).patch('/tenants/current/profile').auth(owner.accessToken, { type: 'bearer' }).send({ shop_icon_url: 'javascript:alert(1)' }).expect(400);
    await request(app.getHttpServer()).patch('/tenants/current/profile').auth(owner.accessToken, { type: 'bearer' }).send({ website_url: 'https://user:pass@example.test' }).expect(400);
    await request(app.getHttpServer()).patch('/tenants/current/profile').auth(owner.accessToken, { type: 'bearer' }).send({ shop_code: 'SHP-BHOUSE', plan_code: 'PLN-BHOUSE-ALL' }).expect(400);
    const updated = await request(app.getHttpServer()).patch('/tenants/current/profile').auth(owner.accessToken, { type: 'bearer' }).send({ shop_name: 'Updated Shop', brand_name: 'Updated Brand', shop_description: 'Details', shop_icon_url: 'https://images.example.test/logo.png', contact_phone: '0801234567', contact_email: 'owner@example.test', website_url: 'https://example.test/shop' }).expect(200);
    expect(updated.body).toMatchObject({ shop_code: 'SHP-DAILYWELL', shop_name: 'Updated Shop', shop_icon_url: 'https://images.example.test/logo.png' });
    const other = await database.query<{ shop_name: string; shop_icon_url: string | null }>("SELECT shop_name, shop_icon_url FROM dailywell.tenants WHERE shop_code='SHP-BHOUSE'");
    expect(other.rows[0].shop_name).not.toBe('Updated Shop');
    expect(other.rows[0].shop_icon_url).toBeNull();
    const audit = await database.query<{ action_type: string }>("SELECT action_type FROM dailywell.audit_logs WHERE shop_code='SHP-DAILYWELL' AND action_type='UPDATE_SHOP_PROFILE'");
    expect(audit.rows).toHaveLength(1);
    const cleared = await request(app.getHttpServer()).patch('/tenants/current/profile').auth(admin.accessToken, { type: 'bearer' }).send({ shop_icon_url: '' }).expect(200);
    expect(cleared.body.shop_icon_url).toBeNull();
  });

  it('restricts system defaults, saves and resets shop themes, and copies defaults to new shops', async () => {
    const systemTheme = {
      theme_mode: 'dark', primary_set: 'custom', primary_hex: '#123456', secondary_hex: '#abcdef',
      font_size_px: 16, text_primary_hex: '#ffffff', text_secondary_hex: '#dddddd', button_text_hex: '#ffffff',
      radius_card: '14px', radius_elem: '10px', shadow_mode: 'soft', depth_lift: 4,
    };
    await request(app.getHttpServer()).put('/themes/system-default').auth(owner.accessToken, { type: 'bearer' }).send(systemTheme).expect(403);
    await request(app.getHttpServer()).put('/themes/system-default').auth(admin.accessToken, { type: 'bearer' }).send(systemTheme).expect(200);
    await request(app.getHttpServer()).put('/themes/system-default').auth(admin.accessToken, { type: 'bearer' })
      .send({ ...systemTheme, primary_hex: '#50C878', button_text_hex: '#00280E' }).expect(200);
    await request(app.getHttpServer()).put('/themes/active').auth(cashier.accessToken, { type: 'bearer' }).send(systemTheme).expect(403);
    await request(app.getHttpServer()).put('/themes/active').auth(owner.accessToken, { type: 'bearer' })
      .send({ ...systemTheme, primary_hex: '#654321' }).expect(200);
    const active = await request(app.getHttpServer()).get('/themes/active').auth(owner.accessToken, { type: 'bearer' }).expect(200);
    expect(active.body.primary_hex).toBe('#654321');
    const reset = await request(app.getHttpServer()).post('/themes/reset-default').auth(owner.accessToken, { type: 'bearer' }).send({}).expect(201);
    expect(reset.body.primary_hex).toBe('#50C878');
    const shopPresets = await request(app.getHttpServer()).get('/themes/presets').auth(owner.accessToken, { type: 'bearer' }).expect(200);
    expect(shopPresets.body.every((preset: Record<string, unknown>) => !('preset_code' in preset))).toBe(true);
    const otherTheme = await database.query<{ theme_preset_id: number; primary_hex: string }>(
      "SELECT theme_preset_id, primary_hex FROM dailywell.theme_presets WHERE shop_code='SHP-BHOUSE' AND primary_hex='#B97A82'",
    );
    await request(app.getHttpServer()).put('/themes/active').auth(owner.accessToken, { type: 'bearer' })
      .send({ theme_preset_id: otherTheme.rows[0].theme_preset_id }).expect(400);
    const otherShop = await database.query<{ primary_hex: string }>("SELECT primary_hex FROM dailywell.theme_presets WHERE shop_code='SHP-BHOUSE' AND primary_hex='#B97A82'");
    expect(otherShop.rows[0].primary_hex).toBe('#B97A82');
    await database.exec("INSERT INTO dailywell.tenants (shop_code, shop_slug, shop_name, brand_name, plan_code) VALUES ('TEST-SHOP', 'test-shop', 'Test', 'Test', 'PLN-FREE')");
    const copied = await database.query<{ primary_hex: string; button_text_hex: string }>(
      "SELECT primary_hex, button_text_hex FROM dailywell.theme_presets WHERE shop_code='TEST-SHOP' AND is_active=TRUE",
    );
    expect(copied.rows).toEqual([{ primary_hex: '#50C878', button_text_hex: '#00280E' }]);
  }, 15000);

  it('confirms a review once and atomically deducts BOM stock with the correct promotion', async () => {
    await database.query('UPDATE dailywell.menu_items SET stock_deduction_enabled=TRUE WHERE menu_id=$1', [menuIds.salad]);
    const member = await database.query<{ member_id: string }>(
      "INSERT INTO dailywell.members (shop_code, full_name, phone) VALUES ('SHP-DAILYWELL', 'Order Member', '0800000001') RETURNING member_id",
    );
    const review = await request(app.getHttpServer()).post('/order-reviews').auth(owner.accessToken, { type: 'bearer' })
      .send({ branch_code: 'BR-02', member_id: member.rows[0].member_id, order_type: 'TAKEAWAY', payment_method: 'CASH', cash_received_thb: 150, items: [{ menu_id: menuIds.salad, qty: 1 }, { menu_id: menuIds.dressing, qty: 1 }] }).expect(201);
    expect(review.body.net_total_thb).toBe(109);
    const confirmations = await Promise.all([
      request(app.getHttpServer()).post(`/order-reviews/${review.body.review_id}/confirm`).auth(owner.accessToken, { type: 'bearer' }),
      request(app.getHttpServer()).post(`/order-reviews/${review.body.review_id}/confirm`).auth(owner.accessToken, { type: 'bearer' }),
    ]);
    expect(confirmations.map((response) => response.status).sort()).toEqual([201, 400]);
    expect(confirmations.find((response) => response.status === 201)?.body.net_total_thb).toBe(109);
    const persistedOrder = await database.query<{ member_id: number | string; order_type: string; cash_received_thb: string; cash_change_thb: string }>(
      "SELECT member_id, order_type, cash_received_thb, cash_change_thb FROM dailywell.pos_orders WHERE order_code=$1",
      [confirmations.find((response) => response.status === 201)?.body.order_code],
    );
    expect(Number(persistedOrder.rows[0].member_id)).toBe(Number(member.rows[0].member_id));
    expect(persistedOrder.rows[0]).toMatchObject({
      order_type: 'TAKEAWAY',
      cash_received_thb: '150.00',
      cash_change_thb: '41.00',
    });
    const stock = await database.query<{ on_hand_recipe_qty: string }>("SELECT on_hand_recipe_qty FROM dailywell.branch_inventory WHERE branch_code='BR-02' AND ingredient_id=$1", [ingredientId]);
    expect(Number(stock.rows[0].on_hand_recipe_qty)).toBe(90);
    expect((await database.query('SELECT * FROM dailywell.pos_orders')).rows).toHaveLength(1);
    expect((await database.query('SELECT * FROM dailywell.stock_movements')).rows).toHaveLength(1);
    const recent = await request(app.getHttpServer()).get('/orders/confirmed?branch_code=BR-02').auth(owner.accessToken, { type: 'bearer' }).expect(200);
    expect(recent.body).toHaveLength(1);
    expect(recent.body[0]).toMatchObject({ branch_code: 'BR-02', order_code: expect.stringMatching(/^ORD-\d{4,}$/) });
    await request(app.getHttpServer()).get('/orders/confirmed?branch_code=BR-01').auth(cashier.accessToken, { type: 'bearer' }).expect(403);
  }, 15000);

  it('creates promotion packages with generated codes', async () => {
    const response = await request(app.getHttpServer())
      .post('/promo-packages')
      .auth(owner.accessToken, { type: 'bearer' })
      .send({ promo_name: 'Generated promotion', promo_type: 'BUNDLE_DISCOUNT' })
      .expect(201);
    expect(response.body.promo_code).toMatch(/^PRM-\d{3,}$/);
  });

  it('persists category slots and customer slides within the manager branch scope', async () => {
    const categoryResult = await database.query<{ category: string }>(
      'SELECT category FROM dailywell.menu_items WHERE menu_id=$1',
      [menuIds.salad],
    );
    const category = categoryResult.rows[0].category;
    const created = await request(app.getHttpServer())
      .post('/promo-packages')
      .auth(owner.accessToken, { type: 'bearer' })
      .send({
        promo_name: 'Branch category bundle',
        promo_type: 'BUY_X_GET_Y_FREE',
        branch_scope: 'BR-02',
        pricing_mode: 'SELECTIVE_SLOTS',
        items: [
          { scope_type: 'CATEGORY', category_name: category, role_in_promo: 'ELIGIBLE_BUY', is_charged: true },
          { scope_type: 'CATEGORY', category_name: category, role_in_promo: 'FREE_REWARD', is_charged: false },
        ],
      })
      .expect(201);
    const listed = await request(app.getHttpServer())
      .get('/promo-packages')
      .auth(owner.accessToken, { type: 'bearer' })
      .expect(200);
    expect(listed.body.find((promo: { promo_code: string }) => promo.promo_code === created.body.promo_code).items)
      .toMatchObject([
        { scope_type: 'CATEGORY', category_name: category, slot_index: 0, is_charged: true },
        { scope_type: 'CATEGORY', category_name: category, slot_index: 1, is_charged: false },
      ]);

    await request(app.getHttpServer())
      .patch(`/promo-packages/${created.body.promo_code}`)
      .auth(manager.accessToken, { type: 'bearer' })
      .send({ promo_name: 'Manager updated bundle' })
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/promo-packages/${created.body.promo_code}`)
      .auth(manager.accessToken, { type: 'bearer' })
      .send({ branch_scope: 'BR-01' })
      .expect(403);

    const globalSettings = {
      branch_scope: 'ALL',
      slide_duration_seconds: 6,
      recommended_menu_ids: [menuIds.salad],
      slides: [{
        slide_code: 'GLOBAL-01', slide_order: 0, badge: 'แนะนำ', price_tag: '',
        title: 'เมนูทุกสาขา', subtitle: '', image_url: '', is_active: true,
      }],
    };
    await request(app.getHttpServer())
      .put('/promo-packages/customer-slides')
      .auth(owner.accessToken, { type: 'bearer' })
      .send(globalSettings)
      .expect(200);
    const inherited = await request(app.getHttpServer())
      .get('/promo-packages/customer-slides?branch_scope=BR-02&effective=true')
      .auth(manager.accessToken, { type: 'bearer' })
      .expect(200);
    expect(inherited.body).toMatchObject(globalSettings);
    const unconfigured = await request(app.getHttpServer())
      .get('/promo-packages/customer-slides?branch_scope=BR-02')
      .auth(manager.accessToken, { type: 'bearer' })
      .expect(200);
    expect(unconfigured.body.slides).toEqual([]);

    const displaySettings = {
      branch_scope: 'BR-02',
      slide_duration_seconds: 4.5,
      recommended_menu_ids: [menuIds.salad],
      slides: [{
        slide_code: 'SLD-01',
        slide_order: 0,
        badge: 'แนะนำ',
        price_tag: 'ราคาพิเศษ',
        title: 'เมนูประจำสาขา',
        subtitle: 'รายการแนะนำ',
        image_url: 'https://example.test/slide.jpg',
        is_active: true,
      }],
    };
    await request(app.getHttpServer())
      .put('/promo-packages/customer-slides')
      .auth(manager.accessToken, { type: 'bearer' })
      .send(displaySettings)
      .expect(200);
    const loadedSettings = await request(app.getHttpServer())
      .get('/promo-packages/customer-slides?branch_scope=BR-02')
      .auth(manager.accessToken, { type: 'bearer' })
      .expect(200);
    expect(loadedSettings.body).toMatchObject(displaySettings);
    const overridden = await request(app.getHttpServer())
      .get('/promo-packages/customer-slides?branch_scope=BR-02&effective=true')
      .auth(manager.accessToken, { type: 'bearer' })
      .expect(200);
    expect(overridden.body).toMatchObject(displaySettings);
    await request(app.getHttpServer())
      .put('/promo-packages/customer-slides')
      .auth(manager.accessToken, { type: 'bearer' })
      .send({ ...displaySettings, slides: [], recommended_menu_ids: [] })
      .expect(200);
    const emptyOverride = await request(app.getHttpServer())
      .get('/promo-packages/customer-slides?branch_scope=BR-02&effective=true')
      .auth(manager.accessToken, { type: 'bearer' })
      .expect(200);
    expect(emptyOverride.body).toMatchObject({ branch_scope: 'BR-02', slides: [], recommended_menu_ids: [] });
    await request(app.getHttpServer())
      .get('/promo-packages/customer-slides?branch_scope=BR-01')
      .auth(manager.accessToken, { type: 'bearer' })
      .expect(403);
  });

  it('calculates scoped dashboard estimates only when costs are available and hides net profit from managers', async () => {
    await database.exec(`INSERT INTO dailywell.branch_opex_schedules
      (shop_code, branch_code, month_no, month_label, season_type, operating_days, daily_sales_target_thb, monthly_sales_target_thb, total_opex_thb, bep_daily_thb)
      VALUES ('SHP-DAILYWELL', 'BR-02', EXTRACT(MONTH FROM (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Bangkok')), 'Test', 'REGULAR', 20, 1000, 20000, 2000, 500)
      ON CONFLICT (branch_code, month_no) DO UPDATE SET operating_days=20, daily_sales_target_thb=1000, total_opex_thb=2000, bep_daily_thb=500`);
    const incomplete = await request(app.getHttpServer()).get('/reports/daily-dashboard?branch_code=BR-02').auth(owner.accessToken, { type: 'bearer' }).expect(200);
    expect(incomplete.body).toMatchObject({ net_sales_thb: 109, order_count: 1, gp_percent: null, net_profit_before_tax_estimate_thb: null, daily_target_thb: 1000, daily_bep_thb: 500 });
    await database.query(
      'INSERT INTO dailywell.recipe_bom (shop_code, menu_id, ingredient_id, qty_per_unit) VALUES ($1,$2,$3,2)',
      ['SHP-DAILYWELL', menuIds.dressing, ingredientId],
    );
    await database.query(
      `INSERT INTO dailywell.stock_movements (shop_code, branch_code, ingredient_id, movement_type, qty_delta, reference_code, note)
       SELECT shop_code, branch_code, $1, 'SALE_DEDUCT', -2, order_code, $2 FROM dailywell.pos_orders WHERE branch_code='BR-02'`,
      [ingredientId, `BOM deduction for ${menuIds.dressing}`],
    );
    const complete = await request(app.getHttpServer()).get('/reports/daily-dashboard?branch_code=BR-02').auth(owner.accessToken, { type: 'bearer' }).expect(200);
    expect(complete.body.gp_percent).toBeCloseTo((109 - 1.44) / 109 * 100);
    expect(complete.body.net_profit_before_tax_estimate_thb).toBeCloseTo(109 - 1.44 - 100);
    expect(complete.body.target_by_now_thb).toBeGreaterThanOrEqual(0);
    expect(complete.body.target_by_now_thb).toBeLessThanOrEqual(1000);
    await database.exec("INSERT INTO dailywell.branches (branch_code, shop_code, branch_name, open_time, close_time) VALUES ('BR-DASH-TEST', 'SHP-DAILYWELL', 'Dashboard Test', '00:00', '23:59')");
    const missingBranchTarget = await request(app.getHttpServer()).get('/reports/daily-dashboard').auth(owner.accessToken, { type: 'bearer' }).expect(200);
    expect(missingBranchTarget.body.daily_target_thb).toBeNull();
    expect(missingBranchTarget.body.net_profit_before_tax_estimate_thb).toBeNull();
    await database.exec(`INSERT INTO dailywell.branch_opex_schedules
      (shop_code, branch_code, month_no, month_label, season_type, operating_days, daily_sales_target_thb, monthly_sales_target_thb, total_opex_thb, bep_daily_thb)
      VALUES ('SHP-DAILYWELL', 'BR-DASH-TEST', EXTRACT(MONTH FROM (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Bangkok')), 'Test', 'REGULAR', 10, 700, 7000, 500, 300)`);
    const combined = await request(app.getHttpServer()).get('/reports/daily-dashboard').auth(owner.accessToken, { type: 'bearer' }).expect(200);
    expect(combined.body.daily_target_thb).toBe(1700);
    expect(combined.body.daily_bep_thb).toBe(800);
    expect(combined.body.net_profit_before_tax_estimate_thb).toBeCloseTo(109 - 1.44 - 150);
    expect(combined.body.target_by_now_thb).toBeGreaterThanOrEqual(0);
    expect(combined.body.target_by_now_thb).toBeLessThanOrEqual(1700);
    const manager = jwt.sign({ sub: 'USR-MGR-01', shopCode: 'SHP-DAILYWELL', branchCode: 'BR-02', role: 'MANAGER' });
    const scoped = await request(app.getHttpServer()).get('/reports/daily-dashboard').auth(manager, { type: 'bearer' }).expect(200);
    expect(scoped.body).not.toHaveProperty('net_profit_before_tax_estimate_thb');
    await request(app.getHttpServer()).get('/reports/daily-dashboard?branch_code=BR-01').auth(manager, { type: 'bearer' }).expect(400);
    await request(app.getHttpServer()).get('/reports/daily-dashboard').auth(cashier.accessToken, { type: 'bearer' }).expect(403);
    await database.exec("DELETE FROM dailywell.branch_opex_schedules WHERE branch_code='BR-DASH-TEST'; DELETE FROM dailywell.branches WHERE branch_code='BR-DASH-TEST'");
    await database.query('DELETE FROM dailywell.stock_movements WHERE note=$1', [`BOM deduction for ${menuIds.dressing}`]);
    await database.query('DELETE FROM dailywell.recipe_bom WHERE menu_id=$1 AND ingredient_id=$2', [menuIds.dressing, ingredientId]);
  });

  it('shows a branch-scoped kitchen queue without financial data and enforces status permissions', async () => {
    await database.exec("INSERT INTO dailywell.users (user_code, shop_code, branch_scope, full_name, role_code) VALUES ('TEST-KITCHEN', 'SHP-DAILYWELL', 'BR-02', 'Kitchen', 'KITCHEN_PREP')");
    const kitchen = jwt.sign({ sub: 'TEST-KITCHEN', shopCode: 'SHP-DAILYWELL', branchCode: 'BR-02', role: 'KITCHEN_PREP' });
    const queue = await request(app.getHttpServer()).get('/kitchen/orders').auth(kitchen, { type: 'bearer' }).expect(200);
    expect(queue.body).toHaveLength(1);
    expect(queue.body[0]).toMatchObject({ branch_code: 'BR-02', prep_status: 'PENDING', items: expect.any(Array) });
    expect(JSON.stringify(queue.body)).not.toMatch(/price|total|payment/);
    await request(app.getHttpServer()).get('/kitchen/orders?branch_code=BR-01').auth(kitchen, { type: 'bearer' }).expect(403);
    await request(app.getHttpServer()).get('/kitchen/orders').auth(cashier.accessToken, { type: 'bearer' }).expect(403);
    const orderId = queue.body[0].order_id;
    await request(app.getHttpServer()).patch(`/kitchen/orders/${orderId}`).auth(kitchen, { type: 'bearer' }).send({ expected_status: 'PENDING', status: 'PREPARING' }).expect(403);
    await request(app.getHttpServer()).patch(`/kitchen/orders/${orderId}`).auth(owner.accessToken, { type: 'bearer' }).send({ expected_status: 'PENDING', status: 'READY' }).expect(400);
    for (const [expected_status, status] of [['PENDING', 'PREPARING'], ['PREPARING', 'READY'], ['READY', 'COMPLETED']]) {
      await request(app.getHttpServer()).patch(`/kitchen/orders/${orderId}`).auth(owner.accessToken, { type: 'bearer' }).send({ expected_status, status }).expect(200);
    }
    await request(app.getHttpServer()).patch(`/kitchen/orders/${orderId}`).auth(owner.accessToken, { type: 'bearer' }).send({ expected_status: 'READY', status: 'COMPLETED' }).expect(400);
    const empty = await request(app.getHttpServer()).get('/kitchen/orders').auth(kitchen, { type: 'bearer' }).expect(200);
    expect(empty.body).toHaveLength(0);
  });

  it('manages ingredients and packaging only for authorized users and within the current shop', async () => {
    const manager = jwt.sign({ sub: 'USR-MGR-01', shopCode: 'SHP-DAILYWELL', branchCode: 'BR-02', role: 'MANAGER' });
    const kitchen = jwt.sign({ sub: 'TEST-KITCHEN', shopCode: 'SHP-DAILYWELL', branchCode: 'BR-02', role: 'KITCHEN_PREP' });
    const ingredient = { item_name: 'Test Ingredient', item_scope: 'INGREDIENT', purchase_unit: 'kg', purchase_cost_thb: 120, pack_to_recipe_qty: 1000, recipe_unit: 'g', yield_percent: 90, image_url: 'https://images.example.test/item.png' };
    await request(app.getHttpServer()).post('/ingredients').auth(manager, { type: 'bearer' }).send(ingredient).expect(403);
    await request(app.getHttpServer()).post('/ingredients').auth(kitchen, { type: 'bearer' }).send(ingredient).expect(403);
    await request(app.getHttpServer()).post('/ingredients').auth(owner.accessToken, { type: 'bearer' }).send({ ...ingredient, item_scope: ['INGREDIENT'] }).expect(400);
    await request(app.getHttpServer()).post('/ingredients').auth(owner.accessToken, { type: 'bearer' }).send({ ...ingredient, yield_percent: 0.001 }).expect(400);
    await request(app.getHttpServer()).post('/ingredients').auth(owner.accessToken, { type: 'bearer' }).send({ ...ingredient, image_url: 'javascript:alert(1)' }).expect(400);
    const created = await request(app.getHttpServer()).post('/ingredients').auth(owner.accessToken, { type: 'bearer' }).send(ingredient).expect(201);
    const ingredientRowId = String(created.body.ingredient_id);
    const duplicateName = await request(app.getHttpServer()).post('/ingredients').auth(owner.accessToken, { type: 'bearer' }).send(ingredient).expect(201);
    expect(duplicateName.body.ingredient_id).not.toBe(ingredientRowId);
    const packaging = await request(app.getHttpServer()).post('/ingredients').auth(owner.accessToken, { type: 'bearer' }).send({ ...ingredient, item_scope: 'PACKAGING' }).expect(201);
    expect(packaging.body.item_scope).toBe('PACKAGING');
    await request(app.getHttpServer()).patch(`/ingredients/${ingredientRowId}`).auth(manager, { type: 'bearer' }).send({ item_name: 'Denied' }).expect(403);
    await request(app.getHttpServer()).patch(`/ingredients/${ingredientRowId}`).auth(owner.accessToken, { type: 'bearer' }).send({ shop_code: 'SHP-BHOUSE' }).expect(400);
    await request(app.getHttpServer()).patch(`/ingredients/${ingredientRowId}`).auth(owner.accessToken, { type: 'bearer' }).send({ pack_to_recipe_qty: 0.00001 }).expect(400);
    const updated = await request(app.getHttpServer()).patch(`/ingredients/${ingredientRowId}`).auth(owner.accessToken, { type: 'bearer' }).send({ item_name: 'Updated Ingredient', purchase_cost_thb: 135 }).expect(200);
    expect(updated.body).toMatchObject({ item_name: 'Updated Ingredient', shop_code: 'SHP-DAILYWELL' });
    const otherIngredient = await database.query<{ ingredient_id: string }>(
      "INSERT INTO dailywell.ingredients_catalog (shop_code, item_name) VALUES ('SHP-BHOUSE', 'Other Shop') RETURNING ingredient_id",
    );
    await request(app.getHttpServer()).patch(`/ingredients/${otherIngredient.rows[0].ingredient_id}`).auth(owner.accessToken, { type: 'bearer' }).send({ item_name: 'Denied' }).expect(400);
    const kitchenItems = await request(app.getHttpServer()).get('/ingredients').auth(kitchen, { type: 'bearer' }).expect(200);
    const visible = kitchenItems.body.find((item: { ingredient_id: string | number }) => String(item.ingredient_id) === ingredientRowId);
    expect(visible.item_name).toBe('Updated Ingredient');
    expect(visible).not.toHaveProperty('purchase_cost_thb');
    expect(visible).not.toHaveProperty('yield_percent');
    const audit = await database.query("SELECT action_type FROM dailywell.audit_logs WHERE target_id=$1 AND action_type IN ('CREATE_INGREDIENT', 'UPDATE_INGREDIENT')", [ingredientRowId]);
    expect(audit.rows).toHaveLength(2);
  });

  it('rolls back the order and stock movement when stock is insufficient', async () => {
    await database.query('UPDATE dailywell.menu_items SET stock_deduction_enabled=TRUE WHERE menu_id=$1', [menuIds.salad]);
    await database.query("UPDATE dailywell.branch_inventory SET on_hand_recipe_qty=5 WHERE branch_code='BR-02' AND ingredient_id=$1", [ingredientId]);
    const stockMovementsBefore = (await database.query('SELECT * FROM dailywell.stock_movements')).rows.length;
    await request(app.getHttpServer()).post('/pos/orders').auth(owner.accessToken, { type: 'bearer' })
      .send({ branch_code: 'BR-02', items: [{ menu_id: menuIds.salad, qty: 1 }] }).expect(400);
    const stock = await database.query<{ on_hand_recipe_qty: string }>("SELECT on_hand_recipe_qty FROM dailywell.branch_inventory WHERE branch_code='BR-02' AND ingredient_id=$1", [ingredientId]);
    expect(Number(stock.rows[0].on_hand_recipe_qty)).toBe(5);
    expect((await database.query('SELECT * FROM dailywell.pos_orders')).rows).toHaveLength(1);
    expect((await database.query('SELECT * FROM dailywell.stock_movements')).rows).toHaveLength(stockMovementsBefore);
  });

  it('limits branch-scoped POS alerts, reports, shifts, and reviews to the assigned branch', async () => {
    await database.exec(`
      INSERT INTO dailywell.branches (branch_code, shop_code, branch_name) VALUES ('BR-03', 'SHP-DAILYWELL', 'Other branch');
      INSERT INTO dailywell.transfer_alert_logs (shop_code, branch_code, account_summary, amount_thb)
      VALUES ('SHP-DAILYWELL', 'BR-02', 'A', 10), ('SHP-DAILYWELL', 'BR-03', 'B', 20);
      INSERT INTO dailywell.pos_shifts (shop_code, branch_code, opened_by_user)
      VALUES ('SHP-DAILYWELL', 'BR-03', 'USR-MGR-01');
    `);
    const alerts = await request(app.getHttpServer()).get('/payments/transfer-alerts').auth(cashier.accessToken, { type: 'bearer' }).expect(200);
    expect(alerts.body.map((alert: { branch_code: string }) => alert.branch_code)).toEqual(['BR-02']);
    const cashierBranches = await request(app.getHttpServer()).get('/branches').auth(cashier.accessToken, { type: 'bearer' }).expect(200);
    expect(cashierBranches.body.map((branch: { branch_code: string }) => branch.branch_code)).toEqual(['BR-02']);
    expect(cashierBranches.body[0]).not.toHaveProperty('capex_standard_thb');
    expect(cashierBranches.body[0]).not.toHaveProperty('monthly_depreciation_thb');
    await request(app.getHttpServer()).get('/branches/BR-03/payment-accounts').auth(cashier.accessToken, { type: 'bearer' }).expect(403);
    const ownerBranch = await request(app.getHttpServer()).post('/auth/switch-branch').auth(owner.accessToken, { type: 'bearer' })
      .send({ branchCode: 'BR-02' }).expect(201);
    const ownerBranches = await request(app.getHttpServer()).get('/branches').auth(ownerBranch.body.accessToken, { type: 'bearer' }).expect(200);
    expect(ownerBranches.body.map((branch: { branch_code: string }) => branch.branch_code)).toEqual(['BR-02', 'BR-03']);
    const accountColumns = await database.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_schema='dailywell' AND table_name='branch_payment_accounts' AND column_name='account_rule_id'",
    );
    expect(accountColumns.rows).toHaveLength(0);
    const otherAccountId = await database.query<{ account_id: number }>(
      "SELECT account_id FROM dailywell.branch_payment_accounts WHERE shop_code='SHP-BHOUSE' AND branch_code='BR-01'",
    );
    await request(app.getHttpServer()).put('/branches/BR-02/payment-accounts').auth(owner.accessToken, { type: 'bearer' })
      .send({ accounts: [{ account_id: otherAccountId.rows[0].account_id, branch_name: 'Other shop' }] }).expect(400);
    const otherAccount = await database.query<{ branch_code: string; is_deleted: boolean }>(
      "SELECT branch_code, is_deleted FROM dailywell.branch_payment_accounts WHERE account_id=$1",
      [otherAccountId.rows[0].account_id],
    );
    expect(otherAccount.rows).toEqual([{ branch_code: 'BR-01', is_deleted: false }]);
    const savedAccounts = await request(app.getHttpServer()).put('/branches/BR-02/payment-accounts').auth(owner.accessToken, { type: 'bearer' })
      .send({ accounts: [{ branch_name: 'Branch Two Payment' }] }).expect(200);
    expect(Number(savedAccounts.body[0].account_id)).toBeGreaterThan(0);
    expect(savedAccounts.body[0]).not.toHaveProperty('account_rule_id');
    const ingredients = await request(app.getHttpServer()).get('/ingredients').auth(cashier.accessToken, { type: 'bearer' }).expect(200);
    expect(ingredients.body[0]).not.toHaveProperty('purchase_cost_thb');
    const menus = await request(app.getHttpServer()).get('/menu-items').auth(cashier.accessToken, { type: 'bearer' }).expect(200);
    expect(menus.body.every((menu: { shop_code: string }) => menu.shop_code === 'SHP-DAILYWELL')).toBe(true);
    expect(menus.body.every((menu: { menu_id: number; product_code: string }) =>
      Number(menu.menu_id) > 0 && /^[A-Z][A-Z0-9]*-[0-9]{2,}$/.test(menu.product_code))).toBe(true);
    expect(menus.body[0]).not.toHaveProperty('target_gp_percent');
    await request(app.getHttpServer()).get(`/menu-items/${menuIds.salad}/cost`).auth(cashier.accessToken, { type: 'bearer' }).expect(403);
    await request(app.getHttpServer()).get('/payments/transfer-alerts?branch_code=BR-03').auth(cashier.accessToken, { type: 'bearer' }).expect(403);
    await request(app.getHttpServer()).get('/orders/confirmed/export?branch_code=BR-03').auth(cashier.accessToken, { type: 'bearer' }).expect(403);
    await request(app.getHttpServer()).post('/order-reviews').auth(cashier.accessToken, { type: 'bearer' })
      .send({ branch_code: 'BR-03', items: [{ menu_id: menuIds.salad, qty: 1 }] }).expect(400);
    await request(app.getHttpServer()).post('/promo-packages/evaluate').auth(cashier.accessToken, { type: 'bearer' })
      .send({ branch_code: 'BR-03', cart: [{ menuId: menuIds.salad, quantity: 1, unitPrice: 65 }] }).expect(403);
    const shift = await database.query<{ shift_id: number }>("SELECT shift_id FROM dailywell.pos_shifts WHERE shop_code='SHP-DAILYWELL' AND branch_code='BR-03'");
    await request(app.getHttpServer()).post('/pos/shifts/close').auth(cashier.accessToken, { type: 'bearer' })
      .send({ shift_id: Number(shift.rows[0].shift_id) }).expect(400);
    await request(app.getHttpServer()).delete('/payments/transfer-alerts').auth(owner.accessToken, { type: 'bearer' }).expect(200);
    const remaining = await database.query<{ branch_code: string }>('SELECT branch_code FROM dailywell.transfer_alert_logs WHERE is_deleted=FALSE');
    expect(remaining.rows).toEqual([]);
  });

  it('limits user listings to the shop and prevents lower roles changing super admin credentials', async () => {
    await database.exec("INSERT INTO dailywell.users (user_code, shop_code, branch_scope, full_name, role_code) VALUES ('TEST-OTHER-BRANCH', 'SHP-DAILYWELL', 'BR-01', 'Other Branch', 'CASHIER'), ('TEST-OTHER-SHOP', 'SHP-BHOUSE', 'BR-01', 'Other Shop', 'CASHIER'), ('TEST-ALL-STAFF', 'SHP-DAILYWELL', 'ALL', 'All Branch Staff', 'CASHIER')");
    const users = await request(app.getHttpServer()).get('/auth/users').auth(owner.accessToken, { type: 'bearer' }).expect(200);
    expect(users.body.some((user: { user_code: string }) => user.user_code === 'USR-OWNER-01')).toBe(true);
    expect(users.body.some((user: { user_code: string }) => user.user_code === 'TEST-OTHER-SHOP')).toBe(false);
    expect(users.body.every((user: Record<string, unknown>) => !('password_hash' in user) && !('pin_hash' in user))).toBe(true);
    await request(app.getHttpServer()).get('/auth/users').auth(cashier.accessToken, { type: 'bearer' }).expect(403);
    await request(app.getHttpServer()).post('/auth/users/USR-SUPER-01/credentials').auth(owner.accessToken, { type: 'bearer' }).send({ password: 'new-password' }).expect(403);
    const manager = jwt.sign({ sub: 'USR-MGR-01', shopCode: 'SHP-DAILYWELL', branchCode: 'BR-02', role: 'MANAGER' });
    const managerUsers = await request(app.getHttpServer()).get('/auth/users').auth(manager, { type: 'bearer' }).expect(200);
    expect(managerUsers.body.some((user: { user_code: string }) => user.user_code === 'TEST-OTHER-BRANCH')).toBe(false);
    expect(managerUsers.body.some((user: { user_code: string }) => user.user_code === 'USR-OWNER-01' || user.user_code === 'TEST-ALL-STAFF')).toBe(false);
    await request(app.getHttpServer()).post('/auth/users/TEST-ALL-STAFF/credentials').auth(manager, { type: 'bearer' }).send({ pin: '123456' }).expect(403);
    await request(app.getHttpServer()).post('/auth/users/USR-CASH-01/credentials').auth(owner.accessToken, { type: 'bearer' }).send({ pin: '1234' }).expect(400);
    const newStaff = { full_name: 'New Staff', email: 'new-staff@example.test', role_code: 'CASHIER', branch_scope: 'BR-02', password: 'valid-pass' };
    await request(app.getHttpServer()).post('/auth/users').auth(manager, { type: 'bearer' }).send({ ...newStaff, role_code: 'OWNER' }).expect(403);
    await request(app.getHttpServer()).post('/auth/users').auth(manager, { type: 'bearer' }).send({ ...newStaff, branch_scope: 'BR-01' }).expect(403);
    await request(app.getHttpServer()).post('/auth/users').auth(owner.accessToken, { type: 'bearer' }).send({ ...newStaff, role_code: 'SUPER_ADMIN' }).expect(403);
    const created = await request(app.getHttpServer()).post('/auth/users').auth(manager, { type: 'bearer' }).send(newStaff).expect(201);
    expect(created.body.user_code).toMatch(/^EMP-\d{4,}$/);
    await request(app.getHttpServer()).post('/auth/users').auth(manager, { type: 'bearer' }).send(newStaff).expect(400);
    const newLogin = await request(app.getHttpServer()).post('/auth/login').send({ email: newStaff.email, password: newStaff.password }).expect(201);
    const edit = { ...newStaff, is_active: true };
    await request(app.getHttpServer()).patch(`/auth/users/${created.body.user_code}`).auth(manager, { type: 'bearer' }).send({ ...edit, role_code: 'OWNER' }).expect(403);
    await request(app.getHttpServer()).patch(`/auth/users/${created.body.user_code}`).auth(manager, { type: 'bearer' }).send({ ...edit, is_active: false }).expect(403);
    await request(app.getHttpServer()).patch(`/auth/users/${created.body.user_code}`).auth(manager, { type: 'bearer' }).send({ ...edit, full_name: 'Updated Staff' }).expect(200);
    await request(app.getHttpServer()).patch(`/auth/users/${created.body.user_code}`).auth(owner.accessToken, { type: 'bearer' }).send({ ...edit, is_active: false }).expect(200);
    await request(app.getHttpServer()).get('/themes/active').auth(newLogin.body.accessToken, { type: 'bearer' }).expect(401);
    await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: newLogin.body.refreshToken }).expect(401);
    await request(app.getHttpServer()).patch('/auth/users/USR-OWNER-01').auth(owner.accessToken, { type: 'bearer' }).send({ full_name: 'Owner', email: 'owner@dailywell.app', role_code: 'OWNER', branch_scope: 'ALL', is_active: false }).expect(403);
  });

  it('rejects cross-tenant branches, refresh tokens as access tokens, and revoked sessions', async () => {
    await request(app.getHttpServer()).post('/auth/switch-branch').auth(cashier.accessToken, { type: 'bearer' })
      .send({ branchCode: 'BR-01' }).expect(403);
    await request(app.getHttpServer()).post('/auth/switch-branch').auth(cashier.accessToken, { type: 'bearer' })
      .send({ branchCode: 'ALL' }).expect(403);
    await request(app.getHttpServer()).post('/auth/switch-branch').auth(owner.accessToken, { type: 'bearer' })
      .send({ branchCode: 'ALL' }).expect(201);
    await request(app.getHttpServer()).post('/pos/orders').auth(owner.accessToken, { type: 'bearer' })
      .send({ branch_code: 'BR-01', items: [{ menu_id: menuIds.salad, qty: 1 }] }).expect(400);
    await request(app.getHttpServer()).get('/themes/active').auth(cashier.refreshToken, { type: 'bearer' }).expect(401);
    const renewed = await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: cashier.refreshToken }).expect(201);
    expect(renewed.body.user.branchCode).toBe('BR-02');
    const expiredRefresh = jwt.sign({ sub: 'USR-CASH-01', shopCode: 'SHP-DAILYWELL', branchCode: 'BR-02', role: 'CASHIER', type: 'refresh' }, { expiresIn: -1 });
    await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: expiredRefresh }).expect(401);
    const expired = jwt.sign({ sub: 'USR-CASH-01', shopCode: 'SHP-DAILYWELL', branchCode: 'BR-02', role: 'CASHIER' }, { expiresIn: -1 });
    await request(app.getHttpServer()).get('/themes/active').auth(expired, { type: 'bearer' }).expect(401);
    await database.exec("UPDATE dailywell.users SET force_logout_at=NOW() + interval '2 seconds' WHERE user_code='USR-CASH-01'");
    await request(app.getHttpServer()).get('/themes/active').auth(cashier.accessToken, { type: 'bearer' }).expect(401);
    await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: cashier.refreshToken }).expect(401);
  });

  it('charges both purchased items and deducts stock for the additional free item', async () => {
    await database.exec(`
      INSERT INTO dailywell.users (user_code, shop_code, branch_scope, full_name, email, role_code, is_active)
      VALUES ('BH-OWNER', 'SHP-BHOUSE', 'BR-01', 'Owner', 'bh@example.test', 'OWNER', TRUE);
      INSERT INTO dailywell.ingredients_catalog (shop_code, item_name, yield_percent)
      VALUES ('SHP-BHOUSE', 'Ingredient', 100);
    `);
    const otherIngredient = await database.query<{ ingredient_id: string }>(
      "SELECT ingredient_id FROM dailywell.ingredients_catalog WHERE shop_code='SHP-BHOUSE' AND item_name='Ingredient'",
    );
    await database.query(
      'INSERT INTO dailywell.recipe_bom (shop_code, menu_id, ingredient_id, qty_per_unit) VALUES ($1,$2,$3,10)',
      ['SHP-BHOUSE', menuIds.iceCream, otherIngredient.rows[0].ingredient_id],
    );
    await database.query(
      'INSERT INTO dailywell.branch_inventory (shop_code, branch_code, ingredient_id, on_hand_recipe_qty) VALUES ($1,$2,$3,100)',
      ['SHP-BHOUSE', 'BR-01', otherIngredient.rows[0].ingredient_id],
    );
    await database.query('UPDATE dailywell.menu_items SET stock_deduction_enabled=TRUE WHERE menu_id=$1', [menuIds.iceCream]);
    const token = jwt.sign({ sub: 'BH-OWNER', shopCode: 'SHP-BHOUSE', branchCode: 'BR-01', role: 'OWNER' });
    const order = await request(app.getHttpServer()).post('/pos/orders').auth(token, { type: 'bearer' })
      .send({ branch_code: 'BR-01', items: [{ menu_id: menuIds.iceCream, qty: 2 }] }).expect(201);
    expect(order.body).toMatchObject({ subtotal: 100, pkg_promo_thb: 0, net_total_thb: 100 });
    expect(order.body.promotions[0].freeLines[0].quantity).toBe(1);
    const lines = await database.query<{ qty: number; unit_price_thb: string }>(
      'SELECT qty, unit_price_thb FROM dailywell.pos_order_items WHERE order_id=$1 ORDER BY order_item_id', [order.body.order_id],
    );
    expect(lines.rows.map((line) => [line.qty, Number(line.unit_price_thb)])).toEqual([[2, 50], [1, 0]]);
    const stock = await database.query<{ on_hand_recipe_qty: string }>(
      'SELECT on_hand_recipe_qty FROM dailywell.branch_inventory WHERE branch_code=$1 AND ingredient_id=$2',
      ['BR-01', otherIngredient.rows[0].ingredient_id],
    );
    expect(Number(stock.rows[0].on_hand_recipe_qty)).toBe(70);
  });

  it('keeps a transfer order pending after its review is confirmed', async () => {
    const review = await request(app.getHttpServer()).post('/order-reviews').auth(owner.accessToken, { type: 'bearer' })
      .send({ branch_code: 'BR-02', payment_method: 'PROMPTPAY_TRANSFER', items: [{ menu_id: menuIds.dressing, qty: 1 }] }).expect(201);
    const order = await request(app.getHttpServer()).post(`/order-reviews/${review.body.review_id}/confirm`)
      .auth(owner.accessToken, { type: 'bearer' }).expect(201);
    const saved = await database.query<{ payment_method: string; transfer_status: string }>(
      'SELECT payment_method, transfer_status FROM dailywell.pos_orders WHERE order_id=$1', [order.body.order_id],
    );
    expect(saved.rows[0]).toMatchObject({ payment_method: 'PROMPTPAY_TRANSFER', transfer_status: 'PENDING_TRANSFER' });
  });

  it('prevents frontline cost export and rolls back cross-tenant Excel imports', async () => {
    await database.exec("UPDATE dailywell.users SET force_logout_at=NULL WHERE user_code='USR-CASH-01'");
    await request(app.getHttpServer()).get('/excel/export').auth(cashier.accessToken, { type: 'bearer' }).expect(403);
    await request(app.getHttpServer()).get('/excel/jobs').auth(cashier.accessToken, { type: 'bearer' }).expect(403);
    await request(app.getHttpServer()).get('/excel/export').auth(owner.accessToken, { type: 'bearer' }).expect(200);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet([
      { menu_id: menuIds.salad, menu_name: 'Changed', category: 'FOOD' },
      { menu_id: menuIds.iceCream, menu_name: 'Cross tenant', category: 'FOOD' },
    ]), 'Menus');
    const file = XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' }) as Buffer;
    const directory = await mkdtemp(join(tmpdir(), 'dailywell-excel-test-'));
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue(directory);
    try {
      await request(app.getHttpServer()).post('/excel/import').auth(owner.accessToken, { type: 'bearer' })
        .attach('file', file, 'catalog.xlsx').expect(400);
    } finally {
      cwd.mockRestore();
      await rm(directory, { recursive: true, force: true });
    }
    const menus = await database.query<{ menu_id: string; shop_code: string; menu_name: string }>(
      'SELECT menu_id, shop_code, menu_name FROM dailywell.menu_items WHERE menu_id = ANY($1::bigint[]) ORDER BY menu_id',
      [[menuIds.salad, menuIds.iceCream]],
    );
    expect(menus.rows.map((row) => ({ ...row, menu_id: String(row.menu_id) }))).toEqual([
      { menu_id: menuIds.salad, shop_code: 'SHP-DAILYWELL', menu_name: 'สลัดบาร์ชุดเริ่มต้น' },
      { menu_id: menuIds.iceCream, shop_code: 'SHP-BHOUSE', menu_name: 'ไอศกรีมโฮมเมดรสเสาวรส' },
    ]);
  }, 15000);

  it('scopes delivery orders by branch and hides financial fields from frontline staff', async () => {
    await database.exec(`
      INSERT INTO dailywell.delivery_orders
        (external_order_code, shop_code, branch_code, platform_code, gross_sales_thb, gp_fee_thb, vat_on_fee_thb, net_payout_thb)
      VALUES ('DEL-02', 'SHP-DAILYWELL', 'BR-02', 'LINEMAN', 100, 30, 2.1, 67.9),
             ('DEL-03', 'SHP-DAILYWELL', 'BR-03', 'LINEMAN', 200, 60, 4.2, 135.8);
    `);
    const orders = await request(app.getHttpServer()).get('/delivery/orders').auth(cashier.accessToken, { type: 'bearer' }).expect(200);
    expect(orders.body.map((order: { branch_code: string }) => order.branch_code)).toEqual(['BR-02']);
    expect(orders.body[0]).not.toHaveProperty('gp_fee_thb');
    expect(orders.body[0]).not.toHaveProperty('net_payout_thb');
    await request(app.getHttpServer()).get('/delivery/orders?branch_code=BR-03').auth(cashier.accessToken, { type: 'bearer' }).expect(403);
    await request(app.getHttpServer()).get('/delivery/platform-fees').auth(cashier.accessToken, { type: 'bearer' }).expect(403);
    await request(app.getHttpServer()).post('/delivery/orders').auth(cashier.accessToken, { type: 'bearer' })
      .send({ branch_code: 'BR-03', platform_code: 'LINEMAN', gross_sales_thb: 100 }).expect(403);
    const created = await request(app.getHttpServer()).post('/delivery/orders').auth(cashier.accessToken, { type: 'bearer' })
      .send({ branch_code: 'BR-02', platform_code: 'LINEMAN', gross_sales_thb: 100 }).expect(201);
    expect(created.body).not.toHaveProperty('gp_fee_thb');
    const other = await database.query<{ delivery_order_id: number }>("SELECT delivery_order_id FROM dailywell.delivery_orders WHERE external_order_code='DEL-03'");
    await request(app.getHttpServer()).patch(`/delivery/orders/${other.rows[0].delivery_order_id}/settlement`)
      .auth(cashier.accessToken, { type: 'bearer' }).send({ settlement_status: 'SETTLED' }).expect(403);
    const manager = jwt.sign({ sub: 'USR-MGR-01', shopCode: 'SHP-DAILYWELL', branchCode: 'BR-02', role: 'MANAGER' });
    await request(app.getHttpServer()).patch(`/delivery/orders/${other.rows[0].delivery_order_id}/settlement`)
      .auth(manager, { type: 'bearer' }).send({ settlement_status: 'SETTLED' }).expect(400);
  });

  it('uses manual discounts instead of promotion, member, or points discounts', async () => {
    const member = await database.query<{ member_id: string }>(
      "INSERT INTO dailywell.members (shop_code, full_name, phone, tier_code, points_balance) VALUES ('SHP-DAILYWELL', 'Manual Discount Member', '0800000020', 'GOLD', 100) RETURNING member_id",
    );
    const review = await request(app.getHttpServer()).post('/order-reviews').auth(owner.accessToken, { type: 'bearer' })
      .send({
        branch_code: 'BR-02',
        member_id: member.rows[0].member_id,
        payment_method: 'CASH',
        cash_received_thb: 1000,
        manual_discount_thb: 10,
        items: [{ menu_id: menuIds.dressing, qty: 1 }],
      }).expect(201);
    expect(review.body).toMatchObject({
      manual_discount_thb: 10,
      member_discount_thb: 0,
      points_discount_thb: 0,
      pkg_promo_thb: 0,
      promotions: [],
    });
    expect(review.body.net_total_thb).toBe(review.body.subtotal - 10);
    const order = await request(app.getHttpServer()).post(`/order-reviews/${review.body.review_id}/confirm`)
      .auth(owner.accessToken, { type: 'bearer' }).expect(201);
    const savedOrder = await database.query<{ discount_thb: string; pkg_promo_thb: string; net_total_thb: string }>(
      'SELECT discount_thb, pkg_promo_thb, net_total_thb FROM dailywell.pos_orders WHERE order_id=$1',
      [order.body.order_id],
    );
    expect(Number(savedOrder.rows[0].discount_thb)).toBe(10);
    expect(Number(savedOrder.rows[0].pkg_promo_thb)).toBe(0);
    expect(Number(savedOrder.rows[0].net_total_thb)).toBe(review.body.subtotal - 10);

    await request(app.getHttpServer()).post('/order-reviews').auth(owner.accessToken, { type: 'bearer' })
      .send({
        branch_code: 'BR-02',
        member_id: member.rows[0].member_id,
        payment_method: 'CASH',
        manual_discount_thb: 10,
        redeem_points: true,
        items: [{ menu_id: menuIds.dressing, qty: 1 }],
      }).expect(400);
  });

  it('confirms a product with stock deduction disabled without checking or changing its BOM inventory', async () => {
    await database.query('UPDATE dailywell.menu_items SET stock_deduction_enabled=FALSE WHERE menu_id=$1', [menuIds.dressing]);
    await database.query(
      'INSERT INTO dailywell.recipe_bom (shop_code, menu_id, ingredient_id, qty_per_unit) VALUES ($1,$2,$3,2)',
      ['SHP-DAILYWELL', menuIds.dressing, ingredientId],
    );
    await database.query(
      'UPDATE dailywell.branch_inventory SET on_hand_recipe_qty=0 WHERE shop_code=$1 AND branch_code=$2 AND ingredient_id=$3',
      ['SHP-DAILYWELL', 'BR-02', ingredientId],
    );
    const review = await request(app.getHttpServer()).post('/order-reviews').auth(owner.accessToken, { type: 'bearer' })
      .send({ branch_code: 'BR-02', payment_method: 'PROMPTPAY_TRANSFER', items: [{ menu_id: menuIds.dressing, qty: 1 }] }).expect(201);
    const order = await request(app.getHttpServer()).post(`/order-reviews/${review.body.review_id}/confirm`)
      .auth(owner.accessToken, { type: 'bearer' }).expect(201);

    const stock = await database.query<{ on_hand_recipe_qty: string }>(
      'SELECT on_hand_recipe_qty FROM dailywell.branch_inventory WHERE branch_code=$1 AND ingredient_id=$2',
      ['BR-02', ingredientId],
    );
    expect(Number(stock.rows[0].on_hand_recipe_qty)).toBe(0);
    const movements = await database.query(
      'SELECT movement_id FROM dailywell.stock_movements WHERE reference_code=$1',
      [order.body.order_code],
    );
    expect(movements.rows).toHaveLength(0);
  });

  it('does not deduct BOM ingredients when their auto-deduct setting is off', async () => {
    const ingredient = await request(app.getHttpServer()).post('/ingredients').auth(owner.accessToken, { type: 'bearer' })
      .send({
        item_name: 'Manual stock ingredient',
        item_scope: 'INGREDIENT',
        purchase_unit: 'kg',
        purchase_cost_thb: 100,
        pack_to_recipe_qty: 1000,
        recipe_unit: 'g',
        yield_percent: 100,
        auto_deduct_on_sale: false,
      }).expect(201);
    const menu = await request(app.getHttpServer()).post('/menu-items').auth(owner.accessToken, { type: 'bearer' })
      .send({
        menu_name: 'Manual stock deduction test',
        category: 'Stock tests',
        stock_deduction_enabled: true,
        bom: [{ ingredient_id: ingredient.body.ingredient_id, qty_per_unit: 10, recipe_unit: 'g' }],
      }).expect(201);
    await database.query(
      `INSERT INTO dailywell.branch_inventory (shop_code, branch_code, ingredient_id, on_hand_recipe_qty)
       VALUES ('SHP-DAILYWELL','BR-02',$1,100)`,
      [ingredient.body.ingredient_id],
    );

    await request(app.getHttpServer()).post('/pos/orders').auth(owner.accessToken, { type: 'bearer' })
      .send({ branch_code: 'BR-02', items: [{ menu_id: menu.body.menu_id, qty: 1 }] }).expect(201);

    const stock = await database.query<{ on_hand_recipe_qty: string }>(
      'SELECT on_hand_recipe_qty FROM dailywell.branch_inventory WHERE branch_code=$1 AND ingredient_id=$2',
      ['BR-02', ingredient.body.ingredient_id],
    );
    expect(Number(stock.rows[0].on_hand_recipe_qty)).toBe(100);
  });

  it('displays editable category-based product codes while keeping numeric menu references', async () => {
    const category = await request(app.getHttpServer()).post('/catalog/categories').auth(owner.accessToken, { type: 'bearer' })
      .send({ category_name: 'Codes test', product_prefix: 'tst' }).expect(201);
    const categoryId = category.body.category_id;
    await request(app.getHttpServer()).post('/catalog/categories').auth(owner.accessToken, { type: 'bearer' })
      .send({ category_name: 'Duplicate', product_prefix: 'TST' }).expect(400);
    await request(app.getHttpServer()).patch(`/catalog/categories/${categoryId}`).auth(owner.accessToken, { type: 'bearer' })
      .send({ product_prefix: 'invalid-prefix' }).expect(400);
    await database.query(
      `INSERT INTO dailywell.menu_items (shop_code, menu_name, category, category_id)
       SELECT 'SHP-DAILYWELL', 'Code test', 'Codes test', $1 FROM generate_series(1,99)`, [categoryId],
    );
    const product = await request(app.getHttpServer()).post('/menu-items').auth(owner.accessToken, { type: 'bearer' })
      .send({ menu_name: 'Hundredth', category: 'Codes test', category_id: categoryId }).expect(201);
    const id = String(product.body.menu_id);
    let menus = await request(app.getHttpServer()).get('/menu-items').auth(owner.accessToken, { type: 'bearer' }).expect(200);
    expect(menus.body.find((menu: { menu_id: number }) => String(menu.menu_id) === id).product_code).toBe('TST-100');
    await request(app.getHttpServer()).patch(`/catalog/categories/${categoryId}`).auth(owner.accessToken, { type: 'bearer' })
      .send({ product_prefix: 'NEW' }).expect(200);
    menus = await request(app.getHttpServer()).get('/menu-items').auth(owner.accessToken, { type: 'bearer' }).expect(200);
    expect(menus.body.find((menu: { menu_id: number }) => String(menu.menu_id) === id).product_code).toBe('NEW-100');
    await request(app.getHttpServer()).get(`/menu-items/${id}/bom`).auth(owner.accessToken, { type: 'bearer' }).expect(200);
    const destination = await request(app.getHttpServer()).post('/catalog/categories').auth(owner.accessToken, { type: 'bearer' })
      .send({ category_name: 'Destination', product_prefix: 'DST' }).expect(201);
    await request(app.getHttpServer()).patch(`/menu-items/${id}`).auth(owner.accessToken, { type: 'bearer' })
      .send({ category_id: destination.body.category_id, category: 'Stale name' }).expect(200);
    menus = await request(app.getHttpServer()).get('/menu-items').auth(owner.accessToken, { type: 'bearer' }).expect(200);
    expect(menus.body.find((menu: { menu_id: number }) => String(menu.menu_id) === id))
      .toMatchObject({ product_code: 'DST-01', category: 'Destination' });
    await request(app.getHttpServer()).patch(`/catalog/categories/${destination.body.category_id}`)
      .auth(owner.accessToken, { type: 'bearer' }).send({ category_name: 'Renamed' }).expect(200);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet([
      { menu_id: id, menu_name: 'Hundredth', category: 'Renamed' },
    ]), 'Menus');
    const directory = await mkdtemp(join(tmpdir(), 'dailywell-excel-test-'));
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue(directory);
    try {
      await request(app.getHttpServer()).post('/excel/import').auth(owner.accessToken, { type: 'bearer' })
        .attach('file', XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' }) as Buffer, 'catalog.xlsx').expect(201);
    } finally {
      cwd.mockRestore();
      await rm(directory, { recursive: true, force: true });
    }
    menus = await request(app.getHttpServer()).get('/menu-items').auth(owner.accessToken, { type: 'bearer' }).expect(200);
    expect(menus.body.find((menu: { menu_id: number }) => String(menu.menu_id) === id).product_code).toBe('DST-01');
  }, 15000);
});