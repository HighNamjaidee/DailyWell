import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';

interface AuthContext { userCode: string; shopCode: string; role: string; branchCode: string }

@Injectable()
export class PurgeService {
  constructor(private readonly database: DatabaseService) {}

  async status(context: AuthContext) {
    const result = await this.database.query(
      `SELECT t.shop_code, t.status, t.payment_status, t.last_login_at,
              p.purge_exempt,
              CASE
                WHEN p.purge_exempt OR t.payment_status='PAID' THEN FALSE
                ELSE t.last_login_at IS NOT NULL
                     AND t.last_login_at < NOW() - INTERVAL '3 months'
              END AS purge_due,
              CASE WHEN t.last_login_at IS NULL THEN NULL
                   ELSE GREATEST(0, 90 - EXTRACT(DAY FROM NOW()-t.last_login_at)::int)
              END AS days_until_purge
       FROM dailywell.tenants t
       JOIN dailywell.subscription_plans p ON p.plan_code=t.plan_code
       WHERE t.shop_code=$1 AND t.is_deleted=FALSE`,
      [context.shopCode],
    );

    const row = result.rows[0] as Record<string, unknown> | undefined;
    if (!row) return { exempt: false, purgeDue: false, daysUntilPurge: null, warning: null };

    const days = row.days_until_purge === null ? null : Number(row.days_until_purge);
    const warning = days !== null && [30, 14, 7, 1].some((threshold) => days <= threshold)
      ? Math.max(0, days)
      : null;

    return {
      shopCode: row.shop_code,
      status: row.status,
      paymentStatus: row.payment_status,
      lastLoginAt: row.last_login_at,
      exempt: Boolean(row.purge_exempt) || row.payment_status === 'PAID',
      purgeDue: Boolean(row.purge_due),
      daysUntilPurge: days,
      warningDays: warning,
    };
  }

  async dispatchWarnings(context: AuthContext) {
    const status = await this.status(context);
    if (status.exempt || status.purgeDue === false) {
      return { dispatched: false, reason: 'exempt_or_not_due', status };
    }

    await this.database.query(
      `INSERT INTO dailywell.audit_logs
       (shop_code, branch_code, actor_user_code, actor_role_code, action_type,
        target_table, target_id, after_data)
       VALUES ($1,$2,$3,$4,'DISPATCH_PURGE_WARNING','tenants',$5,$6::jsonb)`,
      [context.shopCode, null, context.userCode, context.role, context.shopCode,
        JSON.stringify({ warningDays: status.warningDays, daysUntilPurge: status.daysUntilPurge })],
    );

    return { dispatched: true, status };
  }
}
