import { describe, expect, it, vi } from 'vitest';
import { ShopProfileService } from './shop-profile.service.js';
import { DatabaseService } from '../database/database.service.js';

function createService() {
  const queries: Array<[string, unknown[]]> = [];
  const transaction = vi.fn(async (work: (client: any) => Promise<unknown>) => work({
    query: vi.fn(async (sql: string, values: unknown[] = []) => {
      queries.push([sql, values]);
      if (sql.includes('SELECT shop_code, shop_name FROM dailywell.tenants')) return { rows: [{ shop_code: 'SHP-BHOUSE', shop_name: 'BHouse' }] };
      if (sql.includes('SELECT branch_id')) return { rows: [{ branch_id: 1, shop_code: 'SHP-DW', branch_code: 'BR-01', branch_name: 'Branch 1' }] };
      if (sql.includes('count(*)::int AS branch_count')) return { rows: [{ branch_count: 0 }] };
      return { rows: [] };
    }),
  }));
  const service = new ShopProfileService({ transaction } as unknown as DatabaseService);
  return { service, queries };
}

describe('ShopProfileService.transferBranch', () => {
  it('requires explicit confirmation when moving the final branch', async () => {
    const { service } = createService();
    await expect(service.transferBranch(
      { userCode: 'ADMIN', shopCode: 'SHP-ADMIN', role: 'SUPER_ADMIN' },
      'SHP-BHOUSE',
      'BR-01',
      false,
    )).rejects.toMatchObject({ message: 'CONFIRM_DELETE_SOURCE_SHOP' });
  });

  it('soft-deletes the source shop after confirmed final-branch transfer', async () => {
    const { service, queries } = createService();
    await expect(service.transferBranch(
      { userCode: 'ADMIN', shopCode: 'SHP-ADMIN', role: 'SUPER_ADMIN' },
      'SHP-BHOUSE',
      'BR-01',
      true,
    )).resolves.toMatchObject({ deleted_source_shop: true, from_shop_code: 'SHP-DW', to_shop_code: 'SHP-BHOUSE' });
    expect(queries.some(([sql]) => sql.includes('UPDATE dailywell.tenants SET is_deleted=TRUE'))).toBe(true);
    expect(queries.some(([sql]) => sql.includes('UPDATE dailywell.pos_shifts') && sql.includes('updated_at'))).toBe(false);
  });

  it('prevents deleting the last eligible PLN-BHOUSE-ALL shop', async () => {
    const queries: Array<[string, unknown[]]> = [];
    const transaction = vi.fn(async (work: (client: any) => Promise<unknown>) => work({
      query: vi.fn(async (sql: string, values: unknown[] = []) => {
        queries.push([sql, values]);
        if (sql.includes('SELECT shop_code, shop_name, plan_code')) return { rows: [{ shop_code: 'SHP-BHOUSE', shop_name: 'BHouse', plan_code: 'PLN-BHOUSE-ALL' }] };
        if (sql.includes('SELECT count(*)::int AS count')) return { rows: [{ count: 0 }] };
        return { rows: [] };
      }),
    }));
    const service = new ShopProfileService({ transaction } as unknown as DatabaseService);
    await expect(service.deleteTenant(
      { userCode: 'ADMIN', shopCode: 'SHP-ADMIN', role: 'SUPER_ADMIN' },
      'SHP-BHOUSE',
    )).rejects.toMatchObject({ message: 'Cannot delete the last administrator-designated shop' });
  });
});
