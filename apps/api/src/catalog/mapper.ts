import type { Category, Product } from '@prisma/client';
import type { AdminProductDto, ProductDto } from '@sam777/shared';

export const imageUrl = (key: string | null) => (key ? `/api/media/${key}` : null);

export function toProductDto(p: Product & { category: Category }): ProductDto {
  return {
    id: p.id, sku: p.sku, name: p.name, specs: p.specs, description: p.description,
    categoryId: p.categoryId, categoryName: p.category.name, categorySlug: p.category.slug,
    price: p.price, discountPercent: p.discountPercent, finalPrice: p.finalPrice,
    inStock: p.stock > 0, badge: p.badge, imageUrl: imageUrl(p.imageKey),
  };
}
export function toAdminProductDto(p: Product & { category: Category }): AdminProductDto {
  return { ...toProductDto(p), ikpu: p.ikpu, packageCode: p.packageCode, stock: p.stock, minStock: p.minStock, status: p.status, soldCount: p.soldCount, updatedAt: p.updatedAt.toISOString() };
}
