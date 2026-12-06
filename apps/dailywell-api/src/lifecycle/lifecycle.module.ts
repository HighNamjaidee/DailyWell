import { Module } from '@nestjs/common';
import { LifecycleController } from './lifecycle.controller.js';
import { PurgeService } from './purge.service.js';

@Module({ controllers: [LifecycleController], providers: [PurgeService], exports: [PurgeService] })
export class LifecycleModule {}
