import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { validateEnv } from './config/env.validation.js';
import { DatabaseModule } from './database/database.module.js';
import { AuthModule } from './auth/auth.module.js';
import { BranchesModule } from './branches/branches.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { InventoryModule } from './inventory/inventory.module.js';
import { PromosModule } from './promos/promos.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { DeliveryModule } from './delivery/delivery.module.js';
import { LoyaltyModule } from './loyalty/loyalty.module.js';
import { ExcelModule } from './excel/excel.module.js';
import { LifecycleModule } from './lifecycle/lifecycle.module.js';
import { PrintingModule } from './printing/printing.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { ThemesModule } from './themes/themes.module.js';
import { LiffModule } from './liff/liff.module.js';
import { ShopsModule } from './shops/shops.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      cache: true,
    }),
    DatabaseModule,
    AuthModule,
    BranchesModule,
    CatalogModule,
    InventoryModule,
    PromosModule,
    OrdersModule,
    DeliveryModule,
    LoyaltyModule,
    ExcelModule,
    LifecycleModule,
    PrintingModule,
    ReportsModule,
    ThemesModule,
    LiffModule,
    ShopsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
