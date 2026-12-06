import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service.js';

interface AuthContext { userCode: string; shopCode: string; role: string; branchCode: string }

@Injectable()
export class LoyaltyService {
  constructor(private readonly database: DatabaseService) {}

  async lookup(context: AuthContext, phone: string) {
    if (!phone) throw new BadRequestException('phone is required');
    const result = await this.database.query(
      `SELECT member_id, member_code, shop_code, full_name, phone, line_user_id,
              tier_code, points_balance, total_spend_thb
       FROM dailywell.members
       WHERE shop_code=$1 AND phone=$2 AND is_deleted=FALSE
       LIMIT 1`,
      [context.shopCode, phone],
    );
    return result.rows[0] ?? null;
  }

  async createMember(context: AuthContext, body: Record<string, unknown>) {
    if (!body.full_name || !body.phone) throw new BadRequestException('full_name and phone are required');
    if (body.line_user_id !== undefined) throw new BadRequestException('LINE accounts must be linked through the verified flow');

    const result = await this.database.query(
      `INSERT INTO dailywell.members
       (member_code, shop_code, full_name, phone, line_user_id, tier_code,
        points_balance, total_spend_thb)
       VALUES ($1,$2,$3,$4,NULL,$5,0,0)
       ON CONFLICT (member_code) DO NOTHING
       RETURNING *`,
      [
        body.member_code ?? `MB-${randomUUID().replaceAll('-', '')}`, context.shopCode, body.full_name,
        body.phone, body.tier_code ?? 'MEMBER',
      ],
    );
    if (!result.rows.length) throw new BadRequestException('Member code is already in use');
    await this.audit(context, 'CREATE_MEMBER', 'members', String(result.rows[0].member_code), body);
    return result.rows[0];
  }

  async redeemPoints(context: AuthContext, memberCode: string, points: number, referenceCode?: string) {
    if (!Number.isInteger(points) || points <= 0) throw new BadRequestException('points must be a positive integer');

    return this.database.transaction(async (client) => {
      const member = await client.query(
        `SELECT member_code, points_balance FROM dailywell.members
         WHERE shop_code=$1 AND member_code=$2 AND is_deleted=FALSE
         FOR UPDATE`,
        [context.shopCode, memberCode],
      );
      if (!member.rows.length) throw new BadRequestException('Member not found');

      const balance = Number(member.rows[0].points_balance);
      if (balance < points) throw new BadRequestException('Insufficient points');

      await client.query(
        `UPDATE dailywell.members
         SET points_balance=points_balance-$1, updated_at=NOW()
         WHERE shop_code=$2 AND member_code=$3`,
        [points, context.shopCode, memberCode],
      );
      await client.query(
        `INSERT INTO dailywell.point_ledger
         (shop_code, branch_code, member_code, entry_type, points_delta,
          promo_cost_thb, reference_code, note)
         VALUES ($1,$2,$3,'REDEEM',$4,0,$5,$6)`,
        [context.shopCode, context.branchCode === 'ALL' ? null : context.branchCode,
          memberCode, -points, referenceCode ?? null, 'Point redemption'],
      );
      await this.audit(context, 'REDEEM_MEMBER_POINTS', 'point_ledger', memberCode, { points, referenceCode });
      return { memberCode, pointsRedeemed: points, pointsBalance: balance - points };
    });
  }

  async listPackages(context: AuthContext) {
    const result = await this.database.query(
      `SELECT * FROM dailywell.packages_master
       WHERE shop_code=$1 AND is_deleted=FALSE
       ORDER BY package_code`,
      [context.shopCode],
    );
    return result.rows;
  }

