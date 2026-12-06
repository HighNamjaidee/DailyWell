import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DatabaseService } from '../database/database.service.js';
import { LineIdentityService } from './line-identity.service.js';

interface StaffContext { userCode: string; shopCode: string; branchCode: string; role: string }
interface LinkClaims { sub: string; shopCode: string; type: string }

@Injectable()
export class LiffLinkService {
  constructor(
    private readonly database: DatabaseService,
    private readonly identity: LineIdentityService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async requestLink(body: { shop_code?: unknown; id_token?: unknown }) {
    if (typeof body?.shop_code !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(body.shop_code)) {
      throw new BadRequestException('Invalid shop');
    }
    const identity = await this.identity.verify(body.id_token);
    const shop = await this.database.query('SELECT shop_code FROM dailywell.tenants WHERE shop_code=$1 AND is_deleted=FALSE', [body.shop_code]);
    if (!shop.rows.length) throw new BadRequestException('Shop not found');
    const existing = await this.database.query(
      'SELECT member_code FROM dailywell.members WHERE shop_code=$1 AND line_user_id=$2 AND is_deleted=FALSE',
      [body.shop_code, identity.userId],
    );
    if (existing.rows.length) throw new ConflictException('LINE account is already linked');
    const linkToken = await this.jwt.signAsync(
      { sub: identity.userId, shopCode: body.shop_code, type: 'liff-link' },
      { secret: this.config.getOrThrow<string>('JWT_SECRET'), expiresIn: 300, issuer: 'dailywell', audience: 'member-link', algorithm: 'HS256' },
    );
    return { link_token: linkToken, expires_in: 300 };
  }

  async approveLink(context: StaffContext, body: { member_code?: unknown; link_token?: unknown; identity_confirmed?: unknown }) {
    if (body?.identity_confirmed !== true || typeof body.member_code !== 'string' ||
        !/^[A-Za-z0-9_-]{1,40}$/.test(body.member_code) || typeof body.link_token !== 'string' || body.link_token.length > 2048) {
      throw new BadRequestException('Member, link token and identity confirmation are required');
    }
    let claims: LinkClaims;
    try {
      claims = await this.jwt.verifyAsync<LinkClaims>(body.link_token, {
        secret: this.config.getOrThrow<string>('JWT_SECRET'), issuer: 'dailywell', audience: 'member-link', algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired link token');
    }
    if (claims.type !== 'liff-link' || claims.shopCode !== context.shopCode || !/^U[0-9a-f]{32}$/i.test(claims.sub)) {
      throw new UnauthorizedException('Invalid link token scope');
    }

    return this.database.transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [context.shopCode]);
      const member = await client.query(
        'SELECT member_code, line_user_id FROM dailywell.members WHERE shop_code=$1 AND member_code=$2 AND is_deleted=FALSE FOR UPDATE',
        [context.shopCode, body.member_code],
      );
      if (!member.rows.length) throw new BadRequestException('Member not found');
      if (member.rows[0].line_user_id) throw new ConflictException('Member is already linked');
      const existing = await client.query(
        'SELECT member_code FROM dailywell.members WHERE shop_code=$1 AND line_user_id=$2 AND is_deleted=FALSE FOR UPDATE',
        [context.shopCode, claims.sub],
      );
      if (existing.rows.length) throw new ConflictException('LINE account is already linked');
      await client.query(
        'UPDATE dailywell.members SET line_user_id=$1, updated_at=NOW() WHERE shop_code=$2 AND member_code=$3',
        [claims.sub, context.shopCode, body.member_code],
      );
      await client.query(
        `INSERT INTO dailywell.audit_logs
         (shop_code, branch_code, actor_user_code, actor_role_code, action_type, target_table, target_id, after_data)
         VALUES ($1,$2,$3,$4,'LINK_LINE_MEMBER','members',$5,$6::jsonb)`,
        [context.shopCode, context.branchCode, context.userCode, context.role, body.member_code,
          JSON.stringify({ identity_confirmed: true })],
      );
      return { linked: true, member_code: body.member_code };
    });
  }
}