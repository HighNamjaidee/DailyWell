import { Body, Controller, Get, Param, Patch, Post, Put, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../common/jwt-auth.guard.js';
import { Roles } from '../common/rbac.decorator.js';
import { RolesGuard } from '../common/rbac.guard.js';
import { BranchesService } from './branches.service.js';

@UseGuards(JwtAuthGuard)
@Controller('branches')
export class BranchesController {
  constructor(private readonly branches: BranchesService) {}

  @Get()
  list(@Req() request: any) {
    return this.branches.list(request.user);
  }

  @Patch(':branchId')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'SUPER_ADMIN')
  patch(@Req() request: any, @Param('branchId') branchId: string, @Body() body: Record<string, unknown>) {
    return this.branches.patch(request.user, branchId, body);
  }

  @Get(':branchId/payment-accounts')
  getPaymentAccounts(@Req() request: any, @Param('branchId') branchId: string) {
    return this.branches.getPaymentAccounts(request.user, branchId);
  }

  @Put(':branchId/payment-accounts')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'SUPER_ADMIN')
  putPaymentAccounts(
    @Req() request: any,
    @Param('branchId') branchId: string,
    @Body() body: { accounts?: unknown[] },
  ) {
    return this.branches.putPaymentAccounts(request.user, branchId, body.accounts ?? []);
  }

  @Post(':branchId/payment-accounts/qr-upload')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'SUPER_ADMIN')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  uploadQr(
    @Req() request: any,
    @Param('branchId') branchId: string,
    @UploadedFile() file: { buffer: Buffer; originalname: string; mimetype: string },
  ) {
    return this.branches.uploadQr(request.user, branchId, file);
  }

}
