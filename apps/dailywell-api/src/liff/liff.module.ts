import { Module } from '@nestjs/common';
import { LiffController } from './liff.controller.js';
import { LiffService } from './liff.service.js';
import { LineIdentityService } from './line-identity.service.js';
import { LiffMemberGuard } from './liff-member.guard.js';
import { PromosModule } from '../promos/promos.module.js';
import { JwtService } from '@nestjs/jwt';
import { LiffLinkService } from './liff-link.service.js';

@Module({ imports: [PromosModule], controllers: [LiffController], providers: [LiffService, LineIdentityService, LiffMemberGuard, LiffLinkService, JwtService], exports: [LiffService] })
export class LiffModule {}
