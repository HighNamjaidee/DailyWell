import { Body, Controller, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/jwt-auth.guard.js';
import { Roles } from '../common/rbac.decorator.js';
import { RolesGuard } from '../common/rbac.guard.js';
import { PrintingService } from './printing.service.js';

@UseGuards(JwtAuthGuard)
@Controller('print')
export class PrintingController {
  constructor(private readonly printing: PrintingService) {}

  @Post('jobs')
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN', 'OWNER', 'MANAGER', 'CASHIER')
  enqueue(@Req() request: any, @Body() body: Record<string, unknown>) {
    return this.printing.enqueue(request.user, body);
  }

  @Get('jobs')
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN', 'OWNER', 'MANAGER', 'CASHIER')
  list(@Req() request: any, @Query('branch_code') branchCode?: string) {
    return this.printing.list(request.user, branchCode);
  }
}
