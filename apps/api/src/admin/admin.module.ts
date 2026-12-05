import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module';
import { AdminProductsService } from './admin-products.service';
import { DashboardService } from './dashboard.service';
import {
  AdminAuditController, AdminCategoriesController, AdminDashboardController, AdminOrdersController, AdminProductsController, AdminStockController,
} from './admin.controllers';

@Module({
  imports: [OrdersModule],
  controllers: [AdminDashboardController, AdminProductsController, AdminCategoriesController, AdminOrdersController, AdminStockController, AdminAuditController],
  providers: [DashboardService, AdminProductsService],
})
export class AdminModule {}
