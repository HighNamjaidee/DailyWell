import { BadRequestException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';

interface AuthContext { userCode: string; shopCode: string; role: string; branchCode: string }

@Injectable()
export class LoyaltyService {
  constructor(private readonly database: DatabaseService) {}

  async lookup(context: AuthContext, phone: string) {
    if (!phone) throw new BadRequestException('phone is required');
    const result = await this.database.query(
      `SELECT member_id, shop_code, full_name, phone, line_user_id,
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

    return this.database.transaction(async (client) => {
      const result = await client.query(
        `INSERT INTO dailywell.members
         (shop_code, full_name, phone, line_user_id, tier_code,
          points_balance, total_spend_thb)
         VALUES ($1,$2,$3,NULL,$4,20,0)
         RETURNING *`,
        [context.shopCode, body.full_name, body.phone, body.tier_code ?? 'MEMBER'],
      );
      const member = result.rows[0] as Record<string, unknown>;
      await client.query(
        `INSERT INTO dailywell.point_ledger
         (shop_code, branch_code, member_id, entry_type, points_delta,
          promo_cost_thb, note)
         VALUES ($1,$2,$3,'EARN',20,0,'POS member welcome points')`,
        [context.shopCode, context.branchCode === 'ALL' ? null : context.branchCode, member.member_id],
      );
      await client.query(
        `INSERT INTO dailywell.audit_logs
         (shop_code, branch_code, actor_user_code, actor_role_code, action_type,
          target_table, target_id, after_data)
         VALUES ($1,$2,$3,$4,'CREATE_MEMBER','members',$5,$6::jsonb)`,
        [context.shopCode, context.branchCode, context.userCode, context.role, String(member.member_id), JSON.stringify(body)],
      );
      return member;
    });
  }

  async redeemPoints(context: AuthContext, memberId: string, points: number, referenceCode?: string) {
    if (!Number.isInteger(points) || points <= 0) throw new BadRequestException('points must be a positive integer');
    if (!/^[1-9][0-9]*$/.test(memberId)) throw new BadRequestException('Invalid member_id');

    return this.database.transaction(async (client) => {
      const member = await client.query(
        `SELECT member_id, points_balance FROM dailywell.members
         WHERE shop_code=$1 AND member_id=$2 AND is_deleted=FALSE
         FOR UPDATE`,
        [context.shopCode, memberId],
      );
      if (!member.rows.length) throw new BadRequestException('Member not found');

      const balance = Number(member.rows[0].points_balance);
      if (balance < points) throw new BadRequestException('Insufficient points');

      await client.query(
        `UPDATE dailywell.members
         SET points_balance=points_balance-$1, updated_at=NOW()
         WHERE shop_code=$2 AND member_id=$3`,
        [points, context.shopCode, memberId],
      );
      await client.query(
        `INSERT INTO dailywell.point_ledger
         (shop_code, branch_code, member_id, entry_type, points_delta,
          promo_cost_thb, reference_code, note)
         VALUES ($1,$2,$3,'REDEEM',$4,0,$5,$6)`,
        [context.shopCode, context.branchCode === 'ALL' ? null : context.branchCode,
          memberId, -points, referenceCode ?? null, 'Point redemption'],
      );
      await this.audit(context, 'REDEEM_MEMBER_POINTS', 'point_ledger', memberId, { points, referenceCode });
      return { memberId, pointsRedeemed: points, pointsBalance: balance - points };
    });
  }

  async listPackages(context: AuthContext) {
    const result = await this.database.query(
      `SELECT * FROM dailywell.packages_master
       WHERE shop_code=$1 AND is_deleted=FALSE
       ORDER BY package_id`,
      [context.shopCode],
    );
    return result.rows;
  }

  async assignPackage(context: AuthContext, memberId: string, body: Record<string, unknown>) {
    const packageId = String(body.package_id ?? '');
    if (!/^[1-9][0-9]*$/.test(memberId)) throw new BadRequestException('Invalid member_id');
    if (!/^[1-9][0-9]*$/.test(packageId)) throw new BadRequestException('Valid package_id is required');

    return this.database.transaction(async (client) => {
      const member = await client.query(
        `SELECT member_id FROM dailywell.members
         WHERE shop_code=$1 AND member_id=$2 AND is_deleted=FALSE`,
        [context.shopCode, memberId],
      );
      if (!member.rows.length) throw new BadRequestException('Member not found');

      const pkg = await client.query(
        `SELECT package_id, total_credits, valid_days
         FROM dailywell.packages_master
         WHERE shop_code=$1 AND package_id=$2 AND is_deleted=FALSE`,
        [context.shopCode, packageId],
      );
      if (!pkg.rows.length) throw new BadRequestException('Package not found');

      const credits = Number(pkg.rows[0].total_credits);
      const validDays = Number(pkg.rows[0].valid_days);
      const result: { rows: Array<Record<string, unknown>> } = await client.query(
        `INSERT INTO dailywell.member_packages
         (shop_code, member_id, package_id, remaining_credits, expires_at, status)
         VALUES ($1,$2,$3,$4,NOW()+($5::int * INTERVAL '1 day'),'ACTIVE')
         RETURNING *`,
        [context.shopCode, memberId, packageId, credits, validDays],
      );
      await this.audit(context, 'ASSIGN_MEMBER_PACKAGE', 'member_packages', String(result.rows[0].member_pkg_id), { packageId, credits });
      return result.rows[0];
    });
  }

  async redeemPackage(context: AuthContext, memberId: string, memberPkgId: number, orderCode?: string) {
    const branchCode = context.branchCode;
    if (branchCode === 'ALL') throw new BadRequestException('Select a branch');
    if (!/^[1-9][0-9]*$/.test(memberId)) throw new BadRequestException('Invalid member_id');

    return this.database.transaction(async (client) => {
      const pkg = await client.query(
        `SELECT mp.member_pkg_id, mp.member_id, mp.remaining_credits, mp.expires_at,
                mp.status, pm.cross_branch_valid
         FROM dailywell.member_packages mp
         JOIN dailywell.packages_master pm ON pm.package_id=mp.package_id
         WHERE mp.shop_code=$1 AND mp.member_id=$2 AND mp.member_pkg_id=$3
           AND mp.is_deleted=FALSE
         FOR UPDATE`,
        [context.shopCode, memberId, memberPkgId],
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
      return { memberId, memberPkgId, branchCode, remainingCredits: remaining - 1 };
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
