import { Body, Controller, Get, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/jwt-auth.guard.js';
import { Roles } from '../common/rbac.decorator.js';
import { RolesGuard } from '../common/rbac.guard.js';
import { DeliveryService } from './delivery.service.js';

@UseGuards(JwtAuthGuard)
@Controller('delivery')
export class DeliveryController {
  constructor(private readonly delivery: DeliveryService) {}

  @Get('platform-fees')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  listFees(@Req() request: any) {
    return this.delivery.listFees(request.user);
  }

  @Put('platform-fees')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'SUPER_ADMIN')
  putFees(@Req() request: any, @Body() body: { rows?: unknown[] }) {
    return this.delivery.putFees(request.user, body.rows ?? []);
  }

  @Get('orders')
  list(@Req() request: any, @Query('branch_code') branchCode?: string) {
    return this.delivery.list(request.user, branchCode);
  }

  @Post('orders')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'CASHIER', 'SUPER_ADMIN')
  create(@Req() request: any, @Body() body: Record<string, unknown>) {
    return this.delivery.create(request.user, body);
  }

  @Patch('orders/:orderId/settlement')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  settle(
    @Req() request: any,
    @Param('orderId') orderId: string,
    @Body() body: { settlement_status: string },
  ) {
    return this.delivery.settle(request.user, Number(orderId), body.settlement_status);
  }
}
