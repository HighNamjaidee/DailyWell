import { InventoryService } from './inventory.service.js';
import { DatabaseService } from '../database/database.service.js';
import { vi } from 'vitest';

describe('InventoryService', () => {
  function createService() {
    const database = {
      query: async () => ({ rows: [] }),
      transaction: async (work: (client: unknown) => Promise<unknown>) => work({ query: async () => ({ rows: [] }) }),
    } as unknown as DatabaseService;
    return new InventoryService(database);
  }

  it('rejects an invalid movement', async () => {
    const service = createService();
    await expect(service.movement(
      { userCode: 'USR-OWNER-01', shopCode: 'SHP-DAILYWELL', role: 'OWNER', branchCode: 'ALL' },
      { branch_code: 'BR-01', ingredient_id: 'ING-001', qty_delta: 0, movement_type: 'WASTE_ADJ' },
    )).rejects.toMatchObject({ status: 400 });
  });

  it('rejects a transfer between the same branch', async () => {
    const service = createService();
    await expect(service.transfer(
      { userCode: 'USR-OWNER-01', shopCode: 'SHP-DAILYWELL', role: 'OWNER', branchCode: 'ALL' },
      { from_branch_code: 'BR-01', to_branch_code: 'BR-01', ingredient_id: 'ING-001', quantity: 100 },
    )).rejects.toMatchObject({ status: 400 });
  });

  it('rejects a cross-branch transfer outside the assigned branch', async () => {
    const service = createService();
    await expect(service.transfer(
      { userCode: 'USR-MGR-01', shopCode: 'SHP-DAILYWELL', role: 'MANAGER', branchCode: 'BR-02' },
      { from_branch_code: 'BR-01', to_branch_code: 'BR-02', ingredient_id: 'ING-001', quantity: 100 },
    )).rejects.toMatchObject({ status: 400 });
  });

  it('limits unfiltered inventory to the active branch', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const service = new InventoryService({ query } as unknown as DatabaseService);
    await service.list({ userCode: 'USER', shopCode: 'SHOP', role: 'CASHIER', branchCode: 'BR-02' });
    expect(query.mock.calls[0][1]).toEqual(['SHOP', 'BR-02']);
  });

  it('updates branch-specific reorder and storage settings without changing stock', async () => {
    const inventory = {
      inventory_id: 5,
      branch_code: 'BR-02',
      ingredient_id: '24',
      on_hand_recipe_qty: '120',
      reorder_point_qty: '30',
      storage_location: 'ตู้แช่ A1',
    };
    const query = vi.fn(async (sql: string) => ({
      rows: sql.includes('SELECT branch_code FROM dailywell.branches')
        ? [{ branch_code: 'BR-02' }]
        : sql.includes('SELECT ingredient_id FROM dailywell.ingredients_catalog')
          ? [{ ingredient_id: '24' }]
          : sql.includes('INSERT INTO dailywell.branch_inventory')
            ? [inventory]
            : [],
    }));
    const service = new InventoryService({
      query,
      transaction: async (work: (client: unknown) => Promise<unknown>) => work({ query }),
    } as unknown as DatabaseService);

    await expect(service.updateSettings(
      { userCode: 'USER', shopCode: 'SHOP', role: 'OWNER', branchCode: 'BR-02' },
      { ingredient_id: '24', reorder_point_qty: 30, storage_location: 'ตู้แช่ A1' },
    )).resolves.toEqual(inventory);

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('ON CONFLICT (branch_code, ingredient_id) DO UPDATE SET'),
      ['SHOP', 'BR-02', '24', 30, 'ตู้แช่ A1'],
    );
    expect(query.mock.calls.some(([sql]) => sql.includes('INSERT INTO dailywell.stock_movements'))).toBe(false);
  });

  it('rejects invalid reorder thresholds and storage locations', async () => {
    const service = createService();
    const context = { userCode: 'USER', shopCode: 'SHOP', role: 'OWNER', branchCode: 'BR-02' };
    await expect(service.updateSettings(context, {
      ingredient_id: '24', reorder_point_qty: -1, storage_location: '',
    })).rejects.toMatchObject({ status: 400 });
    await expect(service.updateSettings(context, {
      ingredient_id: '24', reorder_point_qty: 0, storage_location: 'x'.repeat(121),
    })).rejects.toMatchObject({ status: 400 });
  });

  it('rejects stock movement outside the active branch', async () => {
    const service = createService();
    await expect(service.movement(
      { userCode: 'USER', shopCode: 'SHOP', role: 'KITCHEN_PREP', branchCode: 'BR-02' },
      { branch_code: 'BR-03', ingredient_id: 'ING-001', qty_delta: 10, movement_type: 'PURCHASE_IN' },
    )).rejects.toMatchObject({ status: 400 });
  });
});
