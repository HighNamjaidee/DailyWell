import { Module } from '@nestjs/common';
import { ShopAdminController, ShopPaymentController, ShopProfileController, SystemSlipVerificationController } from './shop-profile.controller.js';
import { ShopProfileService } from './shop-profile.service.js';

@Module({ controllers: [ShopProfileController, ShopAdminController, ShopPaymentController, SystemSlipVerificationController], providers: [ShopProfileService] })
export class ShopsModule {}