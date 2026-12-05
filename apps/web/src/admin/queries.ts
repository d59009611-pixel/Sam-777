import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { AdminProductDto, CategoryDto, DashboardDto, OrderDto, OrderStatus, Paginated, ProductStatus, StockRowDto } from '@sam777/shared';
import { api } from '../shared/api/client';

export const keys = {
  dashboard: ['admin', 'dashboard'] as const,
  products: ['admin', 'products'] as const,
  categories: ['admin', 'categories'] as const,
  orders: ['admin', 'orders'] as const,
  stock: ['admin', 'stock'] as const,
};
/** Всё, что зависит от товаров/склада/заказов, — для инвалидации после изменений. */
export const ALL_ADMIN = ['admin'] as const;

export const useDashboard = () => useQuery({ queryKey: keys.dashboard, queryFn: () => api<DashboardDto>('/admin/dashboard'), refetchInterval: 60_000 });

export interface ProductFilter { q?: string; categoryId?: number; status?: ProductStatus; limit: number }
export const useAdminProducts = (f: ProductFilter) => useQuery({
  queryKey: [...keys.products, f],
  queryFn: () => {
    const p = new URLSearchParams({ limit: String(f.limit) });
    if (f.q) p.set('q', f.q);
    if (f.categoryId) p.set('categoryId', String(f.categoryId));
    if (f.status) p.set('status', f.status);
    return api<Paginated<AdminProductDto>>(`/admin/products?${p}`);
  },
  placeholderData: keepPreviousData,
});
export const useAdminCategories = () => useQuery({ queryKey: keys.categories, queryFn: () => api<CategoryDto[]>('/admin/categories') });
export const useAdminOrders = (status: OrderStatus | '', limit: number) => useQuery({
  queryKey: [...keys.orders, status, limit],
  queryFn: () => api<Paginated<OrderDto>>(`/admin/orders?limit=${limit}${status ? `&status=${status}` : ''}`),
  placeholderData: keepPreviousData,
});
export const useStock = () => useQuery({ queryKey: keys.stock, queryFn: () => api<StockRowDto[]>('/admin/stock') });
