import { Module } from '@nestjs/common';
import { ShopProfileController } from './shop-profile.controller.js';
import { ShopProfileService } from './shop-profile.service.js';

@Module({ controllers: [ShopProfileController], providers: [ShopProfileService] })
export class ShopsModule {}