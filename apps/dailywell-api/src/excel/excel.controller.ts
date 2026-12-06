import { Controller, Get, Post, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../common/jwt-auth.guard.js';
import { Roles } from '../common/rbac.decorator.js';
import { RolesGuard } from '../common/rbac.guard.js';
import { ExcelService } from './excel.service.js';
import type { UploadedExcelFile } from './excel.service.js';

@UseGuards(JwtAuthGuard)
@Controller('excel')
export class ExcelController {
  constructor(private readonly excel: ExcelService) {}

  @Post('import')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  importFile(@Req() request: any, @UploadedFile() file: UploadedExcelFile) {
    return this.excel.importFile(request.user, file);
  }

  @Get('export')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  async exportFile(@Req() request: any, @Res({ passthrough: true }) response: any) {
    const buffer = await this.excel.exportWorkbook(request.user);
    response.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    response.setHeader('Content-Disposition', 'attachment; filename="dailywell-export.xlsx"');
    return buffer;
  }

  @Get('jobs')
  @UseGuards(RolesGuard)
  @Roles('OWNER', 'MANAGER', 'SUPER_ADMIN')
  listJobs(@Req() request: any) {
    return this.excel.listJobs(request.user);
  }
}
