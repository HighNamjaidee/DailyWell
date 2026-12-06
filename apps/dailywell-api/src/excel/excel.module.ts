import { Module } from '@nestjs/common';
import { ExcelController } from './excel.controller.js';
import { ExcelService } from './excel.service.js';

@Module({ controllers: [ExcelController], providers: [ExcelService], exports: [ExcelService] })
export class ExcelModule {}
