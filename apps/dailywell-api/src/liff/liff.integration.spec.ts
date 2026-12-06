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
  let memberCode: string;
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
    await database.exec(await readFile(new URL('../../prisma/migrations/202612050001_theme_button_text_color/migration.sql', import.meta.url), 'utf8'));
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
    await request(app.getHttpServer()).get('/liff/me?shop_code=SHP-DAILYWELL&member_code=ANY').expect(401);
    await request(app.getHttpServer()).post('/liff/register')
      .send({ phone: '0821234567', id_token: 'invalid', shop_code: 'SHP-DAILYWELL' }).expect(401);
    const registered = await request(app.getHttpServer()).post('/liff/register')
      .send({ phone: '082-123-4567', id_token: 'token-a', shop_code: 'SHP-DAILYWELL' }).expect(201);
    memberCode = registered.body.member_code;
    expect(registered.body.line_user_id).toBe(userA);
    const repeated = await request(app.getHttpServer()).post('/liff/register')
      .send({ phone: '0821234567', id_token: 'token-a', shop_code: 'SHP-DAILYWELL' }).expect(201);
    expect(repeated.body.member_code).toBe(memberCode);
    await request(app.getHttpServer()).post('/liff/register')
      .send({ phone: '0821234567', id_token: 'token-b', line_user_id: userA, shop_code: 'SHP-DAILYWELL' }).expect(409);
    await database.exec("INSERT INTO dailywell.members (member_code, shop_code, full_name, phone, points_balance) VALUES ('LEGACY', 'SHP-DAILYWELL', 'Legacy', '081-234-5678', 100)");
    await request(app.getHttpServer()).post('/liff/register')
      .send({ phone: '0812345678', id_token: 'token-b', shop_code: 'SHP-DAILYWELL' }).expect(409);
    const legacy = await database.query<{ line_user_id: string | null; points_balance: number }>("SELECT line_user_id, points_balance FROM dailywell.members WHERE member_code='LEGACY'");
    expect(legacy.rows[0]).toEqual({ line_user_id: null, points_balance: 100 });
    const member = await database.query<{ line_user_id: string }>('SELECT line_user_id FROM dailywell.members WHERE member_code=$1', [memberCode]);
    expect(member.rows[0].line_user_id).toBe(userA);
  });

  it('creates at most one member when different LINE accounts register the same phone concurrently', async () => {
    const results = await Promise.all([
      request(app.getHttpServer()).post('/liff/register').send({ phone: '0831234567', id_token: 'token-c', shop_code: 'SHP-DAILYWELL' }),
      request(app.getHttpServer()).post('/liff/register').send({ phone: '0831234567', id_token: 'token-d', shop_code: 'SHP-DAILYWELL' }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    const members = await database.query('SELECT member_code FROM dailywell.members WHERE shop_code=$1 AND phone=$2', ['SHP-DAILYWELL', '0831234567']);
    expect(members.rows).toHaveLength(1);
  });

  it('links an existing member only with a verified, scoped token and authorized staff approval', async () => {
    const owner = jwt.sign({ sub: 'USR-OWNER-01', shopCode: 'SHP-DAILYWELL', branchCode: 'ALL', role: 'OWNER' });
    const cashier = jwt.sign({ sub: 'USR-CASH-01', shopCode: 'SHP-DAILYWELL', branchCode: 'BR-02', role: 'CASHIER' });
    const link = await request(app.getHttpServer()).post('/liff/link/request')
      .send({ shop_code: 'SHP-DAILYWELL', id_token: 'token-e' }).expect(201);
    expect(link.body.expires_in).toBe(300);
    const approval = { member_code: 'LEGACY', link_token: link.body.link_token, identity_confirmed: true };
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
    expect(linked.body.member).toMatchObject({ member_code: 'LEGACY', points_balance: 100 });
    await request(app.getHttpServer()).post('/liff/link/approve').auth(owner, { type: 'bearer' }).send(approval).expect(409);
    const audit = await database.query<{ action_type: string }>("SELECT action_type FROM dailywell.audit_logs WHERE target_id='LEGACY' AND action_type='LINK_LINE_MEMBER'");
    expect(audit.rows).toHaveLength(1);
  });

  it('returns only the authenticated member and rejects another member or shop', async () => {
    const me = await request(app.getHttpServer()).get('/liff/me?shop_code=SHP-DAILYWELL')
      .auth('token-a', { type: 'bearer' }).expect(200);
    expect(me.body.member.member_code).toBe(memberCode);
    await request(app.getHttpServer()).get('/liff/me?shop_code=SHP-DAILYWELL&member_code=OTHER')
      .auth('token-a', { type: 'bearer' }).expect(403);
    await request(app.getHttpServer()).get('/liff/me?shop_code=SHP-DAILYWELL')
      .auth('token-b', { type: 'bearer' }).expect(403);
    await request(app.getHttpServer()).get('/liff/me?shop_code=SHP-BHOUSE')
      .auth('token-a', { type: 'bearer' }).expect(403);
  });

  it('only redeems the authenticated member credit at a branch in the same shop', async () => {
    await database.exec(`
      INSERT INTO dailywell.packages_master (package_code, shop_code, package_name, total_credits, cross_branch_valid)
      VALUES ('TEST-PACKAGE', 'SHP-DAILYWELL', 'Test', 1, TRUE), ('TEST-LOCAL', 'SHP-DAILYWELL', 'Local', 1, FALSE);
    `);
    await database.query(`INSERT INTO dailywell.member_packages (shop_code, member_code, package_code, remaining_credits)
      VALUES ('SHP-DAILYWELL', $1, 'TEST-PACKAGE', 1), ('SHP-DAILYWELL', $1, 'TEST-LOCAL', 1)`, [memberCode]);
    const wallet = await request(app.getHttpServer()).get('/liff/me?shop_code=SHP-DAILYWELL').auth('token-a', { type: 'bearer' }).expect(200);
    expect(wallet.body.packages.find((item: { package_code: string }) => item.package_code === 'TEST-PACKAGE').can_redeem).toBe(true);
    expect(wallet.body.packages.find((item: { package_code: string }) => item.package_code === 'TEST-LOCAL').can_redeem).toBe(false);
    const path = '/liff/coupons/redeem?shop_code=SHP-DAILYWELL&branch_code=BR-02';
    await request(app.getHttpServer()).post(path).send({ package_code: 'TEST-PACKAGE' }).expect(401);
    await request(app.getHttpServer()).post(path).auth('token-b', { type: 'bearer' }).send({ package_code: 'TEST-PACKAGE' }).expect(403);
    await request(app.getHttpServer()).post(path).auth('token-a', { type: 'bearer' }).send({ member_code: 'OTHER', package_code: 'TEST-PACKAGE' }).expect(403);
    await request(app.getHttpServer()).post('/liff/coupons/redeem?shop_code=SHP-DAILYWELL&branch_code=BR-01')
      .auth('token-a', { type: 'bearer' }).send({ package_code: 'TEST-PACKAGE' }).expect(400);
    await request(app.getHttpServer()).post(path).auth('token-a', { type: 'bearer' }).send({ package_code: 'TEST-LOCAL' }).expect(400);
    const results = await Promise.all([
      request(app.getHttpServer()).post(path).auth('token-a', { type: 'bearer' }).send({ package_code: 'TEST-PACKAGE' }),
      request(app.getHttpServer()).post(path).auth('token-a', { type: 'bearer' }).send({ package_code: 'TEST-PACKAGE' }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 400]);
    const credits = await database.query<{ remaining_credits: number }>("SELECT remaining_credits FROM dailywell.member_packages WHERE package_code='TEST-PACKAGE'");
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
      items: [{ menu_code: 'MNU-001', qty: 1, unit_price_thb: 1 }, { menu_code: 'MNU-014', qty: 1 }],
    }).expect(201);
    expect(result.body).toMatchObject({ subtotal: 124, discount: 15, net_total: 109 });
    expect(result.body.items[0].unit_price_thb).toBe(65);
    expect(result.body.items[0]).not.toHaveProperty('purchase_cost_thb');
    expect((await database.query('SELECT * FROM dailywell.pos_orders')).rows).toHaveLength(0);
    await request(app.getHttpServer()).post('/liff/cart/preview').send({
      shop_code: 'SHP-DAILYWELL', branch_code: 'BR-01', items: [{ menu_code: 'MNU-001', qty: 1 }],
    }).expect(400);
    await request(app.getHttpServer()).post('/liff/cart/preview').send({
      shop_code: 'SHP-DAILYWELL', branch_code: 'BR-02', items: [{ menu_code: 'MNU-021', qty: 1 }],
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
    await database.exec("INSERT INTO dailywell.packages_master (package_code, shop_code, package_name, total_credits) VALUES ('TEST-STACKED', 'SHP-DAILYWELL', 'Stacked', 1)");
    await database.query(`INSERT INTO dailywell.member_packages (shop_code, member_code, package_code, remaining_credits, expires_at)
      VALUES ('SHP-DAILYWELL', $1, 'TEST-STACKED', 1, NOW() - interval '1 day'),
             ('SHP-DAILYWELL', $1, 'TEST-STACKED', 1, NOW() + interval '1 day')`, [memberCode]);
    await request(app.getHttpServer()).post('/liff/coupons/redeem?shop_code=SHP-DAILYWELL&branch_code=BR-02')
      .auth('token-a', { type: 'bearer' }).send({ package_code: 'TEST-STACKED' }).expect(201);
    const packages = await database.query<{ remaining_credits: number }>(
      "SELECT remaining_credits FROM dailywell.member_packages WHERE package_code='TEST-STACKED' ORDER BY expires_at",
    );
    expect(packages.rows.map((item) => item.remaining_credits)).toEqual([1, 0]);
  });
});