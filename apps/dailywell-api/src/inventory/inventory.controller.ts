import { Body, Controller, Get, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/jwt-auth.guard.js';
import { Roles } from '../common/rbac.decorator.js';
import { RolesGuard } from '../common/rbac.guard.js';
import { InventoryService } from './inventory.service.js';

@UseGuards(JwtAuthGuard)
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get()
  list(@Req() request: any, @Query('branch_code') branchCode?: string) {
    return this.inventory.list(request.user, branchCode);
  }

  @Patch('settings')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  updateSettings(@Req() request: any, @Body() body: Record<string, unknown>) {
    return this.inventory.updateSettings(request.user, body);
  }

  @Post('movements')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'KITCHEN_PREP', 'SUPER_ADMIN')
  movement(@Req() request: any, @Body() body: Record<string, unknown>) {
    return this.inventory.movement(request.user, body);
  }

  @Post('transfers')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  transfer(@Req() request: any, @Body() body: Record<string, unknown>) {
    return this.inventory.transfer(request.user, body);
  }
}
