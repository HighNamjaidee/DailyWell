import 'reflect-metadata';
import { readFile } from 'node:fs/promises';
import { INestApplication, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { PGlite } from '@electric-sql/pglite';
import request from 'supertest';
import { DatabaseService } from '../database/database.service.js';
import { JwtStrategy } from '../auth/jwt.strategy.js';
import { RolesGuard } from '../common/rbac.guard.js';
import { PromosService } from '../promos/promos.service.js';
import { LineIdentityService } from './line-identity.service.js';
import { LiffController } from './liff.controller.js';
import { LiffMemberGuard } from './liff-member.guard.js';
import { LiffService } from './liff.service.js';
import { LiffLinkService } from './liff-link.service.js';

describe('isolated LINE member workflow', () => {
  let database: PGlite;
  let app: INestApplication;
  let memberId: string;
  let legacyMemberId: string;
  let migrationMemberId: string;
  let migrationPackageId: string;
  let menuIds: { salad: string; dressing: string; iceCream: string };
  const userA = `U${'a'.repeat(32)}`;
  const userB = `U${'b'.repeat(32)}`;
  const userC = `U${'c'.repeat(32)}`;
  const userD = `U${'d'.repeat(32)}`;
  const userE = `U${'e'.repeat(32)}`;
  const secret = 'isolated-link-test-secret';
  const jwt = new JwtService({ secret });

  beforeAll(async () => {
    database = new PGlite();
    const initial = await readFile(new URL('../../prisma/migrations/202612040001_initial_dailywell_schema/migration.sql', import.meta.url), 'utf8');
    await database.exec(initial.replace('CREATE EXTENSION IF NOT EXISTS pgcrypto;', ''));
    for (const migration of ['202612050001_theme_button_text_color', '202612092120_add_menu_categories_tags', '202612092220_remove_catalog_classification_codes', '202612092230_catalog_numeric_ids', '202612092240_running_numbers', '202612092250_loyalty_numeric_ids', '202612100001_promo_slots_and_customer_slides']) {
      if (migration === '202612092250_loyalty_numeric_ids') {
        const member = await database.query<{ member_id: string }>(
          "INSERT INTO dailywell.members (member_code, shop_code, full_name, phone) VALUES ('LEGACY-MEMBER', 'SHP-DAILYWELL', 'Migration Member', '0801234567') RETURNING member_id",
        );
        const pkg = await database.query<{ package_id: string }>(
          "INSERT INTO dailywell.packages_master (package_code, shop_code, package_name) VALUES ('LEGACY-PACKAGE', 'SHP-DAILYWELL', 'Migration Package') RETURNING package_id",
        );
        migrationMemberId = String(member.rows[0].member_id);
        migrationPackageId = String(pkg.rows[0].package_id);
        await database.query(
          "INSERT INTO dailywell.member_packages (shop_code, member_code, package_code, remaining_credits) VALUES ('SHP-DAILYWELL', 'LEGACY-MEMBER', 'LEGACY-PACKAGE', 2)",
        );
        await database.query(
          "INSERT INTO dailywell.point_ledger (shop_code, member_code, entry_type, points_delta) VALUES ('SHP-DAILYWELL', 'LEGACY-MEMBER', 'EARN', 10)",
        );
        await database.query(
          "INSERT INTO dailywell.customer_order_reviews (review_code, shop_code, branch_code, member_code) VALUES ('LEGACY-REVIEW', 'SHP-DAILYWELL', 'BR-02', 'LEGACY-MEMBER')",
        );
      }
      await database.exec(await readFile(new URL(`../../prisma/migrations/${migration}/migration.sql`, import.meta.url), 'utf8'));
      if (migration === '202612092250_loyalty_numeric_ids') {
        const preserved = await database.query<{ member_id: number; package_id: number; remaining_credits: number; points_delta: number; review_member_id: number }>(
          `SELECT mp.member_id, mp.package_id, mp.remaining_credits, p.points_delta, r.member_id AS review_member_id
           FROM dailywell.member_packages mp
           JOIN dailywell.point_ledger p ON p.member_id=mp.member_id
           JOIN dailywell.customer_order_reviews r ON r.member_id=mp.member_id
           WHERE mp.member_id=$1`,
          [migrationMemberId],
        );
        expect(preserved.rows).toEqual([{
          member_id: Number(migrationMemberId), package_id: Number(migrationPackageId),
          remaining_credits: 2, points_delta: 10, review_member_id: Number(migrationMemberId),
        }]);
      }
    }
    const menus = await database.query<{ menu_id: string; menu_name: string }>(
      'SELECT menu_id, menu_name FROM dailywell.menu_items',
    );
    menuIds = {
      salad: String(menus.rows.find((row) => row.menu_name === 'สลัดบาร์ชุดเริ่มต้น')?.menu_id),
      dressing: String(menus.rows.find((row) => row.menu_name === 'น้ำสลัดซีซาร์โฮมเมด')?.menu_id),
      iceCream: String(menus.rows.find((row) => row.menu_name === 'ไอศกรีมโฮมเมดรสเสาวรส')?.menu_id),
    };
    const adapter = {
      query: (sql: string, values?: unknown[]) => database.query(sql, values),
      transaction: (work: (client: unknown) => Promise<unknown>) => database.transaction((client) => work(client)),
    };
    const identity = {
      verify: async (token: string) => {
        if (token === 'token-a') return { userId: userA, displayName: 'Customer A' };
        if (token === 'token-b') return { userId: userB, displayName: 'Customer B' };
        if (token === 'token-c') return { userId: userC, displayName: 'Customer C' };
        if (token === 'token-d') return { userId: userD, displayName: 'Customer D' };
        if (token === 'token-e') return { userId: userE, displayName: 'Customer E' };
        throw new UnauthorizedException('Invalid LINE ID token');
      },
    };
    const module = await Test.createTestingModule({
      controllers: [LiffController],
      providers: [LiffService, LiffMemberGuard, LiffLinkService, PromosService, JwtStrategy, RolesGuard,
        { provide: DatabaseService, useValue: adapter },
        { provide: JwtService, useValue: jwt },
        { provide: ConfigService, useValue: { getOrThrow: () => secret } },
        { provide: LineIdentityService, useValue: identity }],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  }, 30000);

  afterAll(async () => {
    await app?.close();
    await database?.close();
  });

  it('registers a verified LINE identity without linking an existing phone account', async () => {
    await request(app.getHttpServer()).post('/liff/auth?shop_code=SHP-DAILYWELL')
      .send({ line_user_id: userA, phone: '0821234567' }).expect(401);
    await request(app.getHttpServer()).get('/liff/me?shop_code=SHP-DAILYWELL&member_id=999999').expect(401);
    await request(app.getHttpServer()).post('/liff/register')
      .send({ phone: '0821234567', id_token: 'invalid', shop_code: 'SHP-DAILYWELL' }).expect(401);
    const registered = await request(app.getHttpServer()).post('/liff/register')
      .send({ phone: '082-123-4567', id_token: 'token-a', shop_code: 'SHP-DAILYWELL' }).expect(201);
    memberId = String(registered.body.member_id);
    expect(registered.body.line_user_id).toBe(userA);
    const repeated = await request(app.getHttpServer()).post('/liff/register')
      .send({ phone: '0821234567', id_token: 'token-a', shop_code: 'SHP-DAILYWELL' }).expect(201);
    expect(String(repeated.body.member_id)).toBe(memberId);
    await request(app.getHttpServer()).post('/liff/register')
      .send({ phone: '0821234567', id_token: 'token-b', line_user_id: userA, shop_code: 'SHP-DAILYWELL' }).expect(409);
    const legacy = await database.query<{ member_id: string }>(
      "INSERT INTO dailywell.members (shop_code, full_name, phone, points_balance) VALUES ('SHP-DAILYWELL', 'Legacy', '081-234-5678', 100) RETURNING member_id",
    );
    legacyMemberId = String(legacy.rows[0].member_id);
    await request(app.getHttpServer()).post('/liff/register')
      .send({ phone: '0812345678', id_token: 'token-b', shop_code: 'SHP-DAILYWELL' }).expect(409);
    const legacyMember = await database.query<{ line_user_id: string | null; points_balance: number }>("SELECT line_user_id, points_balance FROM dailywell.members WHERE member_id=$1", [legacyMemberId]);
    expect(legacyMember.rows[0]).toEqual({ line_user_id: null, points_balance: 100 });
    const member = await database.query<{ line_user_id: string }>('SELECT line_user_id FROM dailywell.members WHERE member_id=$1', [memberId]);
    expect(member.rows[0].line_user_id).toBe(userA);
  });

  it('creates at most one member when different LINE accounts register the same phone concurrently', async () => {
    const results = await Promise.all([
      request(app.getHttpServer()).post('/liff/register').send({ phone: '0831234567', id_token: 'token-c', shop_code: 'SHP-DAILYWELL' }),
      request(app.getHttpServer()).post('/liff/register').send({ phone: '0831234567', id_token: 'token-d', shop_code: 'SHP-DAILYWELL' }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    const members = await database.query('SELECT member_id FROM dailywell.members WHERE shop_code=$1 AND phone=$2', ['SHP-DAILYWELL', '0831234567']);
    expect(members.rows).toHaveLength(1);
  });

  it('links an existing member only with a verified, scoped token and authorized staff approval', async () => {
    const owner = jwt.sign({ sub: 'USR-OWNER-01', shopCode: 'SHP-DAILYWELL', branchCode: 'ALL', role: 'OWNER' });
    const cashier = jwt.sign({ sub: 'USR-CASH-01', shopCode: 'SHP-DAILYWELL', branchCode: 'BR-02', role: 'CASHIER' });
    const link = await request(app.getHttpServer()).post('/liff/link/request')
      .send({ shop_code: 'SHP-DAILYWELL', id_token: 'token-e' }).expect(201);
    expect(link.body.expires_in).toBe(300);
    const approval = { member_id: legacyMemberId, link_token: link.body.link_token, identity_confirmed: true };
    await request(app.getHttpServer()).post('/liff/link/approve').send(approval).expect(401);
    await request(app.getHttpServer()).post('/liff/link/approve').auth(cashier, { type: 'bearer' }).send(approval).expect(403);
    await request(app.getHttpServer()).post('/liff/link/approve').auth(owner, { type: 'bearer' })
      .send({ ...approval, identity_confirmed: false }).expect(400);
    const wrongShop = await request(app.getHttpServer()).post('/liff/link/request')
      .send({ shop_code: 'SHP-BHOUSE', id_token: 'token-e' }).expect(201);
    await request(app.getHttpServer()).post('/liff/link/approve').auth(owner, { type: 'bearer' })
      .send({ ...approval, link_token: wrongShop.body.link_token }).expect(401);
    const expired = jwt.sign({ sub: userE, shopCode: 'SHP-DAILYWELL', type: 'liff-link' },
      { expiresIn: -1, issuer: 'dailywell', audience: 'member-link' });
    await request(app.getHttpServer()).post('/liff/link/approve').auth(owner, { type: 'bearer' })
      .send({ ...approval, link_token: expired }).expect(401);
    await request(app.getHttpServer()).get('/liff/me?shop_code=SHP-DAILYWELL')
      .auth(link.body.link_token, { type: 'bearer' }).expect(401);
    await request(app.getHttpServer()).post('/liff/link/approve')
      .auth(link.body.link_token, { type: 'bearer' }).send(approval).expect(401);
    await request(app.getHttpServer()).post('/liff/link/approve').auth(owner, { type: 'bearer' }).send(approval).expect(201);
    const linked = await request(app.getHttpServer()).get('/liff/me?shop_code=SHP-DAILYWELL')
      .auth('token-e', { type: 'bearer' }).expect(200);
    expect(linked.body.member).toMatchObject({ member_id: Number(legacyMemberId), points_balance: 100 });
    await request(app.getHttpServer()).post('/liff/link/approve').auth(owner, { type: 'bearer' }).send(approval).expect(409);
    const audit = await database.query<{ action_type: string }>("SELECT action_type FROM dailywell.audit_logs WHERE target_id=$1 AND action_type='LINK_LINE_MEMBER'", [legacyMemberId]);
    expect(audit.rows).toHaveLength(1);
  });

  it('returns only the authenticated member and rejects another member or shop', async () => {
    const me = await request(app.getHttpServer()).get('/liff/me?shop_code=SHP-DAILYWELL')
      .auth('token-a', { type: 'bearer' }).expect(200);
    expect(String(me.body.member.member_id)).toBe(memberId);
    await request(app.getHttpServer()).get('/liff/me?shop_code=SHP-DAILYWELL&member_id=999999')
      .auth('token-a', { type: 'bearer' }).expect(403);
    await request(app.getHttpServer()).get('/liff/me?shop_code=SHP-DAILYWELL')
      .auth('token-b', { type: 'bearer' }).expect(403);
    await request(app.getHttpServer()).get('/liff/me?shop_code=SHP-BHOUSE')
      .auth('token-a', { type: 'bearer' }).expect(403);
  });

  it('only redeems the authenticated member credit at a branch in the same shop', async () => {
    await database.exec(`
      INSERT INTO dailywell.packages_master (shop_code, package_name, total_credits, cross_branch_valid)
      VALUES ('SHP-DAILYWELL', 'Test', 1, TRUE), ('SHP-DAILYWELL', 'Local', 1, FALSE);
    `);
    const packages = await database.query<{ package_id: string; package_name: string }>(
      "SELECT package_id, package_name FROM dailywell.packages_master WHERE shop_code='SHP-DAILYWELL' AND package_name IN ('Test','Local')",
    );
    const testPackageId = String(packages.rows.find((item) => item.package_name === 'Test')?.package_id);
    const localPackageId = String(packages.rows.find((item) => item.package_name === 'Local')?.package_id);
    await database.query(`INSERT INTO dailywell.member_packages (shop_code, member_id, package_id, remaining_credits)
      VALUES ('SHP-DAILYWELL', $1, $2, 1), ('SHP-DAILYWELL', $1, $3, 1)`, [memberId, testPackageId, localPackageId]);
    const wallet = await request(app.getHttpServer()).get('/liff/me?shop_code=SHP-DAILYWELL').auth('token-a', { type: 'bearer' }).expect(200);
    expect(wallet.body.packages.find((item: { package_id: string }) => String(item.package_id) === testPackageId).can_redeem).toBe(true);
    expect(wallet.body.packages.find((item: { package_id: string }) => String(item.package_id) === localPackageId).can_redeem).toBe(false);
    const path = '/liff/coupons/redeem?shop_code=SHP-DAILYWELL&branch_code=BR-02';
    await request(app.getHttpServer()).post(path).send({ package_id: testPackageId }).expect(401);
    await request(app.getHttpServer()).post(path).auth('token-b', { type: 'bearer' }).send({ package_id: testPackageId }).expect(403);
    await request(app.getHttpServer()).post(path).auth('token-a', { type: 'bearer' }).send({ member_id: '999999', package_id: testPackageId }).expect(403);
    await request(app.getHttpServer()).post('/liff/coupons/redeem?shop_code=SHP-DAILYWELL&branch_code=BR-01')
      .auth('token-a', { type: 'bearer' }).send({ package_id: testPackageId }).expect(400);
    await request(app.getHttpServer()).post(path).auth('token-a', { type: 'bearer' }).send({ package_id: localPackageId }).expect(400);
    const results = await Promise.all([
      request(app.getHttpServer()).post(path).auth('token-a', { type: 'bearer' }).send({ package_id: testPackageId }),
      request(app.getHttpServer()).post(path).auth('token-a', { type: 'bearer' }).send({ package_id: testPackageId }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 400]);
    const credits = await database.query<{ remaining_credits: number }>("SELECT remaining_credits FROM dailywell.member_packages WHERE package_id=$1", [testPackageId]);
    expect(credits.rows[0].remaining_credits).toBe(0);
    expect((await database.query('SELECT * FROM dailywell.package_usage_logs')).rows).toHaveLength(1);
  }, 15000);

  it('keeps storefront responses free of cost data', async () => {
    const result = await request(app.getHttpServer()).get('/liff/storefront?shop_code=SHP-DAILYWELL&branch_code=BR-02').expect(200);
    expect(result.body.menus.length).toBeGreaterThan(0);
    expect(result.body.menus[0]).not.toHaveProperty('target_gp_percent');
    expect(result.body.menus[0]).not.toHaveProperty('purchase_cost_thb');
  });

  it('previews prices and promotions from the shop catalog without creating an order', async () => {
    const result = await request(app.getHttpServer()).post('/liff/cart/preview').send({
      shop_code: 'SHP-DAILYWELL', branch_code: 'BR-02',
      items: [{ menu_id: menuIds.salad, qty: 1, unit_price_thb: 1 }, { menu_id: menuIds.dressing, qty: 1 }],
    }).expect(201);
    expect(result.body).toMatchObject({ subtotal: 124, discount: 15, net_total: 109 });
    expect(result.body.items[0].unit_price_thb).toBe(65);
    expect(result.body.items[0]).not.toHaveProperty('purchase_cost_thb');
    expect((await database.query('SELECT * FROM dailywell.pos_orders')).rows).toHaveLength(0);
    await request(app.getHttpServer()).post('/liff/cart/preview').send({
      shop_code: 'SHP-DAILYWELL', branch_code: 'BR-01', items: [{ menu_id: menuIds.salad, qty: 1 }],
    }).expect(400);
    await request(app.getHttpServer()).post('/liff/cart/preview').send({
      shop_code: 'SHP-DAILYWELL', branch_code: 'BR-02', items: [{ menu_id: menuIds.iceCream, qty: 1 }],
    }).expect(400);
  });

  it('selects the branch theme and falls back to the shop theme', async () => {
    await database.exec(`
      INSERT INTO dailywell.theme_presets
        (preset_code, shop_code, branch_code, preset_name, theme_mode, primary_hex, button_text_hex, is_active)
      VALUES ('THM-TEST-BR02', 'SHP-DAILYWELL', 'BR-02', 'Branch', 'dark', '#123456', '#FFFFFF', TRUE),
             ('THM-TEST-BR03', 'SHP-DAILYWELL', 'BR-03', 'Other branch', 'light', '#654321', '#000000', TRUE);
    `);
    const branch = await request(app.getHttpServer()).get('/liff/storefront?shop_code=SHP-DAILYWELL&branch_code=BR-02').expect(200);
    expect(branch.body.theme).toMatchObject({ theme_mode: 'dark', primary_hex: '#123456', button_text_hex: '#FFFFFF' });
    const fallback = await request(app.getHttpServer()).get('/liff/storefront?shop_code=SHP-DAILYWELL&branch_code=BR-04').expect(200);
    expect(fallback.body.theme).toMatchObject({ theme_mode: 'light', primary_hex: '#50C878' });
  });

  it('redeems a valid package when an older package with the same code has expired', async () => {
    const packageRow = await database.query<{ package_id: string }>(
      "INSERT INTO dailywell.packages_master (shop_code, package_name, total_credits) VALUES ('SHP-DAILYWELL', 'Stacked', 1) RETURNING package_id",
    );
    const stackedPackageId = String(packageRow.rows[0].package_id);
    await database.query(`INSERT INTO dailywell.member_packages (shop_code, member_id, package_id, remaining_credits, expires_at)
      VALUES ('SHP-DAILYWELL', $1, $2, 1, NOW() - interval '1 day'),
             ('SHP-DAILYWELL', $1, $2, 1, NOW() + interval '1 day')`, [memberId, stackedPackageId]);
    await request(app.getHttpServer()).post('/liff/coupons/redeem?shop_code=SHP-DAILYWELL&branch_code=BR-02')
      .auth('token-a', { type: 'bearer' }).send({ package_id: stackedPackageId }).expect(201);
    const packages = await database.query<{ remaining_credits: number }>(
      'SELECT remaining_credits FROM dailywell.member_packages WHERE package_id=$1 ORDER BY expires_at',
      [stackedPackageId],
    );
    expect(packages.rows.map((item) => item.remaining_credits)).toEqual([1, 0]);
  });
});