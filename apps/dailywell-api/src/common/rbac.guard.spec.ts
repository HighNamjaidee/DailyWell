import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './rbac.guard.js';

function context(role: string): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user: { role } }),
    }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as ExecutionContext;
}

describe('RolesGuard', () => {
  it('allows a matching role', () => {
    const reflector = {
      getAllAndOverride: () => ['OWNER', 'SUPER_ADMIN'],
    } as unknown as Reflector;

    expect(new RolesGuard(reflector).canActivate(context('OWNER'))).toBe(true);
  });

  it('rejects a role outside the allowlist', () => {
    const reflector = {
      getAllAndOverride: () => ['OWNER'],
    } as unknown as Reflector;

    expect(new RolesGuard(reflector).canActivate(context('CASHIER'))).toBe(false);
  });
});
