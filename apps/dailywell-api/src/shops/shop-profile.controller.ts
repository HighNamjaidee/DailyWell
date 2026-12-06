import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/jwt-auth.guard.js';
import { Roles } from '../common/rbac.decorator.js';
import { RolesGuard } from '../common/rbac.guard.js';
import { ShopProfileService } from './shop-profile.service.js';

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