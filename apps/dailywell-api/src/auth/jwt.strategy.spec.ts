import { vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../database/database.service.js';
import { JwtStrategy } from './jwt.strategy.js';

const user: {
  user_code: string;
  shop_code: string | null;
  branch_scope: string;
  role_code: string;
  is_active: boolean;
  force_logout_at: string | null;
} = {
  user_code: 'USER', shop_code: 'SHOP', branch_scope: 'BR-01', role_code: 'CASHIER',
  is_active: true, force_logout_at: null,
};
const token = { sub: 'USER', shopCode: 'SHOP', branchCode: 'BR-01', role: 'CASHIER', iat: 100 };

function createStrategy(userRow = user, branchExists = true) {
  const query = vi.fn().mockResolvedValueOnce({ rows: [userRow] })
    .mockResolvedValueOnce({ rows: branchExists ? [{ branch_code: 'BR-01' }] : [] });
  const strategy = new JwtStrategy({ getOrThrow: () => 'test-secret' } as unknown as ConfigService, { query } as unknown as DatabaseService);
  return { strategy, query };
}

describe('JwtStrategy', () => {
  it('rejects refresh tokens as access tokens before querying users', async () => {
    const { strategy, query } = createStrategy();
    await expect(strategy.validate({ ...token, type: 'refresh' })).rejects.toMatchObject({ status: 401 });
    expect(query).not.toHaveBeenCalled();
  });

  it('allows an eligible effective shop for a super admin', async () => {
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [{ user_code: 'ADMIN', shop_code: 'SHP-ADMIN', branch_scope: 'ALL', role_code: 'SUPER_ADMIN', is_active: true, force_logout_at: null }] })
      .mockResolvedValueOnce({ rows: [{ shop_code: 'SHP-BHOUSE' }] });
    const strategy = new JwtStrategy({ getOrThrow: () => 'test-secret' } as unknown as ConfigService, { query } as unknown as DatabaseService);
    await expect(strategy.validate({ sub: 'ADMIN', shopCode: 'SHP-BHOUSE', branchCode: 'ALL', role: 'SUPER_ADMIN', iat: 100 })).resolves.toMatchObject({ shopCode: 'SHP-BHOUSE', role: 'SUPER_ADMIN' });
  });

  it('accepts a short-lived role-view token only for an active Super Admin and eligible shop', async () => {
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [{ user_code: 'ADMIN', shop_code: null, branch_scope: 'ALL', role_code: 'SUPER_ADMIN', is_active: true, force_logout_at: null }] })
      .mockResolvedValueOnce({ rows: [{ shop_code: 'SHP-BHOUSE' }] })
      .mockResolvedValueOnce({ rows: [{ shop_code: 'SHP-BHOUSE' }] });
    const strategy = new JwtStrategy({ getOrThrow: () => 'test-secret' } as unknown as ConfigService, { query } as unknown as DatabaseService);
    await expect(strategy.validate({
      sub: 'ADMIN', shopCode: 'SHP-BHOUSE', branchCode: 'BR-01', role: 'CASHIER', roleView: true, iat: 100,
    })).resolves.toMatchObject({
      userCode: 'ADMIN', shopCode: 'SHP-BHOUSE', role: 'CASHIER', actualRole: 'SUPER_ADMIN', isRoleView: true,
    });

    const invalid = new JwtStrategy(
      { getOrThrow: () => 'test-secret' } as unknown as ConfigService,
      { query: vi.fn().mockResolvedValueOnce({ rows: [{ ...user, role_code: 'OWNER' }] }) } as unknown as DatabaseService,
    );
    await expect(invalid.validate({
      sub: 'USER', shopCode: 'SHOP', branchCode: 'ALL', role: 'OWNER', roleView: true, iat: 100,
    })).rejects.toMatchObject({ status: 401 });
  });

  it('rejects a token for another shop or unauthorized branch', async () => {
    await expect(createStrategy().strategy.validate({ ...token, shopCode: 'OTHER' })).rejects.toMatchObject({ status: 401 });
    await expect(createStrategy().strategy.validate({ ...token, branchCode: 'BR-02' })).rejects.toMatchObject({ status: 401 });
    await expect(createStrategy().strategy.validate({ ...token, branchCode: 'ALL' })).rejects.toMatchObject({ status: 401 });
    await expect(createStrategy(user, false).strategy.validate(token)).rejects.toMatchObject({ status: 401 });
  });

  it('rejects revoked sessions and tokens without an issuance time', async () => {
    const revoked = { ...user, force_logout_at: new Date(200_000).toISOString() };
    await expect(createStrategy(revoked).strategy.validate(token)).rejects.toMatchObject({ status: 401 });
    await expect(createStrategy(revoked).strategy.validate({ ...token, iat: undefined })).rejects.toMatchObject({ status: 401 });
  });

  it('uses the current database role and verifies the branch belongs to the shop', async () => {
    const { strategy, query } = createStrategy();
    await expect(strategy.validate({ ...token, role: 'OWNER' })).resolves.toMatchObject({ role: 'CASHIER', branchCode: 'BR-01' });
    expect(query.mock.calls[1][1]).toEqual(['SHOP', 'BR-01']);
  });
});