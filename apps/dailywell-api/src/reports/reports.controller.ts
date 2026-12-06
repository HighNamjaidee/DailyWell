import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/jwt-auth.guard.js';
import { Roles } from '../common/rbac.decorator.js';
import { RolesGuard } from '../common/rbac.guard.js';
import { ReportsService } from './reports.service.js';

@UseGuards(JwtAuthGuard)
@Controller()
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('reports/daily-performance')
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN', 'OWNER', 'MANAGER')
  daily(@Req() request: any, @Query('branch_code') branchCode?: string) {
    return this.reports.dailyPerformance(request.user, branchCode);
  }

  @Get('reports/daily-dashboard')
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN', 'OWNER', 'MANAGER')
  dashboard(@Req() request: any, @Query('branch_code') branchCode?: string) {
    return this.reports.dailyDashboard(request.user, branchCode);
  }

  @Get('reports/financial-12m')
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN', 'OWNER')
  financial(@Req() request: any, @Query('branch_code') branchCode?: string) {
    return this.reports.financial12m(request.user, branchCode);
  }

  @Get('analytics/bep-summary')
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN', 'OWNER', 'MANAGER')
  bep(@Req() request: any, @Query('branch_code') branchCode?: string) {
    return this.reports.bepSummary(request.user, branchCode);
  }
}
