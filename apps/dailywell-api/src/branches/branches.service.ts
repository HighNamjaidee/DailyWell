import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service.js';
import { decryptSecret } from '../common/secret-encryption.js';

interface AuthContext {
  shopCode: string;
  branchCode: string;
  branchScope?: string;
  role: string;
}

@Injectable()
export class BranchesService {
  constructor(private readonly database: DatabaseService) {}

  async list(context: AuthContext) {
    const result = await this.database.query(
      `SELECT branch_id, branch_code, shop_code, branch_name, address, phone,
              open_time, close_time, season_type, operating_days_per_month,
              daily_sales_target_thb, capex_standard_thb, capex_budget_thb,
              monthly_depreciation_thb
       FROM dailywell.branches
       WHERE shop_code = $1 AND is_deleted = FALSE AND ($2='ALL' OR branch_code=$2)
       ORDER BY branch_code`,
      [context.shopCode, context.branchScope ?? context.branchCode],
    );
    if (context.role === 'CASHIER' || context.role === 'KITCHEN_PREP') {
      return result.rows.map((row: Record<string, unknown>) => {
        const { capex_standard_thb, capex_budget_thb, monthly_depreciation_thb, ...publicRow } = row;
        return publicRow;
      });
    }
    return result.rows;
  }

  async patch(context: AuthContext, branchCode: string, body: Record<string, unknown>) {
    this.assertBranchScope(context, branchCode);
    if (!body || Object.keys(body).length === 0) throw new BadRequestException('No changes provided');

    const allowed = new Set([
      'branch_name', 'address', 'phone', 'open_time', 'close_time', 'season_type',
      'operating_days_per_month', 'daily_sales_target_thb', 'capex_standard_thb',
      'capex_budget_thb', 'monthly_depreciation_thb',
    ]);
    const entries = Object.entries(body).filter(([key]) => allowed.has(key));
    if (entries.length === 0) throw new BadRequestException('No supported changes provided');

    const setClause = entries.map(([,], index) => `${entries[index][0]} = $${index + 3}`).join(', ');
    const values = entries.map(([, value]) => value);
    const result = await this.database.query(
      `UPDATE dailywell.branches
       SET ${setClause}, updated_at = NOW()
       WHERE shop_code = $1 AND branch_code = $2 AND is_deleted = FALSE
       RETURNING branch_id, branch_code, branch_name, address, phone, open_time,
                 close_time, season_type, operating_days_per_month,
                 daily_sales_target_thb, monthly_depreciation_thb`,
      [context.shopCode, branchCode, ...values],
    );

    if (!result.rows.length) throw new BadRequestException('Branch not found');
    await this.audit(context, 'UPDATE_BRANCH', 'branches', branchCode, body);
    return result.rows[0];
  }

  async getPaymentAccounts(context: AuthContext, branchCode: string) {
    this.assertBranchScope(context, branchCode);
    const result = await this.database.query(
      `SELECT account_id, account_rule_id, branch_code, branch_name,
              promptpay_type, promptpay_id, bank_name, bank_account_no,
              bank_account_name, qr_payload_or_url, is_primary_account, status
       FROM dailywell.branch_payment_accounts
       WHERE shop_code = $1 AND branch_code = $2 AND is_deleted = FALSE
       ORDER BY is_primary_account DESC, account_id`,
      [context.shopCode, branchCode],
    );
    return result.rows;
  }

