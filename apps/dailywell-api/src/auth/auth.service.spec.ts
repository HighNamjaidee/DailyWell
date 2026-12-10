import bcrypt from 'bcryptjs';
import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service.js';
import { DatabaseService } from '../database/database.service.js';
import { ConfigService } from '@nestjs/config';
import { vi } from 'vitest';

describe('AuthService', () => {
  function createService(userRows: unknown[] = []) {
    const database = {
      query: async () => ({ rows: userRows }),
      transaction: async (work: (client: { query: () => Promise<{ rows: unknown[] }> }) => Promise<unknown>) => work({ query: async () => ({ rows: userRows }) }),
    } as unknown as DatabaseService;
    const jwt = { sign: () => 'test-token' } as unknown as JwtService;
    const config = { get: () => 'test-google-client' } as unknown as ConfigService;
    return new AuthService(database, jwt, config);
  }

  it('allows a super admin to switch only to an eligible PLN-BHOUSE-ALL shop', async () => {
    const query = vi.fn(async (sql: string) => {
      if (sql.includes("role_code='SUPER_ADMIN'")) return { rows: [{ user_code: 'ADMIN', shop_code: 'SHP-ADMIN', branch_scope: 'ALL', full_name: 'Admin', email: 'admin@example.test', role_code: 'SUPER_ADMIN', password_hash: null, pin_hash: null, is_active: true }] };
      if (sql.includes("plan_code='PLN-BHOUSE-ALL'")) return { rows: [{ shop_code: 'SHP-BHOUSE', shop_name: 'BHouse' }] };
      return { rows: [] };
    });
    const jwt = { sign: vi.fn(() => 'token') } as unknown as JwtService;
    const service = new AuthService({ query } as unknown as DatabaseService, jwt, { get: () => '30d' } as unknown as ConfigService);
    await expect(service.switchShop('ADMIN', 'SUPER_ADMIN', 'SHP-BHOUSE')).resolves.toMatchObject({ user: { shopCode: 'SHP-BHOUSE', branchCode: 'ALL', role: 'SUPER_ADMIN' } });
    expect(jwt.sign).toHaveBeenCalledWith(expect.objectContaining({ shopCode: 'SHP-BHOUSE', branchCode: 'ALL', role: 'SUPER_ADMIN' }));
  });

  it('logs a system super admin into the first eligible shop', async () => {
    const hash = await bcrypt.hash('DailyWell2026!', 4);
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('FROM dailywell.users')) return { rows: [{ user_code: 'ADMIN', shop_code: null, branch_scope: 'ALL', full_name: 'System Admin', email: 'superadmin@dailywell.app', role_code: 'SUPER_ADMIN', password_hash: hash, pin_hash: null, is_active: true }] };
      if (sql.includes('FROM dailywell.tenants')) return { rows: [{ shop_code: 'SHP-BHOUSE' }] };
      return { rows: [] };
    });
    const jwt = { sign: vi.fn(() => 'token') } as unknown as JwtService;
    const service = new AuthService({ query } as unknown as DatabaseService, jwt, { get: () => '30d' } as unknown as ConfigService);
    await expect(service.login('superadmin@dailywell.app', 'DailyWell2026!')).resolves.toMatchObject({ user: { shopCode: 'SHP-BHOUSE', branchCode: 'ALL', role: 'SUPER_ADMIN' } });
  });

  it('rejects login for a missing credential', async () => {
    const service = createService([]);
    await expect(service.login('owner@dailywell.app', 'wrong')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('accepts a valid bcrypt password and issues a session', async () => {
    const passwordHash = await bcrypt.hash('valid-password', 4);
    const service = createService([
      {
        user_code: 'USR-OWNER-01',
        shop_code: 'SHP-DAILYWELL',
        branch_scope: 'ALL',
        full_name: 'DailyWell Owner',
        email: 'owner@dailywell.app',
        role_code: 'OWNER',
        password_hash: passwordHash,
        pin_hash: null,
        is_active: true,
      },
    ]);

    await expect(service.login('owner@dailywell.app', 'valid-password')).resolves.toMatchObject({
      accessToken: 'test-token',
      user: { role: 'OWNER', shopCode: 'SHP-DAILYWELL' },
    });
  });

  it('rejects an invalid PIN format', async () => {
    const service = createService([]);
    await expect(service.unlockPin('USR-OWNER-01', 'abc')).rejects.toMatchObject({
      status: 400,
    });
    await expect(service.unlockPin('USR-OWNER-01', '1234')).rejects.toMatchObject({
      status: 400,
    });
  });

  it('sets the default initial PIN on newly created user accounts', async () => {
    const branchQuery = vi.fn().mockResolvedValue({ rows: [{ branch_code: 'BR-01' }] });
    const insertQuery = vi.fn(async (sql: string) => sql.includes('running_number_sequences')
      ? { rows: [{ last_number: '1' }] }
      : { rows: [] });
    const database = {
      query: branchQuery,
      transaction: async (work: (client: { query: typeof insertQuery }) => Promise<unknown>) => work({ query: insertQuery }),
    } as unknown as DatabaseService;
    const service = new AuthService(database, {} as JwtService, {} as ConfigService);
    await service.createUser(
      { userCode: 'OWNER', role: 'OWNER', shopCode: 'SHOP', branchCode: 'ALL' },
      {
        full_name: 'Cashier',
        email: 'cashier@example.test',
        role_code: 'CASHIER',
        branch_scope: 'BR-01',
        password: 'valid-password',
      },
    );
    const insert = insertQuery.mock.calls.find(([sql]) => sql.includes('INSERT INTO dailywell.users'));
    const values = insert?.[1] as unknown[];
    expect(values[0]).toBe('EMP-0001');
    expect(await bcrypt.compare('000000', String(values[7]))).toBe(true);
  });

  it('lists only active POS operators assigned to the authenticated branch', async () => {
    const query = vi.fn(async (_sql: string, _values?: unknown[]) => ({ rows: [{ user_code: 'CASH-1', role_code: 'CASHIER' }] }));
    const service = new AuthService({ query } as unknown as DatabaseService, {} as JwtService, {} as ConfigService);
    await expect(service.posOperators({
      userCode: 'CASH-1', shopCode: 'SHOP', branchCode: 'BR-01', role: 'CASHIER',
    })).resolves.toEqual([{ user_code: 'CASH-1', role_code: 'CASHIER' }]);
    expect(query.mock.calls[0][1]).toEqual(['SHOP', 'BR-01', 'CASHIER', 'CASH-1', false]);
    await expect(service.posOperators({
      userCode: 'OWNER', shopCode: 'SHOP', branchCode: 'ALL', role: 'OWNER',
    })).rejects.toMatchObject({ status: 403     });
  });

  it('lets a Super Admin use POS in a selected shop and keeps simulated role on self-unlock', async () => {
    const pinHash = await bcrypt.hash('246810', 4);
    const query = vi.fn(async (sql: string, _values?: unknown[]) => {
      if (sql.includes('UNION ALL')) return { rows: [{
        user_code: 'ADMIN', full_name: 'System Admin', role_code: 'CASHIER',
      }] };
      if (sql.includes('FROM dailywell.users')) return { rows: [{
        user_code: 'ADMIN', shop_code: null, branch_scope: 'ALL', full_name: 'System Admin',
        email: 'admin@example.test', role_code: 'SUPER_ADMIN', password_hash: null,
        pin_hash: pinHash, is_active: true,
      }] };
      return { rows: [] };
    });
    const jwt = { sign: vi.fn(() => 'token') } as unknown as JwtService;
    const service = new AuthService({ query } as unknown as DatabaseService, jwt, { get: () => '30d' } as unknown as ConfigService);
    const context = {
      userCode: 'ADMIN', shopCode: 'SHOP', branchCode: 'BR-01',
      role: 'CASHIER', actualRole: 'SUPER_ADMIN', isRoleView: true,
    };

    await expect(service.posOperators(context)).resolves.toEqual([{
      user_code: 'ADMIN', full_name: 'System Admin', role_code: 'CASHIER',
    }]);
    expect(query.mock.calls[0][0]).toContain("role_code='SUPER_ADMIN'");
    expect(query.mock.calls[0][1]).toEqual(['SHOP', 'BR-01', 'CASHIER', 'ADMIN', true]);

    await expect(service.unlockPos(context, 'ADMIN', '246810')).resolves.toMatchObject({
      user: { userCode: 'ADMIN', shopCode: 'SHOP', branchCode: 'BR-01', role: 'SUPER_ADMIN' },
      roleViewAccessToken: 'token',
    });
    expect(query.mock.calls[1][1]).toEqual(['ADMIN', 'SHOP', 'BR-01', true, true]);
    expect(jwt.sign).toHaveBeenLastCalledWith(
      { sub: 'ADMIN', shopCode: 'SHOP', branchCode: 'BR-01', role: 'CASHIER', roleView: true },
      { expiresIn: '30m' },
    );
  });

  it('switches POS operator only after verifying a same-branch operator PIN', async () => {
    const pinHash = await bcrypt.hash('246810', 4);
    const query = vi.fn().mockImplementation(async (sql: string, _values?: unknown[]) => {
      if (sql.includes('FROM dailywell.users')) return { rows: [{
        user_code: 'CASH-2', shop_code: 'SHOP', branch_scope: 'BR-01', full_name: 'Cashier Two',
        email: 'cashier@example.test', role_code: 'CASHIER', password_hash: null, pin_hash: pinHash, is_active: true,
      }] };
      return { rows: [] };
    });
    const jwt = { sign: vi.fn(() => 'token') } as unknown as JwtService;
    const service = new AuthService({ query } as unknown as DatabaseService, jwt, { get: () => '30d' } as unknown as ConfigService);
    await expect(service.unlockPos({
      userCode: 'CASH-1', shopCode: 'SHOP', branchCode: 'BR-01', role: 'CASHIER',
    }, 'CASH-2', '246810')).resolves.toMatchObject({
      user: { userCode: 'CASH-2', shopCode: 'SHOP', branchCode: 'BR-01', role: 'CASHIER' },
    });
    expect(query.mock.calls[0][1]).toEqual(['CASH-2', 'SHOP', 'BR-01', false, false]);
    expect(query.mock.calls[1][0]).toContain('POS_OPERATOR_SWITCH');
    expect(jwt.sign).toHaveBeenCalledTimes(2);
    await expect(service.unlockPos({
      userCode: 'CASH-1', shopCode: 'SHOP', branchCode: 'BR-01', role: 'CASHIER',
    }, 'CASH-2', '000000')).rejects.toMatchObject({ status: 403 });
    expect(query).toHaveBeenCalledTimes(3);
  });

  it('issues a role-scoped token only after the Super Admin PIN is verified', async () => {
    const pinHash = await bcrypt.hash('246810', 4);
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('FROM dailywell.users')) return { rows: [{ pin_hash: pinHash, is_active: true }] };
      if (sql.includes('FROM dailywell.tenants')) return { rows: [{ shop_code: 'SHP-BHOUSE' }] };
      if (sql.includes('FROM dailywell.branches')) return { rows: [{ branch_code: 'BR-01' }] };
      return { rows: [] };
    });
    const jwt = { sign: vi.fn(() => 'role-view-token') } as unknown as JwtService;
    const service = new AuthService({ query } as unknown as DatabaseService, jwt, { get: () => '30d' } as unknown as ConfigService);
    await expect(service.startRoleView({
      userCode: 'ADMIN', shopCode: 'SHP-BHOUSE', branchCode: 'BR-01', role: 'SUPER_ADMIN', actualRole: 'SUPER_ADMIN',
    }, '246810', 'CASHIER')).resolves.toEqual({
      accessToken: 'role-view-token', role: 'CASHIER', expiresInSeconds: 1800,
    });
    expect(jwt.sign).toHaveBeenCalledWith(
      expect.objectContaining({ sub: 'ADMIN', shopCode: 'SHP-BHOUSE', branchCode: 'BR-01', role: 'CASHIER', roleView: true }),
      { expiresIn: '30m' },
    );
  });

  it('requires a branch for simulated branch-scoped roles', async () => {
    const pinHash = await bcrypt.hash('246810', 4);
    const query = vi.fn(async (sql: string) => sql.includes('FROM dailywell.users')
      ? { rows: [{ pin_hash: pinHash, is_active: true }] }
      : { rows: [{ shop_code: 'SHP-BHOUSE' }] });
    const service = new AuthService({ query } as unknown as DatabaseService, { sign: vi.fn() } as unknown as JwtService, { get: () => '30d' } as unknown as ConfigService);
    await expect(service.startRoleView({
      userCode: 'ADMIN', shopCode: 'SHP-BHOUSE', branchCode: 'ALL', role: 'SUPER_ADMIN', actualRole: 'SUPER_ADMIN',
    }, '246810', 'CASHIER')).rejects.toMatchObject({ status: 400 });
  });

  it('keeps branch-scoped role simulation on its selected branch', async () => {
    const query = vi.fn();
    const service = new AuthService({ query } as unknown as DatabaseService, { sign: vi.fn() } as unknown as JwtService, { get: () => '30d' } as unknown as ConfigService);
    await expect(service.switchBranch('ADMIN', 'SHOP', 'CASHIER', 'BR-02', 'SUPER_ADMIN', true, 'BR-01'))
      .rejects.toMatchObject({ status: 403 });
    expect(query).not.toHaveBeenCalled();
  });

  it('does not allow a store role to create a role-view token', async () => {
    const service = createService([]);
    await expect(service.startRoleView({
      userCode: 'OWNER', shopCode: 'SHOP', branchCode: 'ALL', role: 'OWNER', actualRole: 'OWNER',
    }, '123456', 'CASHIER')).rejects.toMatchObject({ status: 403 });
  });

  it('requires the Super Admin PIN before ending role simulation', async () => {
    const pinHash = await bcrypt.hash('246810', 4);
    const query = vi.fn(async (sql: string) => sql.includes('FROM dailywell.users')
      ? { rows: [{ pin_hash: pinHash, is_active: true }] }
      : { rows: [] });
    const service = new AuthService({ query } as unknown as DatabaseService, { sign: vi.fn() } as unknown as JwtService, { get: () => '30d' } as unknown as ConfigService);
    await expect(service.stopRoleView({
      userCode: 'ADMIN', shopCode: 'SHOP', branchCode: 'ALL', role: 'SUPER_ADMIN', actualRole: 'SUPER_ADMIN',
    }, '246810')).resolves.toEqual({ stopped: true });
    expect(query).toHaveBeenCalledTimes(2);
    await expect(service.stopRoleView({
      userCode: 'OWNER', shopCode: 'SHOP', branchCode: 'ALL', role: 'OWNER', actualRole: 'OWNER',
    }, '246810')).rejects.toMatchObject({ status: 403 });
  });

  it('returns matrix permissions for each role', async () => {
    const service = createService([]);
    expect((await service.permissions('CASHIER')).reports.view).toBe(false);
    expect((await service.permissions('CASHIER')).members.view).toBe(false);
    expect((await service.permissions('CASHIER')).themes.view).toBe(false);
    expect((await service.permissions('MANAGER')).reports.view).toBe(true);
    expect((await service.permissions('OWNER')).themes.edit).toBe(true);
    expect((await service.permissions('SUPER_ADMIN')).catalog.delete).toBe('hard');
  });

  it('gives SUPER_ADMIN Owner rights for the logged-in shop regardless of plan', async () => {
    const planAwareService = new AuthService({
      query: vi.fn().mockResolvedValue({ rows: [{ plan_code: 'PLN-BHOUSE-ALL' }] }),
    } as unknown as DatabaseService, { sign: vi.fn() } as unknown as JwtService, { get: () => 'test' } as unknown as ConfigService);
    const ownerPermissions = await planAwareService.permissions('SUPER_ADMIN', 'SHP-DAILYWELL');
    expect(ownerPermissions.themes.edit).toBe(true);
    expect(ownerPermissions.users.create).toBe(true);

    const normalPlan = new AuthService({
      query: vi.fn().mockResolvedValue({ rows: [{ plan_code: 'PLN-FREE' }] }),
    } as unknown as DatabaseService, { sign: vi.fn() } as unknown as JwtService, { get: () => 'test' } as unknown as ConfigService);
    const basePermissions = await normalPlan.permissions('SUPER_ADMIN', 'SHP-OTHER');
    expect(basePermissions.themes.edit).toBe(true);
  });

  it('matches theme and POS access to the permission matrix', async () => {
    const service = createService([]);
    expect((await service.permissions('OWNER')).themes.edit).toBe(true);
    expect((await service.permissions('SUPER_ADMIN')).themes.edit).toBe(false);
    expect((await service.permissions('CASHIER')).pos.create).toBe(true);
    expect((await service.permissions('KITCHEN_PREP')).pos.create).toBe(false);
  });

  it('rejects expired, revoked, or out-of-scope refresh sessions', async () => {
    const user = {
      user_code: 'USER', shop_code: 'SHOP', branch_scope: 'BR-01', role_code: 'CASHIER',
      is_active: true, force_logout_at: new Date(200_000).toISOString(),
    };
    const payload = { sub: 'USER', shopCode: 'SHOP', branchCode: 'BR-01', role: 'CASHIER', type: 'refresh', iat: 100 };
    const query = vi.fn().mockResolvedValue({ rows: [user] });
    const verifyAsync = vi.fn().mockResolvedValue(payload);
    const jwt = { verifyAsync, sign: vi.fn() } as unknown as JwtService;
    const service = new AuthService({ query } as unknown as DatabaseService, jwt, { get: () => '30d' } as unknown as ConfigService);

    await expect(service.refresh('token')).rejects.toMatchObject({ status: 401 });
    query.mockResolvedValue({ rows: [{ ...user, force_logout_at: null }] });
    verifyAsync.mockResolvedValue({ ...payload, branchCode: 'BR-02' });
    await expect(service.refresh('token')).rejects.toMatchObject({ status: 401 });
    verifyAsync.mockRejectedValue(new Error('expired'));
    await expect(service.refresh('token')).rejects.toMatchObject({ status: 401 });
    expect(jwt.sign).not.toHaveBeenCalled();
  });

  it('limits manager credential updates to cashier or kitchen staff in its branch', async () => {
    const rows = [{
      user_code: 'CASHIER-1', shop_code: 'SHOP', branch_scope: 'BR-02', role_code: 'CASHIER',
      full_name: 'Cashier', email: 'cashier@example.test', password_hash: null, pin_hash: null, is_active: true,
    }];
    const service = createService(rows);
    await expect(service.setCredentials(
      { userCode: 'MANAGER-1', role: 'MANAGER', shopCode: 'SHOP' }, 'CASHIER-1', 'password', '123456',
    )).rejects.toMatchObject({ status: 403 });

    const crossBranch = createService([{ ...rows[0], branch_scope: 'BR-03' }]);
    await expect(crossBranch.setCredentials(
      { userCode: 'MANAGER-1', role: 'MANAGER', shopCode: 'SHOP', branchCode: 'BR-02' } as never,
      'CASHIER-1', 'password', '123456',
    )).rejects.toMatchObject({ status: 403 });
  });
});
