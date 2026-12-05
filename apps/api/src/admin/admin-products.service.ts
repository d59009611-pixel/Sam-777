import { escapeLike } from '../common/pagination';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { calcFinalPrice, ProductCreateInput, ProductUpdateInput } from '@sam777/shared';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { paged, skipTake } from '../common/pagination';
import { ImageService } from '../media/image.service';
import { toAdminProductDto } from '../catalog/mapper';
import { moveStock } from '../orders/stock';

@Injectable()
export class AdminProductsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly images: ImageService) {}

  async list(q: { page: number; limit: number; q?: string; categoryId?: number; status?: 'DRAFT' | 'PUBLISHED' }) {
    const where: Prisma.ProductWhereInput = { deletedAt: null };
    if (q.categoryId) where.categoryId = q.categoryId;
    if (q.status) where.status = q.status;
    if (q.q) where.OR = [{ name: { contains: escapeLike(q.q), mode: 'insensitive' } }, { sku: { contains: escapeLike(q.q), mode: 'insensitive' } }];
    const [items, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({ where, include: { category: true }, orderBy: { sku: 'asc' }, ...skipTake(q.page, q.limit) }),
      this.prisma.product.count({ where }),
    ]);
    return paged(items.map(toAdminProductDto), total, q.page, q.limit);
  }

  async get(id: number) {
    const p = await this.prisma.product.findFirst({ where: { id, deletedAt: null }, include: { category: true } });
    if (!p) throw new NotFoundException('Товар не найден');
    return toAdminProductDto(p);
  }

  private async nextSku(tx: Prisma.TransactionClient) {
    const r = await tx.$queryRaw<{ n: number | null }[]>(Prisma.sql`SELECT MAX(CAST(SUBSTRING("sku" FROM 5) AS INTEGER)) AS n FROM "Product" WHERE "sku" ~ '^SAM-[0-9]{3,6}$'`);
    return `SAM-${String((r[0]?.n ?? 0) + 1).padStart(3, '0')}`;
  }

  private async assertCategory(id: number) {
    if (!(await this.prisma.category.findUnique({ where: { id }, select: { id: true } }))) throw new BadRequestException('Категория не найдена');
  }

  async create(dto: ProductCreateInput, actorId: string, ip: string) {
    await this.assertCategory(dto.categoryId);
    const p = await this.prisma.$transaction(async (tx) => {
      const sku = dto.sku ?? (await this.nextSku(tx));
      const created = await tx.product.create({
        data: {
          name: dto.name, sku, categoryId: dto.categoryId, status: dto.status, badge: dto.badge, price: dto.price,
          discountPercent: dto.discountPercent, finalPrice: calcFinalPrice(dto.price, dto.discountPercent),
          stock: 0, minStock: dto.minStock, specs: dto.specs, description: dto.description,
          ikpu: dto.ikpu ?? null, packageCode: dto.packageCode ?? null,
        },
      });
      if (dto.stock > 0) await moveStock(tx, { productId: created.id, delta: dto.stock, type: 'INITIAL', actorId });
      await this.audit.log({ actorId, action: 'product.create', entity: 'product', entityId: created.id, meta: { sku, name: dto.name, price: dto.price }, ip }, tx);
      return tx.product.findUniqueOrThrow({ where: { id: created.id }, include: { category: true } });
    });
    return toAdminProductDto(p);
  }

  async update(id: number, dto: ProductUpdateInput, actorId: string, ip: string) {
    const cur = await this.prisma.product.findFirst({ where: { id, deletedAt: null } });
    if (!cur) throw new NotFoundException('Товар не найден');
    if (dto.categoryId) await this.assertCategory(dto.categoryId);
    const price = dto.price ?? cur.price;
    const discount = dto.discountPercent ?? cur.discountPercent;
    const p = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.product.update({ where: { id }, data: { ...dto, finalPrice: calcFinalPrice(price, discount) }, include: { category: true } });
      const changes = Object.fromEntries(Object.keys(dto).map((k) => [k, { from: (cur as Record<string, unknown>)[k], to: (dto as Record<string, unknown>)[k] }]));
      await this.audit.log({ actorId, action: 'product.update', entity: 'product', entityId: id, meta: changes, ip }, tx);
      return updated;
    });
    return toAdminProductDto(p);
  }

  async remove(id: number, actorId: string, ip: string) {
    const cur = await this.prisma.product.findFirst({ where: { id, deletedAt: null } });
    if (!cur) throw new NotFoundException('Товар не найден');
    await this.prisma.$transaction(async (tx) => {
      await tx.product.update({ where: { id }, data: { deletedAt: new Date(), status: 'DRAFT' } });
      await this.audit.log({ actorId, action: 'product.delete', entity: 'product', entityId: id, meta: { sku: cur.sku }, ip }, tx);
    });
  }

  async setImage(id: number, buf: Buffer, actorId: string, ip: string) {
    const cur = await this.prisma.product.findFirst({ where: { id, deletedAt: null } });
    if (!cur) throw new NotFoundException('Товар не найден');
    const key = await this.images.save(buf);
    const p = await this.prisma.product.update({ where: { id }, data: { imageKey: key }, include: { category: true } });
    await this.images.remove(cur.imageKey);
    await this.audit.log({ actorId, action: 'product.image', entity: 'product', entityId: id, meta: { key }, ip });
    return toAdminProductDto(p);
  }
}
