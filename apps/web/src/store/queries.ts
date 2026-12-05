import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { CategoryDto, OrderDto, Paginated, ProductDto, QuoteDto, Sort } from '@sam777/shared';
import { api } from '../shared/api/client';
import type { CartLine } from '../shared/lib/storage';

export interface ProductFilter { q?: string; category?: string; minPrice?: number; maxPrice?: number; sort?: Sort; badge?: 'HIT' | 'NEW'; ids?: number[]; limit?: number }

export function toQuery(f: ProductFilter, page = 1): string {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.category) p.set('category', f.category);
  if (f.minPrice != null) p.set('minPrice', String(f.minPrice));
  if (f.maxPrice != null) p.set('maxPrice', String(f.maxPrice));
  if (f.sort) p.set('sort', f.sort);
  if (f.badge) p.set('badge', f.badge);
  if (f.ids?.length) p.set('ids', f.ids.slice(0, 50).join(','));
  p.set('limit', String(f.limit ?? 20));
  p.set('page', String(page));
  return p.toString();
}

export const useCategories = () =>
  useQuery({ queryKey: ['categories'], queryFn: () => api<CategoryDto[]>('/categories'), staleTime: 5 * 60_000 });

export const useProducts = (f: ProductFilter, enabled = true) =>
  useQuery({ queryKey: ['products', f], queryFn: () => api<Paginated<ProductDto>>(`/products?${toQuery(f)}`), enabled, placeholderData: keepPreviousData });

export const useInfiniteProducts = (f: ProductFilter) =>
  useInfiniteQuery({
    queryKey: ['products-inf', f],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => api<Paginated<ProductDto>>(`/products?${toQuery(f, pageParam)}`),
    getNextPageParam: (last) => (last.page * last.limit < last.total ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
  });

export const useProduct = (id: number) =>
  useQuery({ queryKey: ['product', id], queryFn: () => api<ProductDto>(`/products/${id}`), enabled: Number.isInteger(id) && id > 0 });

/** Цены и итоги всегда считает сервер. */
export const useQuote = (lines: CartLine[]) =>
  useQuery({
    queryKey: ['quote', lines],
    queryFn: () => api<QuoteDto>('/cart/quote', { method: 'POST', body: { items: lines } }),
    enabled: lines.length > 0,
    placeholderData: keepPreviousData,
  });

export const useMyOrders = () => useQuery({ queryKey: ['my-orders'], queryFn: () => api<Paginated<OrderDto>>('/orders/my?limit=50') });
export const useOrder = (id: string) => useQuery({ queryKey: ['order', id], queryFn: () => api<OrderDto>(`/orders/${encodeURIComponent(id)}`) });

/** Доступна ли онлайн-оплата (в production без провайдера и без тестового режима — нет). */
export const usePaymentConfig = () =>
  useQuery({ queryKey: ['payments', 'config'], queryFn: () => api<{ online: boolean; testMode: boolean }>('/payments/config'), staleTime: 60_000 });
