import type { OrderStatus, PaymentMethod, ProductBadge, ProductStatus, Role } from './constants';

export interface Paginated<T> { items: T[]; total: number; page: number; limit: number }
export interface PublicUser { id: string; name: string; phone: string; role: Role }
export interface AuthResponse { accessToken: string; expiresIn: number; user: PublicUser }
export interface CategoryDto { id: number; name: string; slug: string; productCount: number }
export interface ProductDto {
  id: number; sku: string; name: string; specs: string; description: string;
  categoryId: number; categoryName: string; categorySlug: string;
  price: number; discountPercent: number; finalPrice: number;
  inStock: boolean; badge: ProductBadge; imageUrl: string | null;
}
export interface AdminProductDto extends ProductDto { ikpu: string | null; packageCode: string | null; stock: number; minStock: number; status: ProductStatus; soldCount: number; updatedAt: string }
export interface QuoteLine { productId: number; sku: string; name: string; specs: string; imageUrl: string | null; unitPrice: number; discountPercent: number; finalUnitPrice: number; quantity: number; lineTotal: number; available: boolean; maxQuantity: number }
export interface QuoteDto { lines: QuoteLine[]; itemsCount: number; itemsTotal: number; deliveryFee: number; total: number }
export interface OrderItemDto { productId: number; sku: string; name: string; ikpu: string | null; packageCode: string | null; unitPrice: number; discountPercent: number; finalUnitPrice: number; quantity: number; lineTotal: number }
export interface OrderDto {
  id: string; number: number; status: OrderStatus; paymentMethod: PaymentMethod; paymentStatus: string;
  customerName: string; phone: string; city: string; address: string; comment: string;
  itemsTotal: number; deliveryFee: number; total: number; createdAt: string; items: OrderItemDto[];
  payment?: { redirectUrl: string } | null;
}
export interface DashboardDto {
  range: { from: string; to: string };
  revenue: number; ordersCount: number; productsCount: number; publishedCount: number;
  lowStockCount: number; newOrdersCount: number;
  lowStock: { id: number; sku: string; name: string; stock: number; minStock: number }[];
  daily: { date: string; weekday: string; revenue: number }[];
}
export interface StockRowDto { id: number; sku: string; name: string; stock: number; minStock: number; low: boolean }
