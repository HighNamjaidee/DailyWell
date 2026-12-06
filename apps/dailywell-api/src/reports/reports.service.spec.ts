import { ReportsService } from './reports.service.js';
import { DatabaseService } from '../database/database.service.js';
import { vi } from 'vitest';

describe('ReportsService', () => {
  function createService() {
    const database = { query: async () => ({ rows: [] }) } as unknown as DatabaseService;
    return new ReportsService(database);
  }

  it('hides 12-month financials from CASHIER', async () => {
    const service = createService();
    await expect(service.financial12m({
      userCode: 'USR-CASH-01', shopCode: 'SHP-DAILYWELL', role: 'CASHIER', branchCode: 'BR-02',
    })).rejects.toMatchObject({ status: 400 });
  });

  it('hides BEP from KITCHEN_PREP', async () => {
    const service = createService();
    await expect(service.bepSummary({
      userCode: 'USR-KITCHEN-01', shopCode: 'SHP-DAILYWELL', role: 'KITCHEN_PREP', branchCode: 'BR-02',
    })).rejects.toMatchObject({ status: 400 });
  });

  it('scopes BEP to the signed-in branch and returns daily targets for all branches', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const service = new ReportsService({ query } as unknown as DatabaseService);
    const manager = { userCode: 'M', shopCode: 'SHOP', role: 'MANAGER', branchCode: 'BR-02' };
    await service.bepSummary(manager);
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining('daily_sales_target_thb'), ['SHOP', 'BR-02']);
    await expect(service.bepSummary(manager, 'BR-01')).rejects.toMatchObject({ status: 400 });
    await service.bepSummary({ ...manager, role: 'OWNER', branchCode: 'ALL' });
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining('sum(daily_sales_target_thb)'), ['SHOP']);
  });

  it('scopes the existing daily report to the signed-in branch even without a query parameter', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{}] });
    const service = new ReportsService({ query } as unknown as DatabaseService);
    const manager = { userCode: 'M', shopCode: 'SHOP', role: 'MANAGER', branchCode: 'BR-02' };
    await service.dailyPerformance(manager);
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining('branch_code=$2'), ['SHOP', 'BR-02']);
    await expect(service.dailyPerformance(manager, 'BR-01')).rejects.toMatchObject({ status: 400 });
  });
});
