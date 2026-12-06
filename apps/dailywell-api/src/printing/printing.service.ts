import { BadRequestException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';

interface AuthContext { userCode: string; shopCode: string; role: string; branchCode: string }

@Injectable()
export class PrintingService {
  constructor(private readonly database: DatabaseService) {}

  async enqueue(context: AuthContext, body: Record<string, unknown>) {
    const docType = String(body.doc_type ?? '');
    const allowed = new Set(['POS_RECEIPT', 'DELIVERY_SLIP', 'Z_REPORT', 'ORDER_SUMMARY']);
    if (!allowed.has(docType)) throw new BadRequestException('Invalid document type');

    let payloadText = String(body.payload_text ?? '').trim();
    if (!payloadText) throw new BadRequestException('payload_text is required');

    if (docType === 'DELIVERY_SLIP') {
      const prohibited = /(gp%|gp_percent|ingredient_cost|packaging_cost|target_gp|bep|opex)/i;
      if (prohibited.test(payloadText)) {
        throw new BadRequestException('Delivery slip payload cannot contain costing or GP data');
      }
    }

    const branchCode = String(body.branch_code ?? context.branchCode);
    if (branchCode === 'ALL') throw new BadRequestException('Select a branch');

    const result = await this.database.query(
      `INSERT INTO dailywell.print_jobs
       (shop_code, branch_code, doc_type, reference_code, payload_text, status)
       VALUES ($1,$2,$3,$4,$5,'QUEUED')
       RETURNING *`,
      [context.shopCode, branchCode, docType, body.reference_code ?? null, payloadText],
    );

    await this.database.query(
      `INSERT INTO dailywell.audit_logs
       (shop_code, branch_code, actor_user_code, actor_role_code, action_type,
        target_table, target_id, after_data)
       VALUES ($1,$2,$3,$4,'ENQUEUE_PRINT_JOB','print_jobs',$5,$6::jsonb)`,
      [context.shopCode, branchCode, context.userCode, context.role,
        String(result.rows[0].print_job_id), JSON.stringify({ docType, referenceCode: body.reference_code ?? null })],
    );
    return result.rows[0];
  }

  async list(context: AuthContext, branchCode?: string) {
    const result = branchCode && branchCode !== 'ALL'
      ? await this.database.query(
          `SELECT * FROM dailywell.print_jobs
           WHERE shop_code=$1 AND branch_code=$2
           ORDER BY created_at DESC, print_job_id DESC LIMIT 100`,
          [context.shopCode, branchCode],
        )
      : await this.database.query(
          `SELECT * FROM dailywell.print_jobs
           WHERE shop_code=$1
           ORDER BY created_at DESC, print_job_id DESC LIMIT 100`,
          [context.shopCode],
        );
    return result.rows;
  }
}
