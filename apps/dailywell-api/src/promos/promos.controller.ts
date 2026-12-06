import { Body, Controller, Get, Patch, Param, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/jwt-auth.guard.js';
import { Roles } from '../common/rbac.decorator.js';
import { RolesGuard } from '../common/rbac.guard.js';
import { PromosService } from './promos.service.js';

@UseGuards(JwtAuthGuard)
@Controller('promo-packages')
export class PromosController {
  constructor(private readonly promos: PromosService) {}

  @Get()
  list(@Req() request: any) {
    return this.promos.list(request.user);
  }

  @Post()
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'SUPER_ADMIN')
  create(@Req() request: any, @Body() body: Record<string, unknown>) {
    return this.promos.create(request.user, body);
  }

  @Patch(':promoCode')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'SUPER_ADMIN')
  patch(
    @Req() request: any,
    @Param('promoCode') promoCode: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.promos.patch(request.user, promoCode, body);
  }

  @Post('evaluate')
  evaluate(@Req() request: any, @Body() body: { branch_code?: string; cart?: any[] }) {
    return this.promos.evaluate(request.user, body);
  }
}
