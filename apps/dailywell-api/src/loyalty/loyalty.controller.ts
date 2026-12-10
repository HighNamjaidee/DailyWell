import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/jwt-auth.guard.js';
import { Roles } from '../common/rbac.decorator.js';
import { RolesGuard } from '../common/rbac.guard.js';
import { LoyaltyService } from './loyalty.service.js';

@UseGuards(JwtAuthGuard)
@Controller()
export class LoyaltyController {
  constructor(private readonly loyalty: LoyaltyService) {}

  @Get('members/lookup')
  lookup(@Req() request: any, @Query('phone') phone: string) {
    return this.loyalty.lookup(request.user, phone);
  }

  @Post('members')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'CASHIER', 'SUPER_ADMIN')
  createMember(@Req() request: any, @Body() body: Record<string, unknown>) {
    return this.loyalty.createMember(request.user, body);
  }

  @Post('members/:memberId/points/redeem')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'CASHIER', 'SUPER_ADMIN')
  redeemPoints(
    @Req() request: any,
    @Param('memberId') memberId: string,
    @Body() body: { points: number; reference_code?: string },
  ) {
    return this.loyalty.redeemPoints(request.user, memberId, body.points, body.reference_code);
  }

  @Get('packages')
  listPackages(@Req() request: any) {
    return this.loyalty.listPackages(request.user);
  }

  @Post('members/:memberId/packages')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  assignPackage(
    @Req() request: any,
    @Param('memberId') memberId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.loyalty.assignPackage(request.user, memberId, body);
  }

  @Post('members/:memberId/packages/:memberPkgId/redeem')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'CASHIER', 'SUPER_ADMIN')
  redeemPackage(
    @Req() request: any,
    @Param('memberId') memberId: string,
    @Param('memberPkgId') memberPkgId: string,
    @Body() body: { order_code?: string },
  ) {
    return this.loyalty.redeemPackage(request.user, memberId, Number(memberPkgId), body.order_code);
  }
}
