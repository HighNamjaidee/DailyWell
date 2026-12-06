import { Body, Controller, Get, Post, Put, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/jwt-auth.guard.js';
import { OwnerOnlyGuard } from '../common/owner-only.guard.js';
import { Roles } from '../common/rbac.decorator.js';
import { RolesGuard } from '../common/rbac.guard.js';
import { ThemesService } from './themes.service.js';

@UseGuards(JwtAuthGuard)
@Controller('themes')
export class ThemesController {
  constructor(private readonly themes: ThemesService) {}

  @Get('system-default')
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN')
  systemDefault() {
    return this.themes.systemDefault();
  }

  @Put('system-default')
  @UseGuards(RolesGuard)
  @Roles('__NO_ROLE__')
  updateSystemDefault(@Req() request: any, @Body() body: Record<string, unknown>) {
    return this.themes.updateSystemDefault(request.user, body);
  }

  @Get('active')
  active(@Req() request: any) {
    return this.themes.active(request.user);
  }

  @Get('presets')
  presets(@Req() request: any) {
    return this.themes.presets(request.user);
  }

  @Put('active')
  @UseGuards(OwnerOnlyGuard)
  putActive(@Req() request: any, @Body() body: Record<string, unknown>) {
    return this.themes.putActive(request.user, body);
  }

  @Post('presets')
  @UseGuards(OwnerOnlyGuard)
  createPreset(@Req() request: any, @Body() body: Record<string, unknown>) {
    return this.themes.createPreset(request.user, body);
  }

  @Post('reset-default')
  @UseGuards(OwnerOnlyGuard)
  reset(@Req() request: any) {
    return this.themes.reset(request.user);
  }
}
