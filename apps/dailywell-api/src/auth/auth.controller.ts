import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/jwt-auth.guard.js';
import { Roles } from '../common/rbac.decorator.js';
import { RolesGuard } from '../common/rbac.guard.js';
import { AuthService } from './auth.service.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('login')
  login(@Body() body: { email?: string; password?: string }) {
    return this.auth.login(body.email ?? '', body.password ?? '');
  }

  @Post('google')
  googleLogin(@Body() body: { idToken?: string }) {
    return this.auth.googleLogin(body.idToken ?? '');
  }

  @Post('refresh')
  refresh(@Body() body: { refreshToken?: string }) {
    return this.auth.refresh(body.refreshToken ?? '');
  }

  @Get('permissions')
  @UseGuards(JwtAuthGuard)
  permissions(@Req() request: any) {
    return this.auth.permissions(request.user.role, request.user.shopCode);
  }

  @Get('selectable-shops')
  @UseGuards(JwtAuthGuard)
  selectableShops(@Req() request: any) {
    return this.auth.selectableShops(request.user.userCode, request.user.role);
  }

  @Post('switch-shop')
  @UseGuards(JwtAuthGuard)
  switchShop(@Req() request: any, @Body() body: { shopCode?: string }) {
    return this.auth.switchShop(request.user.userCode, request.user.role, body.shopCode ?? '');
  }

  @Post('switch-branch')
  @UseGuards(JwtAuthGuard)
  switchBranch(@Req() request: any, @Body() body: { branchCode?: string }) {
    return this.auth.switchBranch(
      request.user.userCode,
      request.user.shopCode,
      request.user.role,
      body.branchCode ?? '',
      request.user.actualRole,
      request.user.isRoleView,
      request.user.branchCode,
    );
  }

  @Post('unlock-pin')
  @UseGuards(JwtAuthGuard)
  unlockPin(@Req() request: any, @Body() body: { pin?: string }) {
    return this.auth.unlockPin(request.user.userCode, body.pin ?? '');
  }

  @Get('pos-operators')
  @UseGuards(JwtAuthGuard)
  posOperators(@Req() request: any) {
    return this.auth.posOperators(request.user);
  }

  @Post('pos-unlock')
  @UseGuards(JwtAuthGuard)
  posUnlock(@Req() request: any, @Body() body: { userCode?: string; pin?: string }) {
    return this.auth.unlockPos(request.user, body.userCode ?? '', body.pin ?? '');
  }

  @Post('role-view')
  @UseGuards(JwtAuthGuard)
  roleView(@Req() request: any, @Body() body: { pin?: string; role?: string }) {
    return this.auth.startRoleView(request.user, body.pin ?? '', body.role ?? '');
  }

  @Post('role-view/stop')
  @UseGuards(JwtAuthGuard)
  stopRoleView(@Req() request: any, @Body() body: { pin?: string }) {
    return this.auth.stopRoleView(request.user, body.pin ?? '');
  }

  @Post('users/:userCode/credentials')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  setCredentials(
    @Req() request: any,
    @Param('userCode') userCode: string,
    @Body() body: { password?: string; pin?: string },
  ) {
    return this.auth.setCredentials(
      {
        userCode: request.user.userCode,
        role: request.user.role,
        shopCode: request.user.shopCode,
        branchCode: request.user.branchCode,
      },
      userCode,
      body.password,
      body.pin,
    );
  }

  @Get('users')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  users(@Req() request: any) {
    return this.auth.listUsers(request.user);
  }

  @Post('users')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  createUser(@Req() request: any, @Body() body: Record<string, unknown>) {
    return this.auth.createUser(request.user, body);
  }

  @Patch('users/:userCode')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  updateUser(@Req() request: any, @Param('userCode') userCode: string, @Body() body: Record<string, unknown>) {
    return this.auth.updateUser(request.user, userCode, body);
  }
}
