import { PrintingService } from './printing.service.js';
import { DatabaseService } from '../database/database.service.js';

describe('PrintingService', () => {
  function createService() {
    const database = {
      query: async () => ({ rows: [{ print_job_id: 1 }] }),
    } as unknown as DatabaseService;
    return new PrintingService(database);
  }

  it('rejects delivery slip containing GP data', async () => {
    const service = createService();
    await expect(service.enqueue(
      { userCode: 'USR-CASH-01', shopCode: 'SHP-DAILYWELL', role: 'CASHIER', branchCode: 'BR-02' },
      { doc_type: 'DELIVERY_SLIP', branch_code: 'BR-02', payload_text: 'GP% 49.47' },
    )).rejects.toMatchObject({ status: 400 });
  });

  it('allows safe POS receipt payload', async () => {
    const service = createService();
    await expect(service.enqueue(
      { userCode: 'USR-CASH-01', shopCode: 'SHP-DAILYWELL', role: 'CASHIER', branchCode: 'BR-02' },
      { doc_type: 'POS_RECEIPT', branch_code: 'BR-02', payload_text: 'DailyWell - Thank you' },
    )).resolves.toMatchObject({ print_job_id: 1 });
  });
});
