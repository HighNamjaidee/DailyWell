import { Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/jwt-auth.guard.js';
import { Roles } from '../common/rbac.decorator.js';
import { RolesGuard } from '../common/rbac.guard.js';
import { PurgeService } from './purge.service.js';

@UseGuards(JwtAuthGuard)
@Controller('tenants/current')
export class LifecycleController {
  constructor(private readonly purge: PurgeService) {}

  @Get('purge-status')
  getStatus(@Req() request: any) {
    return this.purge.status(request.user);
  }

  @Post('purge-warnings/dispatch')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'SUPER_ADMIN')
  dispatch(@Req() request: any) {
    return this.purge.dispatchWarnings(request.user);
  }
}
