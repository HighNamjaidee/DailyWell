import { Body, Controller, Get, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/jwt-auth.guard.js';
import { Roles } from '../common/rbac.decorator.js';
import { RolesGuard } from '../common/rbac.guard.js';
import { CatalogService } from './catalog.service.js';

@UseGuards(JwtAuthGuard)
@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('ingredients')
  listIngredients(@Req() request: any) {
    return this.catalog.listIngredients(request.user);
  }

  @Post('ingredients')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'SUPER_ADMIN')
  createIngredient(@Req() request: any, @Body() body: Record<string, unknown>) {
    return this.catalog.createIngredient(request.user, body);
  }

  @Patch('ingredients/:itemCode')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'SUPER_ADMIN')
  patchIngredient(@Req() request: any, @Param('itemCode') itemCode: string, @Body() body: Record<string, unknown>) {
    return this.catalog.patchIngredient(request.user, itemCode, body);
  }

  @Get('menu-items')
  listMenus(@Req() request: any) {
    return this.catalog.listMenus(request.user);
  }

  @Post('menu-items')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  createMenu(@Req() request: any, @Body() body: Record<string, unknown>) {
    return this.catalog.createMenu(request.user, body);
  }

  @Patch('menu-items/:menuCode')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  patchMenu(
    @Req() request: any,
    @Param('menuCode') menuCode: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.catalog.patchMenu(request.user, menuCode, body);
  }

  @Get('menu-items/:menuCode/bom')
  getBom(@Req() request: any, @Param('menuCode') menuCode: string) {
    return this.catalog.getBom(request.user, menuCode);
  }

  @Put('menu-items/:menuCode/bom')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'SUPER_ADMIN')
  putBom(
    @Req() request: any,
    @Param('menuCode') menuCode: string,
    @Body() body: { lines?: unknown[] },
  ) {
    return this.catalog.putBom(request.user, menuCode, body.lines ?? []);
  }

  @Get('menu-items/:menuCode/cost')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  getCost(@Req() request: any, @Param('menuCode') menuCode: string) {
    return this.catalog.calculateMenuCost(request.user, menuCode);
  }
}
