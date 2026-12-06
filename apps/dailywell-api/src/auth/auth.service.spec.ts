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
  });

  it('returns matrix permissions for each role', async () => {
    const service = createService([]);
    expect((await service.permissions('CASHIER')).reports.view).toBe(false);
    expect((await service.permissions('MANAGER')).reports.view).toBe(true);
    expect((await service.permissions('OWNER')).themes.edit).toBe(true);
    expect((await service.permissions('SUPER_ADMIN')).catalog.delete).toBe('hard');
  });

  it('gives SUPER_ADMIN Owner rights only for PLN-BHOUSE-ALL', async () => {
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
    expect(basePermissions.themes.edit).toBe(false);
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
      { userCode: 'MANAGER-1', role: 'MANAGER', shopCode: 'SHOP' }, 'CASHIER-1', 'password', '1234',
    )).rejects.toMatchObject({ status: 403 });

    const crossBranch = createService([{ ...rows[0], branch_scope: 'BR-03' }]);
    await expect(crossBranch.setCredentials(
      { userCode: 'MANAGER-1', role: 'MANAGER', shopCode: 'SHOP', branchCode: 'BR-02' } as never,
      'CASHIER-1', 'password', '1234',
    )).rejects.toMatchObject({ status: 403 });
  });
});
