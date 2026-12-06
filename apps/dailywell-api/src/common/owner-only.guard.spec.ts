import { ForbiddenException, ExecutionContext } from '@nestjs/common';
import { OwnerOnlyGuard } from './owner-only.guard.js';
import { DatabaseService } from '../database/database.service.js';

function context(role: string, shopCode = 'SHP-DAILYWELL'): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user: { role, shopCode } }) }),
  } as ExecutionContext;
}

function database(planCode: string) {
  return { query: async () => ({ rows: [{ plan_code: planCode }] }) } as unknown as DatabaseService;
}

describe('OwnerOnlyGuard', () => {
  it('allows OWNER', async () => {
    expect(await new OwnerOnlyGuard(database('PLN-FREE')).canActivate(context('OWNER'))).toBe(true);
  });

  it('rejects MANAGER', async () => {
    await expect(new OwnerOnlyGuard(database('PLN-BHOUSE-ALL')).canActivate(context('MANAGER'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects CASHIER', async () => {
    await expect(new OwnerOnlyGuard(database('PLN-BHOUSE-ALL')).canActivate(context('CASHIER'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows SUPER_ADMIN as owner only for PLN-BHOUSE-ALL', async () => {
    await expect(new OwnerOnlyGuard(database('PLN-BHOUSE-ALL')).canActivate(context('SUPER_ADMIN'))).resolves.toBe(true);
    await expect(new OwnerOnlyGuard(database('PLN-FREE')).canActivate(context('SUPER_ADMIN'))).rejects.toBeInstanceOf(ForbiddenException);
  });
});
