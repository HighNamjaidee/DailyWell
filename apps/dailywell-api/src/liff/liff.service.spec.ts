import { LiffService } from './liff.service.js';
import { DatabaseService } from '../database/database.service.js';
import { PromosService } from '../promos/promos.service.js';

describe('LiffService', () => {
  it('requires LINE user ID for auth', async () => {
    const database = { query: async () => ({ rows: [] }), transaction: async () => ({}) } as unknown as DatabaseService;
    const service = new LiffService(database, {} as PromosService);
    await expect(service.auth('SHP-DAILYWELL', { userId: '' })).rejects.toMatchObject({ status: 400 });
  });

  it('requires a branch for coupon redemption', async () => {
    const database = { query: async () => ({ rows: [] }), transaction: async (work: (client: unknown) => Promise<unknown>) => work({ query: async () => ({ rows: [] }) }) } as unknown as DatabaseService;
    const service = new LiffService(database, {} as PromosService);
    await expect(service.redeemCoupon(
      { shopCode: 'SHP-DAILYWELL', branchCode: 'ALL' },
      'MB-001',
      'PKG-001',
    )).rejects.toMatchObject({ status: 400 });
  });
});
