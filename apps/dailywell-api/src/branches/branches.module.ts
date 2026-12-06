import { Module } from '@nestjs/common';
import { BranchesController } from './branches.controller.js';
import { BranchesService } from './branches.service.js';
import { SeasonalityController } from './seasonality.controller.js';

@Module({ controllers: [BranchesController, SeasonalityController], providers: [BranchesService], exports: [BranchesService] })
export class BranchesModule {}
