import { BadRequestException, Body, Controller, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import { LiffService } from './liff.service.js';
import { LineIdentityService } from './line-identity.service.js';
import { LiffMemberGuard } from './liff-member.guard.js';
import { LiffLinkService } from './liff-link.service.js';
import { JwtAuthGuard } from '../common/jwt-auth.guard.js';
import { RolesGuard } from '../common/rbac.guard.js';
import { Roles } from '../common/rbac.decorator.js';

@Controller('liff')
export class LiffController {
  constructor(private readonly liff: LiffService, private readonly identity: LineIdentityService, private readonly links: LiffLinkService) {}

  @Post('auth')
  async auth(
    @Query('shop_code') shopCode: string,
    @Body() body: Record<string, unknown>,
  ) {
    const profile = await this.identity.verify(body?.id_token);
    return this.liff.auth(shopCode || 'SHP-DAILYWELL', profile);
  }

  @Get('me')
  @UseGuards(LiffMemberGuard)
  me(@Req() request: any) {
    return this.liff.me({ shopCode: request.liffMember.shopCode }, request.liffMember.memberCode);
  }

  @Post('register')
  async register(@Body() body: {
    phone: string;
    shop_code?: string;
    id_token?: string;
  }) {
    if (!body || typeof body.shop_code !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(body.shop_code)) throw new BadRequestException('shop_code is required');
    const profile = await this.identity.verify(body.id_token);
    return this.liff.registerWithLine(body.shop_code, profile.userId, profile.displayName, body.phone);
  }

  @Post('link/request')
  requestLink(@Body() body: { shop_code?: unknown; id_token?: unknown }) {
    return this.links.requestLink(body);
  }

  @Post('link/approve')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  approveLink(@Req() request: any, @Body() body: { member_code?: unknown; link_token?: unknown; identity_confirmed?: unknown }) {
    return this.links.approveLink(request.user, body);
  }

  @Post('coupons/redeem')
  @UseGuards(LiffMemberGuard)
  redeemCoupon(
    @Req() request: any,
    @Query('branch_code') branchCode: string,
    @Body() body: { member_code: string; package_code: string },
  ) {
    return this.liff.redeemCoupon(
      { shopCode: request.liffMember.shopCode, branchCode },
      request.liffMember.memberCode,
      body?.package_code ?? '',
    );
  }

  @Get('storefront')
  storefront(
    @Query('shop_code') shopCode: string,
    @Query('branch_code') branchCode?: string,
  ) {
    return this.liff.storefront(shopCode || 'SHP-DAILYWELL', branchCode);
  }

  @Post('cart/preview')
  previewCart(@Body() body: unknown) {
    return this.liff.previewCart(body);
  }
}