  async assignPackage(context: AuthContext, memberCode: string, body: Record<string, unknown>) {
    const packageCode = String(body.package_code ?? '');
    if (!packageCode) throw new BadRequestException('package_code is required');

    return this.database.transaction(async (client) => {
      const member = await client.query(
        `SELECT member_code FROM dailywell.members
         WHERE shop_code=$1 AND member_code=$2 AND is_deleted=FALSE`,
        [context.shopCode, memberCode],
      );
      if (!member.rows.length) throw new BadRequestException('Member not found');

      const pkg = await client.query(
        `SELECT package_code, total_credits, valid_days
         FROM dailywell.packages_master
         WHERE shop_code=$1 AND package_code=$2 AND is_deleted=FALSE`,
        [context.shopCode, packageCode],
      );
      if (!pkg.rows.length) throw new BadRequestException('Package not found');

      const credits = Number(pkg.rows[0].total_credits);
      const validDays = Number(pkg.rows[0].valid_days);
      const result: { rows: Array<Record<string, unknown>> } = await client.query(
        `INSERT INTO dailywell.member_packages
         (shop_code, member_code, package_code, remaining_credits, expires_at, status)
         VALUES ($1,$2,$3,$4,NOW()+($5::int * INTERVAL '1 day'),'ACTIVE')
         RETURNING *`,
        [context.shopCode, memberCode, packageCode, credits, validDays],
      );
      await this.audit(context, 'ASSIGN_MEMBER_PACKAGE', 'member_packages', String(result.rows[0].member_pkg_id), { packageCode, credits });
      return result.rows[0];
    });
  }

  async redeemPackage(context: AuthContext, memberCode: string, memberPkgId: number, orderCode?: string) {
    const branchCode = context.branchCode;
    if (branchCode === 'ALL') throw new BadRequestException('Select a branch');

    return this.database.transaction(async (client) => {
      const pkg = await client.query(
        `SELECT mp.member_pkg_id, mp.member_code, mp.remaining_credits, mp.expires_at,
                mp.status, pm.cross_branch_valid
         FROM dailywell.member_packages mp
         JOIN dailywell.packages_master pm ON pm.package_code=mp.package_code
         WHERE mp.shop_code=$1 AND mp.member_code=$2 AND mp.member_pkg_id=$3
           AND mp.is_deleted=FALSE
         FOR UPDATE`,
        [context.shopCode, memberCode, memberPkgId],
      );
      if (!pkg.rows.length) throw new BadRequestException('Member package not found');

      const row = pkg.rows[0] as Record<string, unknown>;
      const remaining = Number(row.remaining_credits);
      if (row.status !== 'ACTIVE' || remaining < 1) throw new BadRequestException('Package has no usable credits');
      if (row.expires_at && new Date(String(row.expires_at)).getTime() <= Date.now()) {
        throw new BadRequestException('Package is expired');
      }

      await client.query(
        `UPDATE dailywell.member_packages
         SET remaining_credits=remaining_credits-1,
             status=CASE WHEN remaining_credits-1=0 THEN 'USED_UP' ELSE status END,
             updated_at=NOW()
         WHERE member_pkg_id=$1`,
        [memberPkgId],
      );
      await client.query(
        `INSERT INTO dailywell.package_usage_logs
         (shop_code, branch_code, member_pkg_id, credits_used, order_code)
         VALUES ($1,$2,$3,1,$4)`,
        [context.shopCode, branchCode, memberPkgId, orderCode ?? null],
      );
      await this.audit(context, 'REDEEM_MEMBER_PACKAGE', 'package_usage_logs', String(memberPkgId), { orderCode, branchCode });
      return { memberCode, memberPkgId, branchCode, remainingCredits: remaining - 1 };
    });
  }

  private async audit(context: AuthContext, action: string, table: string, targetId: string, afterData: unknown) {
    await this.database.query(
      `INSERT INTO dailywell.audit_logs
       (shop_code, branch_code, actor_user_code, actor_role_code, action_type,
        target_table, target_id, after_data)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
      [context.shopCode, context.branchCode, context.userCode, context.role, action, table, targetId, JSON.stringify(afterData)],
    );
  }
}
