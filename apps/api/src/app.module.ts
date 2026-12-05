import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { CommonModule } from './common/common.module';
import { AuthModule } from './auth/auth.module';
import { CatalogController } from './catalog/catalog.controller';
import { CatalogService } from './catalog/catalog.service';
import { CatalogCache, CatalogCacheInvalidator } from './catalog/catalog-cache';
import { MediaModule } from './media/media.module';
import { PaymentsModule } from './payments/payments.module';
import { OrdersModule } from './orders/orders.module';
import { AdminModule } from './admin/admin.module';
import { HealthController } from './health.controller';
import { JwtAuthGuard, RateLimitGuard, RolesGuard } from './common/guards';
import { AllExceptionsFilter } from './common/exception.filter';

@Module({
  imports: [CommonModule, AuthModule, MediaModule, PaymentsModule, OrdersModule, AdminModule],
  controllers: [CatalogController, HealthController],
  providers: [
    CatalogService,
    CatalogCache,
    { provide: APP_INTERCEPTOR, useClass: CatalogCacheInvalidator },
    // порядок важен: лимиты → аутентификация (deny by default) → роли
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
