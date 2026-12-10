import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/jwt-auth.guard.js';
import { Roles } from '../common/rbac.decorator.js';
import { RolesGuard } from '../common/rbac.guard.js';
import { ShopProfileService } from './shop-profile.service.js';

@UseGuards(JwtAuthGuard)
@Controller('shops')
export class ShopPaymentController {
  constructor(private readonly shops: ShopProfileService) {}

  @Get(':shopId/payment-settings')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  getPaymentSettings(@Req() request: any, @Param('shopId') shopId: string) {
    return this.shops.getPaymentSettings(request.user, shopId);
  }

  @Put(':shopId/payment-settings')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'SUPER_ADMIN')
  putPaymentSettings(@Req() request: any, @Param('shopId') shopId: string, @Body() body: Record<string, unknown>) {
    return this.shops.putPaymentSettings(request.user, shopId, body);
  }
}

@UseGuards(JwtAuthGuard)
@Controller('system/slip-verification')
export class SystemSlipVerificationController {
  constructor(private readonly shops: ShopProfileService) {}

  @Get('status')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'CASHIER', 'SUPER_ADMIN')
  status(@Req() request: any) {
    return this.shops.getSlipVerificationStatus(request.user);
  }

  @Get()
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN')
  get(@Req() request: any) {
    return this.shops.getSlipVerificationSettings(request.user);
  }

  @Put()
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN')
  put(@Req() request: any, @Body() body: Record<string, unknown>) {
    return this.shops.putSlipVerificationSettings(request.user, body);
  }
}

@UseGuards(JwtAuthGuard)
@Controller('tenants/current')
export class ShopProfileController {
  constructor(private readonly shops: ShopProfileService) {}

  @Get('branding')
  branding(@Req() request: any) { return this.shops.branding(request.user); }

  @Get('profile')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'SUPER_ADMIN')
  profile(@Req() request: any) { return this.shops.profile(request.user); }

  @Patch('profile')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'SUPER_ADMIN')
  update(@Req() request: any, @Body() body: Record<string, unknown>) { return this.shops.update(request.user, body); }
}

@UseGuards(JwtAuthGuard)
@Controller('tenants')
export class ShopAdminController {
  constructor(private readonly shops: ShopProfileService) {}

  @Get()
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN')
  list(@Req() request: any) { return this.shops.listTenants(request.user); }

  @Post()
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN')
  create(@Req() request: any, @Body() body: Record<string, unknown>) { return this.shops.createTenant(request.user, body); }

  @Get(':shopCode/branches')
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN')
  branches(@Req() request: any, @Param('shopCode') shopCode: string) { return this.shops.listTenantBranches(request.user, shopCode); }

  @Patch(':shopCode')
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN')
  update(@Req() request: any, @Param('shopCode') shopCode: string, @Body() body: Record<string, unknown>) { return this.shops.updateTenant(request.user, shopCode, body); }

  @Delete(':shopCode')
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN')
  delete(@Req() request: any, @Param('shopCode') shopCode: string) { return this.shops.deleteTenant(request.user, shopCode); }

  @Post(':shopCode/branches/:branchCode/transfer')
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN')
  transferBranch(@Req() request: any, @Param('shopCode') targetShopCode: string, @Param('branchCode') branchCode: string, @Body() body?: { confirm_delete_source?: boolean }) { return this.shops.transferBranch(request.user, targetShopCode, branchCode, body?.confirm_delete_source === true); }
}