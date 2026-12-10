import { Body, Controller, Get, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/jwt-auth.guard.js';
import { Roles } from '../common/rbac.decorator.js';
import { RolesGuard } from '../common/rbac.guard.js';
import { CatalogService } from './catalog.service.js';

@UseGuards(JwtAuthGuard)
@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('catalog/categories')
  listCategories(@Req() request: any) {
    return this.catalog.listCategories(request.user);
  }

  @Post('catalog/categories')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  createCategory(@Req() request: any, @Body() body: Record<string, unknown>) {
    return this.catalog.createCategory(request.user, body);
  }

  @Patch('catalog/categories/:categoryId')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  patchCategory(@Req() request: any, @Param('categoryId') categoryId: string, @Body() body: Record<string, unknown>) {
    return this.catalog.patchCategory(request.user, Number(categoryId), body);
  }

  @Get('catalog/tags')
  listTags(@Req() request: any) {
    return this.catalog.listTags(request.user);
  }

  @Post('catalog/tags')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  createTag(@Req() request: any, @Body() body: Record<string, unknown>) {
    return this.catalog.createTag(request.user, body);
  }

  @Patch('catalog/tags/:tagId')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  patchTag(@Req() request: any, @Param('tagId') tagId: string, @Body() body: Record<string, unknown>) {
    return this.catalog.patchTag(request.user, Number(tagId), body);
  }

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

  @Patch('ingredients/:ingredientId')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'SUPER_ADMIN')
  patchIngredient(@Req() request: any, @Param('ingredientId') ingredientId: string, @Body() body: Record<string, unknown>) {
    return this.catalog.patchIngredient(request.user, ingredientId, body);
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

  @Patch('menu-items/:menuId')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  patchMenu(
    @Req() request: any,
    @Param('menuId') menuId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.catalog.patchMenu(request.user, menuId, body);
  }

  @Get('menu-items/:menuId/bom')
  getBom(@Req() request: any, @Param('menuId') menuId: string) {
    return this.catalog.getBom(request.user, menuId);
  }

  @Put('menu-items/:menuId/bom')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'SUPER_ADMIN')
  putBom(
    @Req() request: any,
    @Param('menuId') menuId: string,
    @Body() body: { lines?: unknown[] },
  ) {
    return this.catalog.putBom(request.user, menuId, body.lines ?? []);
  }

  @Get('menu-items/:menuId/cost')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  getCost(@Req() request: any, @Param('menuId') menuId: string) {
    return this.catalog.calculateMenuCost(request.user, menuId);
  }
}