  async putPaymentAccounts(context: AuthContext, branchCode: string, accounts: unknown[]) {
    this.assertBranchScope(context, branchCode);
    if (!Array.isArray(accounts) || accounts.length === 0) {
      throw new BadRequestException('accounts must be a non-empty array');
    }

    return this.database.transaction(async (client) => {
      const branch = await client.query(
        `SELECT branch_code FROM dailywell.branches
         WHERE shop_code = $1 AND branch_code = $2 AND is_deleted = FALSE`,
        [context.shopCode, branchCode],
      );
      if (!branch.rows.length) throw new BadRequestException('Branch not found');

      await client.query(
        `UPDATE dailywell.branch_payment_accounts
         SET is_deleted = TRUE, deleted_at = NOW(), deleted_by = $1,
             updated_at = NOW()
         WHERE shop_code = $2 AND branch_code = $3 AND is_deleted = FALSE`,
        [context.role === 'OWNER' ? 'OWNER' : 'MANAGER', context.shopCode, branchCode],
      );

      const saved: Array<Record<string, unknown>> = [];
      for (const raw of accounts) {
        const account = raw as Record<string, unknown>;
        const accountRuleId: string = String(account.account_rule_id ?? `PAY-${branchCode}-${saved.length + 1}`);
        const result: { rows: Array<Record<string, unknown>> } = await client.query(
          `INSERT INTO dailywell.branch_payment_accounts
           (account_rule_id, shop_code, branch_code, branch_name, promptpay_type,
            promptpay_id, bank_name, bank_account_no, bank_account_name,
            qr_payload_or_url, is_primary_account, status)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
           ON CONFLICT (account_rule_id) DO UPDATE SET
             branch_name = EXCLUDED.branch_name,
             promptpay_type = EXCLUDED.promptpay_type,
             promptpay_id = EXCLUDED.promptpay_id,
             bank_name = EXCLUDED.bank_name,
             bank_account_no = EXCLUDED.bank_account_no,
             bank_account_name = EXCLUDED.bank_account_name,
             qr_payload_or_url = EXCLUDED.qr_payload_or_url,
             is_primary_account = EXCLUDED.is_primary_account,
             status = EXCLUDED.status,
             is_deleted = FALSE,
             deleted_at = NULL,
             deleted_by = NULL,
             updated_at = NOW()
           WHERE dailywell.branch_payment_accounts.shop_code=EXCLUDED.shop_code
             AND dailywell.branch_payment_accounts.branch_code=EXCLUDED.branch_code
           RETURNING account_id, account_rule_id, branch_code, branch_name,
                     promptpay_type, promptpay_id, bank_name, bank_account_no,
                     bank_account_name, qr_payload_or_url, is_primary_account, status`,
          [
            accountRuleId, context.shopCode, branchCode,
            account.branch_name ?? null, account.promptpay_type ?? 'PHONE',
            account.promptpay_id ?? null, account.bank_name ?? null,
            account.bank_account_no ?? null, account.bank_account_name ?? null,
            account.qr_payload_or_url ?? null, account.is_primary_account ?? false,
            account.status ?? 'ACTIVE',
          ],
        );
        if (!result.rows.length) throw new BadRequestException('Payment account code is already in use');
        saved.push(result.rows[0]);
      }

      await this.audit(context, 'PUT_PAYMENT_ACCOUNTS', 'branch_payment_accounts', branchCode, { count: saved.length });
      return saved;
    });
  }

