import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { calcFinalPrice, calcTotals, MAX_QTY_PER_LINE, ProductQuery, QuoteDto } from '@sam777/shared';
import { PrismaService } from '../common/prisma.service';
import { escapeLike, paged, skipTake } from '../common/pagination';
import { imageUrl, toProductDto } from './mapper';
import { CatalogCache } from './catalog-cache';

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService, private readonly cache: CatalogCache) {}

  categories() { return this.cache.wrap('categories', () => this.loadCategories()); }
  products(q: ProductQuery) { return this.cache.wrap(`products:${JSON.stringify(q)}`, () => this.loadProducts(q)); }
  product(id: number) { return this.cache.wrap(`product:${id}`, () => this.loadProduct(id)); }

  private async loadCategories() {
    const cats = await this.prisma.category.findMany({
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      include: { _count: { select: { products: { where: { status: 'PUBLISHED', deletedAt: null } } } } },
    });
    return cats.map((c) => ({ id: c.id, name: c.name, slug: c.slug, productCount: c._count.products }));
  }

  private async loadProducts(q: ProductQuery) {
    const where: Prisma.ProductWhereInput = { status: 'PUBLISHED', deletedAt: null };
    if (q.category) where.category = { slug: q.category };
    if (q.badge) where.badge = q.badge;
    if (q.minPrice != null || q.maxPrice != null) where.finalPrice = { gte: q.minPrice, lte: q.maxPrice };
    if (q.ids) where.id = { in: q.ids.split(',').map(Number) };
    if (q.q) {
      // Prisma параметризует значения: ILIKE без конкатенации SQL
      // категории ищутся отдельным маленьким запросом: подзапрос внутри OR не даёт PostgreSQL использовать
      // trigram-индексы (pg_trgm, миграция 20261201000000_search_trgm) и превращает поиск в полный скан
      const like = escapeLike(q.q);
      const cats = await this.prisma.category.findMany({ where: { name: { contains: like, mode: 'insensitive' } }, select: { id: true } });
      where.OR = [
        { name: { contains: like, mode: 'insensitive' } },
        { sku: { contains: like, mode: 'insensitive' } },
        { specs: { contains: like, mode: 'insensitive' } },
        ...(cats.length ? [{ categoryId: { in: cats.map((c) => c.id) } }] : []),
      ];
    }
    const orderBy: Prisma.ProductOrderByWithRelationInput[] =
      q.sort === 'price_asc' ? [{ finalPrice: 'asc' }, { id: 'asc' }]
      : q.sort === 'price_desc' ? [{ finalPrice: 'desc' }, { id: 'asc' }]
      : q.sort === 'new' ? [{ createdAt: 'desc' }, { id: 'desc' }]
      : [{ soldCount: 'desc' }, { id: 'asc' }];
    const [items, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({ where, orderBy, include: { category: true }, ...skipTake(q.page, q.limit) }),
      this.prisma.product.count({ where }),
    ]);
    return paged(items.map(toProductDto), total, q.page, q.limit);
  }

  private async loadProduct(id: number) {
    const p = await this.prisma.product.findFirst({ where: { id, status: 'PUBLISHED', deletedAt: null }, include: { category: true } });
    if (!p) throw new NotFoundException('Товар не найден');
    return toProductDto(p);
  }

  /** Расчёт корзины: цены и итоги только на сервере. */
  async quote(items: { productId: number; quantity: number }[]): Promise<QuoteDto> {
    const products = await this.prisma.product.findMany({ where: { id: { in: items.map((i) => i.productId) }, status: 'PUBLISHED', deletedAt: null } });
    const byId = new Map(products.map((p) => [p.id, p]));
    const lines = items.map((i) => {
      const p = byId.get(i.productId);
      if (!p) {
        return { productId: i.productId, sku: '', name: 'Товар недоступен', specs: '', imageUrl: null, unitPrice: 0, discountPercent: 0, finalUnitPrice: 0, quantity: i.quantity, lineTotal: 0, available: false, maxQuantity: 0 };
      }
      const finalUnitPrice = calcFinalPrice(p.price, p.discountPercent);
      const maxQuantity = Math.min(p.stock, MAX_QTY_PER_LINE);
      const available = p.stock >= i.quantity;
      return {
        productId: p.id, sku: p.sku, name: p.name, specs: p.specs, imageUrl: imageUrl(p.imageKey), unitPrice: p.price,
        discountPercent: p.discountPercent, finalUnitPrice, quantity: i.quantity, lineTotal: finalUnitPrice * i.quantity, available, maxQuantity,
      };
    });
    const totals = calcTotals(lines.filter((l) => l.available));
    return { lines, ...totals };
  }
}
