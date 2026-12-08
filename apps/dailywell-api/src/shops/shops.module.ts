import { Module } from '@nestjs/common';
import { ShopAdminController, ShopProfileController } from './shop-profile.controller.js';
import { ShopProfileService } from './shop-profile.service.js';

@Module({ controllers: [ShopProfileController, ShopAdminController], providers: [ShopProfileService] })
export class ShopsModule {}