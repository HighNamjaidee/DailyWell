import { Body, Controller, Get, Put, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/jwt-auth.guard.js';
import { Roles } from '../common/rbac.decorator.js';
import { RolesGuard } from '../common/rbac.guard.js';
import { BranchesService } from './branches.service.js';

@UseGuards(JwtAuthGuard)
@Controller('seasonality')
export class SeasonalityController {
  constructor(private readonly branches: BranchesService) {}

  @Get()
  get(@Req() request: any) {
    return this.branches.getSeasonality(request.user);
  }

  @Put('bulk')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'SUPER_ADMIN')
  put(@Req() request: any, @Body() body: { rows?: unknown[] }) {
    return this.branches.putSeasonality(request.user, body.rows ?? []);
  }
}
