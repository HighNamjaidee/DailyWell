import { LoyaltyService } from './loyalty.service.js';
import { DatabaseService } from '../database/database.service.js';

describe('LoyaltyService', () => {
  function createService() {
    const database = {
      query: async () => ({ rows: [] }),
      transaction: async (work: (client: unknown) => Promise<unknown>) =>
        work({ query: async () => ({ rows: [] }) }),
    } as unknown as DatabaseService;
    return new LoyaltyService(database);
  }

  it('requires a positive integer point redemption', async () => {
    const service = createService();
    await expect(service.redeemPoints(
      { userCode: 'USR-CASH-01', shopCode: 'SHP-DAILYWELL', role: 'CASHIER', branchCode: 'BR-02' },
      'MB-001',
      0,
    )).rejects.toMatchObject({ status: 400 });
  });

  it('requires branch selection for package redemption', async () => {
    const service = createService();
    await expect(service.redeemPackage(
      { userCode: 'USR-MGR-01', shopCode: 'SHP-DAILYWELL', role: 'MANAGER', branchCode: 'ALL' },
      'MB-001',
      12,
    )).rejects.toMatchObject({ status: 400 });
  });

  it('requires member details for member creation', async () => {
    const service = createService();
    await expect(service.createMember(
      { userCode: 'USR-CASH-01', shopCode: 'SHP-DAILYWELL', role: 'CASHIER', branchCode: 'BR-02' },
      { phone: '0820000000' },
    )).rejects.toMatchObject({ status: 400 });
  });

  it('does not accept an unverified LINE user ID when creating a member', async () => {
    const service = createService();
    await expect(service.createMember(
      { userCode: 'USER', shopCode: 'SHOP', role: 'CASHIER', branchCode: 'BR-02' },
      { full_name: 'Member', phone: '0821234567', line_user_id: 'unverified' },
    )).rejects.toMatchObject({ status: 400 });
  });
});