  async uploadQr(
    context: AuthContext,
    branchCode: string,
    file: { buffer: Buffer; originalname: string; mimetype: string },
  ) {
    this.assertBranchScope(context, branchCode);
    if (!file?.buffer?.length) throw new BadRequestException('QR file is required');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.mimetype)) {
      throw new BadRequestException('QR file must be PNG, JPG, or WEBP');
    }
    if (file.buffer.length > 5 * 1024 * 1024) throw new BadRequestException('QR file must be 5 MB or smaller');

    const tenant = await this.database.query(
      `SELECT cloudinary_folder, cloudinary_cloud_name, cloudinary_api_key,
              cloudinary_api_secret_encrypted
       FROM dailywell.tenants WHERE shop_code=$1 AND is_deleted=FALSE`,
      [context.shopCode],
    );
    if (!tenant.rows.length) throw new BadRequestException('Shop not found');
    const cloudName = String(tenant.rows[0].cloudinary_cloud_name ?? '').trim();
    const apiKey = String(tenant.rows[0].cloudinary_api_key ?? '').trim();
    const encryptedSecret = String(tenant.rows[0].cloudinary_api_secret_encrypted ?? '');
    if (!cloudName || !apiKey || !encryptedSecret) {
      throw new BadRequestException('Cloudinary credentials are not configured for this shop');
    }
    let apiSecret: string;
    try {
      apiSecret = decryptSecret(encryptedSecret);
    } catch {
      throw new BadRequestException('Cloudinary credentials cannot be decrypted; check the API encryption key');
    }
    const folder = String(tenant.rows[0].cloudinary_folder ?? '').trim() || `dailywell/${context.shopCode}`;
    if (!/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(folder)) {
      throw new BadRequestException('Cloudinary folder must contain only letters, numbers, underscores, and hyphens');
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const publicId = `qr-${randomUUID()}`;
    const signature = createHash('sha1')
      .update(`folder=${folder}&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`)
      .digest('hex');
    const boundary = `dailywell-${randomUUID()}`;
    const fields = { api_key: apiKey, folder, public_id: publicId, timestamp: String(timestamp), signature };
    const formFields = Object.entries(fields).map(([name, value]) =>
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`),
    );
    const body = Buffer.concat([
      ...formFields,
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${publicId}"\r\nContent-Type: ${file.mimetype}\r\n\r\n`),
      file.buffer,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const upload = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` },
      body,
    });
    const uploaded = await upload.json().catch(() => null) as {
      public_id?: string;
      secure_url?: string;
      error?: { message?: string };
    } | null;
    if (!upload.ok || !uploaded?.secure_url || !uploaded.public_id) {
      throw new BadRequestException(uploaded?.error?.message ?? 'Cloudinary QR upload failed');
    }

    const updated = await this.database.query(
      `UPDATE dailywell.branch_payment_accounts
       SET qr_payload_or_url=$1, updated_at=NOW()
       WHERE shop_code=$2 AND branch_code=$3 AND is_deleted=FALSE
       RETURNING account_id, qr_payload_or_url`,
      [uploaded.secure_url, context.shopCode, branchCode],
    );
    if (!updated.rows.length) throw new BadRequestException('Save a payment account for this branch before uploading its QR');

    await this.audit(context, 'UPLOAD_QR_PAYLOAD', 'branch_payment_accounts', branchCode, {
      cloudinary_public_id: uploaded.public_id,
      qr_url: uploaded.secure_url,
    });
    return { qr_payload_or_url: uploaded.secure_url, cloudinary_public_id: uploaded.public_id };
  }

  private assertBranchScope(context: AuthContext, branchCode: string) {
    const scope = context.branchScope ?? context.branchCode;
    if (scope !== 'ALL' && scope !== branchCode) throw new ForbiddenException('Branch outside assigned scope');
  }

  async getSeasonality(context: AuthContext) {
    const result = await this.database.query(
      `SELECT schedule_id, shop_code, branch_code, month_no, month_label,
              season_type, operating_days, daily_sales_target_thb,
              monthly_sales_target_thb, rent_utilities_thb, labor_thb,
              cash_opex_thb, depreciation_thb, total_opex_thb,
              bep_monthly_thb, bep_daily_thb
       FROM dailywell.branch_opex_schedules
       WHERE shop_code = $1 AND is_deleted = FALSE
       ORDER BY branch_code, month_no`,
      [context.shopCode],
    );
    return result.rows;
  }

  async putSeasonality(context: AuthContext, rows: unknown[]) {
    if (!Array.isArray(rows) || rows.length === 0) throw new BadRequestException('rows must be a non-empty array');

    return this.database.transaction(async (client) => {
      const saved: Array<Record<string, unknown>> = [];
      for (const raw of rows) {
        const row = raw as Record<string, unknown>;
        const branchCode = String(row.branch_code ?? '');
        const monthNo = Number(row.month_no);
        if (!branchCode || monthNo < 1 || monthNo > 12) throw new BadRequestException('Invalid branch or month_no');

        const branch = await client.query(
          `SELECT branch_code FROM dailywell.branches
           WHERE shop_code = $1 AND branch_code = $2 AND is_deleted = FALSE`,
          [context.shopCode, branchCode],
        );
        if (!branch.rows.length) throw new BadRequestException(`Branch not found: ${branchCode}`);

        const result: { rows: Array<Record<string, unknown>> } = await client.query(
          `INSERT INTO dailywell.branch_opex_schedules
           (shop_code, branch_code, month_no, month_label, season_type, operating_days,
            daily_sales_target_thb, monthly_sales_target_thb, rent_utilities_thb,
            labor_thb, cash_opex_thb, depreciation_thb, total_opex_thb,
            bep_monthly_thb, bep_daily_thb)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
           ON CONFLICT (branch_code, month_no) DO UPDATE SET
             month_label = EXCLUDED.month_label,
             season_type = EXCLUDED.season_type,
             operating_days = EXCLUDED.operating_days,
             daily_sales_target_thb = EXCLUDED.daily_sales_target_thb,
             monthly_sales_target_thb = EXCLUDED.monthly_sales_target_thb,
             rent_utilities_thb = EXCLUDED.rent_utilities_thb,
             labor_thb = EXCLUDED.labor_thb,
             cash_opex_thb = EXCLUDED.cash_opex_thb,
             depreciation_thb = EXCLUDED.depreciation_thb,
             total_opex_thb = EXCLUDED.total_opex_thb,
             bep_monthly_thb = EXCLUDED.bep_monthly_thb,
             bep_daily_thb = EXCLUDED.bep_daily_thb,
             updated_at = NOW(), is_deleted = FALSE
           RETURNING *`,
          [
            context.shopCode, branchCode, monthNo, row.month_label ?? String(monthNo),
            row.season_type ?? 'REGULAR', row.operating_days ?? 22,
            row.daily_sales_target_thb ?? 0, row.monthly_sales_target_thb ?? 0,
            row.rent_utilities_thb ?? 0, row.labor_thb ?? 0,
            row.cash_opex_thb ?? 0, row.depreciation_thb ?? 1033.33,
            row.total_opex_thb ?? 0, row.bep_monthly_thb ?? 0,
            row.bep_daily_thb ?? 0,
          ],
        );
        saved.push(result.rows[0]);
      }

      await this.audit(context, 'PUT_SEASONALITY', 'branch_opex_schedules', 'bulk', { count: saved.length });
      return saved;
    });
  }

  private async audit(context: AuthContext, action: string, table: string, targetId: string, afterData: unknown) {
    await this.database.query(
      `INSERT INTO dailywell.audit_logs
       (shop_code, branch_code, actor_role_code, action_type, target_table, target_id, after_data)
       VALUES ($1, NULL, $2, $3, $4, $5, $6::jsonb)`,
      [context.shopCode, context.role, action, table, targetId, JSON.stringify(afterData)],
    );
  }
}
