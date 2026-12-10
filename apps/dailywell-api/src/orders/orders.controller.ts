import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/jwt-auth.guard.js';
import { Roles } from '../common/rbac.decorator.js';
import { RolesGuard } from '../common/rbac.guard.js';
import { OrdersService } from './orders.service.js';

@UseGuards(JwtAuthGuard)
@Controller()
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post('order-reviews')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'CASHIER', 'SUPER_ADMIN')
  createReview(@Req() request: any, @Body() body: Record<string, unknown>) {
    return this.orders.createReview(request.user, body);
  }

  @Patch('order-reviews/:reviewId/items/:itemId')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'CASHIER', 'SUPER_ADMIN')
  patchReviewItem(
    @Req() request: any,
    @Param('reviewId') reviewId: string,
    @Param('itemId') itemId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.orders.patchReviewItem(request.user, Number(reviewId), Number(itemId), body);
  }

  @Post('order-reviews/:reviewId/confirm')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'CASHIER', 'SUPER_ADMIN')
  confirmReview(@Req() request: any, @Param('reviewId') reviewId: string) {
    return this.orders.confirmReview(request.user, Number(reviewId));
  }

  @Post('pos/orders')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'CASHIER', 'SUPER_ADMIN')
  createPosOrder(@Req() request: any, @Body() body: Record<string, unknown>) {
    return this.orders.createPosOrder(request.user, body);
  }

  @Post('pos/verify-slip')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'CASHIER', 'SUPER_ADMIN')
  verifySlip(@Req() request: any, @Body() body: Record<string, unknown>) {
    return this.orders.verifySlip(request.user, body);
  }

  @Post('pos/shifts/open')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'CASHIER')
  openShift(@Req() request: any, @Body() body: Record<string, unknown>) {
    return this.orders.openShift(request.user, body);
  }

  @Get('pos/shifts/current')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'CASHIER')
  currentShift(@Req() request: any) {
    return this.orders.currentShift(request.user);
  }

  @Post('pos/shifts/close')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'CASHIER')
  closeShift(
    @Req() request: any,
    @Body() body: { shift_id: number; closing_cash_thb?: number },
  ) {
    return this.orders.closeShift(request.user, Number(body.shift_id), body.closing_cash_thb);
  }

  @Get('pos/shifts/:shiftId/z-report')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'CASHIER', 'SUPER_ADMIN')
  getZReport(@Req() request: any, @Param('shiftId') shiftId: string) {
    return this.orders.getZReport(request.user, Number(shiftId));
  }

  @Post('pos/orders/:orderId/transfer-alert')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'CASHIER', 'SUPER_ADMIN')
  transferAlertForOrder(
    @Req() request: any,
    @Param('orderId') orderId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.orders.transferAlert(request.user, body, Number(orderId));
  }

  @Get('payments/transfer-alerts')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'CASHIER', 'SUPER_ADMIN')
  getTransferAlerts(@Req() request: any, @Query('branch_code') branchCode?: string) {
    return this.orders.getTransferAlerts(request.user, branchCode);
  }

  @Delete('payments/transfer-alerts')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  clearTransferAlerts(@Req() request: any) {
    return this.orders.clearTransferAlerts(request.user);
  }

  @Get('orders/confirmed/export')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'CASHIER', 'SUPER_ADMIN')
  async exportConfirmedOrders(
    @Req() request: any,
    @Query('branch_code') branchCode: string | undefined,
    @Res({ passthrough: true }) response: any,
  ) {
    const csv = await this.orders.exportConfirmedCsv(request.user, branchCode);
    const branch = branchCode || 'ALL';
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', `attachment; filename="confirmed_orders_${branch}_${date}.csv"`);
    return csv;
  }

  @Get('orders/confirmed')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'CASHIER', 'SUPER_ADMIN')
  confirmed(@Req() request: any, @Query('branch_code') branchCode?: string) {
    return this.orders.recentConfirmedOrders(request.user, branchCode);
  }

  @Get('kitchen/orders')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'KITCHEN_PREP', 'SUPER_ADMIN')
  kitchenOrders(@Req() request: any, @Query('branch_code') branchCode?: string) {
    return this.orders.kitchenOrders(request.user, branchCode);
  }

  @Patch('kitchen/orders/:orderId')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  updateKitchenOrder(@Req() request: any, @Param('orderId') orderId: string, @Body() body: { expected_status?: string; status?: string }) {
    return this.orders.updateKitchenOrder(request.user, Number(orderId), body.expected_status, body.status);
  }

  @Post('pos/orders/:orderId/void')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  voidOrder(
    @Req() request: any,
    @Param('orderId') orderId: string,
    @Body() body: { reason?: string },
  ) {
    return this.orders.voidOrder(request.user, Number(orderId), body.reason);
  }
}
