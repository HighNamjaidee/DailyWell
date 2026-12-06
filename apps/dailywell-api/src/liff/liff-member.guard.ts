import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { LineIdentityService } from './line-identity.service.js';

@Injectable()
export class LiffMemberGuard implements CanActivate {
  constructor(private readonly identity: LineIdentityService, private readonly database: DatabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authorization = request.headers.authorization;
    const match = typeof authorization === 'string' ? /^Bearer\s+(\S+)$/i.exec(authorization) : null;
    if (!match) throw new UnauthorizedException('LINE ID token is required');
    const shopCode = request.query.shop_code || 'SHP-DAILYWELL';
    if (typeof shopCode !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(shopCode)) throw new ForbiddenException('Invalid shop');
    const profile = await this.identity.verify(match[1]);
    const result = await this.database.query(
      `SELECT member_code FROM dailywell.members
       WHERE shop_code=$1 AND line_user_id=$2 AND is_deleted=FALSE`,
      [shopCode, profile.userId],
    );
    if (result.rows.length !== 1) throw new ForbiddenException('LINE account is not linked to one member');
    const memberCode = String(result.rows[0].member_code);
    const requested = request.query.member_code ?? request.body?.member_code;
    if (requested !== undefined && requested !== memberCode) throw new ForbiddenException('Member access denied');
    request.liffMember = { shopCode, memberCode };
    return true;
  }
}