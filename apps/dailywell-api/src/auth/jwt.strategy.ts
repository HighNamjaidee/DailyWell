import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { DatabaseService } from '../database/database.service.js';

interface JwtPayload {
  iat?: number;
  sub: string;
  shopCode: string;
  branchCode: string;
  role: string;
  roleView?: boolean;
  type?: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly database: DatabaseService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
    });
  }

  async validate(payload: JwtPayload) {
    if (payload.type && payload.type !== 'access') throw new UnauthorizedException('Invalid access token');
    const result = await this.database.query<{
      user_code: string;
      shop_code: string;
      branch_scope: string;
      role_code: string;
      is_active: boolean;
      force_logout_at: string | null;
    }>(
      `SELECT user_code, shop_code, branch_scope, role_code, is_active, force_logout_at
       FROM dailywell.users
       WHERE user_code = $1 AND is_deleted = FALSE`,
      [payload.sub],
    );

    const user = result.rows[0];
    if (!user || !user.is_active) throw new UnauthorizedException();
    if (payload.roleView) {
      if (user.role_code !== 'SUPER_ADMIN' ||
          !['OWNER', 'MANAGER', 'CASHIER', 'KITCHEN_PREP'].includes(payload.role) ||
          (payload.role !== 'OWNER' && payload.branchCode === 'ALL')) {
        throw new UnauthorizedException('Invalid role simulation');
      }
    }
    if (!payload.branchCode) throw new UnauthorizedException('Invalid session scope');
    if (payload.roleView) {
      const tenant = await this.database.query(
        `SELECT shop_code FROM dailywell.tenants
         WHERE shop_code=$1 AND plan_code='PLN-BHOUSE-ALL' AND is_deleted=FALSE
           AND status IN ('ACTIVE','TRIAL')`,
        [payload.shopCode],
      );
      if (!tenant.rows.length) throw new UnauthorizedException('Invalid selected shop');
    } else if (user.role_code === 'SUPER_ADMIN' && payload.role === 'SUPER_ADMIN') {
      const tenant = await this.database.query(
        `SELECT shop_code FROM dailywell.tenants
         WHERE shop_code=$1 AND plan_code='PLN-BHOUSE-ALL' AND is_deleted=FALSE
           AND status IN ('ACTIVE','TRIAL')`,
        [payload.shopCode],
      );
      if (!tenant.rows.length) throw new UnauthorizedException('Invalid selected shop');
    } else if (payload.shopCode !== user.shop_code ||
        (user.branch_scope !== 'ALL' && payload.branchCode !== user.branch_scope)) {
      throw new UnauthorizedException('Invalid session scope');
    }
    if (user.force_logout_at && (!payload.iat || Date.parse(user.force_logout_at) / 1000 > payload.iat)) {
      throw new UnauthorizedException('Session was revoked');
    }
    if (payload.branchCode !== 'ALL') {
      const branch = await this.database.query(
        `SELECT branch_code FROM dailywell.branches
         WHERE shop_code=$1 AND branch_code=$2 AND is_deleted=FALSE`,
        [payload.shopCode, payload.branchCode],
      );
      if (!branch.rows.length) throw new UnauthorizedException('Invalid session branch');
    }

    return {
      userCode: user.user_code,
      shopCode: payload.roleView || (user.role_code === 'SUPER_ADMIN' && payload.role === 'SUPER_ADMIN') ? payload.shopCode : user.shop_code,
      branchCode: payload.branchCode,
      branchScope: user.branch_scope,
      role: payload.roleView ? payload.role : user.role_code,
      actualRole: user.role_code,
      isRoleView: payload.roleView === true,
    };
  }
}
