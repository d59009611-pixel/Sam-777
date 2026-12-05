import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseIntPipe, ParseUUIDPipe,
  Patch, Post, Query, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { z } from 'zod';
import {
  adminOrderQuerySchema, adminProductQuerySchema, categoryCreateSchema, categoryUpdateSchema, MAX_UPLOAD_BYTES, orderStatusUpdateSchema,
  paginationSchema, ProductCreateInput, productCreateSchema, ProductUpdateInput, productUpdateSchema, stockAdjustSchema, stockReceiptSchema,
} from '@sam777/shared';
import { AuthUser, ClientIp, CurrentUser, Roles } from '../common/decorators';
import { ApiZodBody, ApiZodQuery, ZodPipe } from '../common/zod';
import { PrismaService } from '../common/prisma.service';
import { AuditService } from '../common/audit.service';
import { paged, skipTake } from '../common/pagination';
import { OrdersService } from '../orders/orders.service';
import { toOrderDto } from '../orders/order.mapper';
import { lockProducts, moveStock } from '../orders/stock';
import { DashboardService } from './dashboard.service';
import { AdminProductsService } from './admin-products.service';
import { slugify } from './slug';

const idPipe = new ParseIntPipe({ errorHttpStatusCode: 400 });

@ApiTags('admin')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin/dashboard')
export class AdminDashboardController {
  constructor(private readonly dashboard: DashboardService) {}
  @Get()
  get() { return this.dashboard.get(); }
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin/products')
export class AdminProductsController {
  constructor(private readonly products: AdminProductsService) {}

  @Get()
  @ApiZodQuery(adminProductQuerySchema)
  list(@Query(new ZodPipe(adminProductQuerySchema)) q: z.infer<typeof adminProductQuerySchema>) { return this.products.list(q); }

  @Get(':id')
  get(@Param('id', idPipe) id: number) { return this.products.get(id); }

  @Post()
  @ApiZodBody(productCreateSchema)
  create(@Body(new ZodPipe(productCreateSchema)) dto: ProductCreateInput, @CurrentUser() u: AuthUser, @ClientIp() ip: string) {
    return this.products.create(dto, u.id, ip);
  }

  @Patch(':id')
  @ApiZodBody(productUpdateSchema)
  update(@Param('id', idPipe) id: number, @Body(new ZodPipe(productUpdateSchema)) dto: ProductUpdateInput, @CurrentUser() u: AuthUser, @ClientIp() ip: string) {
    return this.products.update(id, dto, u.id, ip);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', idPipe) id: number, @CurrentUser() u: AuthUser, @ClientIp() ip: string) { await this.products.remove(id, u.id, ip); }

  @Post(':id/image')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 0, parts: 2 },
      fileFilter: (_req, file, cb) => cb(null, ['image/jpeg', 'image/png'].includes(file.mimetype)),
    }),
  )
  image(@Param('id', idPipe) id: number, @UploadedFile() file: Express.Multer.File | undefined, @CurrentUser() u: AuthUser, @ClientIp() ip: string) {
    if (!file) throw new BadRequestException('Допустимы только JPG и PNG до 10 МБ');
    return this.products.setImage(id, file.buffer, u.id, ip);
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin/categories')
export class AdminCategoriesController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  @Get()
  async list() {
    const cats = await this.prisma.category.findMany({ orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], include: { _count: { select: { products: { where: { deletedAt: null } } } } } });
    return cats.map((c) => ({ id: c.id, name: c.name, slug: c.slug, productCount: c._count.products }));
  }

  @Post()
  @ApiZodBody(categoryCreateSchema)
  async create(@Body(new ZodPipe(categoryCreateSchema)) dto: z.infer<typeof categoryCreateSchema>, @CurrentUser() u: AuthUser, @ClientIp() ip: string) {
    const base = slugify(dto.name);
    let slug = base;
    for (let i = 2; await this.prisma.category.findUnique({ where: { slug } }); i++) slug = `${base}-${i}`;
    const max = await this.prisma.category.aggregate({ _max: { sortOrder: true } });
    const c = await this.prisma.category.create({ data: { name: dto.name, slug, sortOrder: (max._max.sortOrder ?? 0) + 1 } });
    await this.audit.log({ actorId: u.id, action: 'category.create', entity: 'category', entityId: c.id, meta: { name: c.name }, ip });
    return { ...c, productCount: 0 };
  }

  @Patch(':id')
  @ApiZodBody(categoryUpdateSchema)
  async update(@Param('id', idPipe) id: number, @Body(new ZodPipe(categoryUpdateSchema)) dto: z.infer<typeof categoryUpdateSchema>, @CurrentUser() u: AuthUser, @ClientIp() ip: string) {
    const cur = await this.prisma.category.findUnique({ where: { id } });
    if (!cur) throw new NotFoundException('Категория не найдена');
    const c = await this.prisma.category.update({ where: { id }, data: { name: dto.name } });
    await this.audit.log({ actorId: u.id, action: 'category.update', entity: 'category', entityId: id, meta: { from: cur.name, to: dto.name }, ip });
    return c;
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', idPipe) id: number, @CurrentUser() u: AuthUser, @ClientIp() ip: string) {
    const cur = await this.prisma.category.findUnique({ where: { id }, include: { _count: { select: { products: true } } } });
    if (!cur) throw new NotFoundException('Категория не найдена');
    if (cur._count.products > 0) throw new ConflictException('В категории есть товары — перенесите их перед удалением');
    await this.prisma.category.delete({ where: { id } });
    await this.audit.log({ actorId: u.id, action: 'category.delete', entity: 'category', entityId: id, meta: { name: cur.name }, ip });
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(private readonly prisma: PrismaService, private readonly orders: OrdersService, private readonly audit: AuditService) {}

  @Get()
  @ApiZodQuery(adminOrderQuerySchema)
  async list(@Query(new ZodPipe(adminOrderQuerySchema)) q: z.infer<typeof adminOrderQuerySchema>) {
    const where = q.status ? { status: q.status } : {};
    const [items, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({ where, include: { items: true }, orderBy: { createdAt: 'desc' }, ...skipTake(q.page, q.limit) }),
      this.prisma.order.count({ where }),
    ]);
    return paged(items.map((o) => toOrderDto(o)), total, q.page, q.limit);
  }

  @Get(':id')
  async get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    const o = await this.prisma.order.findUnique({ where: { id }, include: { items: true } });
    if (!o) throw new NotFoundException('Заказ не найден');
    return toOrderDto(o);
  }

  @Patch(':id/status')
  @ApiZodBody(orderStatusUpdateSchema)
  async status(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string, @Body(new ZodPipe(orderStatusUpdateSchema)) dto: z.infer<typeof orderStatusUpdateSchema>, @CurrentUser() u: AuthUser, @ClientIp() ip: string) {
    const r = await this.orders.changeStatus(id, dto.status, { actorId: u.id });
    await this.audit.log({ actorId: u.id, action: 'order.status', entity: 'order', entityId: id, meta: { from: r.from, to: dto.status, number: r.order.number }, ip });
    return r.order;
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin/stock')
export class AdminStockController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  @Get()
  async list() {
    const ps = await this.prisma.product.findMany({ where: { deletedAt: null }, orderBy: { sku: 'asc' }, select: { id: true, sku: true, name: true, stock: true, minStock: true } });
    return ps.map((p) => ({ ...p, low: p.stock < p.minStock }));
  }

  @Post('receipt')
  @ApiZodBody(stockReceiptSchema)
  async receipt(@Body(new ZodPipe(stockReceiptSchema)) dto: z.infer<typeof stockReceiptSchema>, @CurrentUser() u: AuthUser, @ClientIp() ip: string) {
    return this.prisma.$transaction(async (tx) => {
      const p = (await lockProducts(tx, [dto.productId])).get(dto.productId);
      if (!p || p.deletedAt) throw new NotFoundException('Товар не найден');
      const stock = await moveStock(tx, { productId: p.id, delta: dto.quantity, type: 'RECEIPT', reason: dto.note, actorId: u.id });
      await this.audit.log({ actorId: u.id, action: 'stock.receipt', entity: 'product', entityId: p.id, meta: { quantity: dto.quantity, stockAfter: stock }, ip }, tx);
      return { productId: p.id, stock };
    });
  }

  @Post('adjust')
  @ApiZodBody(stockAdjustSchema)
  async adjust(@Body(new ZodPipe(stockAdjustSchema)) dto: z.infer<typeof stockAdjustSchema>, @CurrentUser() u: AuthUser, @ClientIp() ip: string) {
    return this.prisma.$transaction(async (tx) => {
      const p = (await lockProducts(tx, [dto.productId])).get(dto.productId);
      if (!p || p.deletedAt) throw new NotFoundException('Товар не найден');
      const delta = dto.stock - p.stock;
      if (delta !== 0) await moveStock(tx, { productId: p.id, delta, type: 'ADJUST', reason: dto.reason, actorId: u.id });
      if (dto.minStock != null) await tx.product.update({ where: { id: p.id }, data: { minStock: dto.minStock } });
      await this.audit.log({ actorId: u.id, action: 'stock.adjust', entity: 'product', entityId: p.id, meta: { from: p.stock, to: dto.stock, minStock: dto.minStock }, ip }, tx);
      return { productId: p.id, stock: dto.stock };
    });
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin/audit')
export class AdminAuditController {
  constructor(private readonly prisma: PrismaService) {}
  @Get()
  async list(@Query(new ZodPipe(paginationSchema.strict())) q: z.infer<typeof paginationSchema>) {
    const [items, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({ orderBy: { id: 'desc' }, ...skipTake(q.page, q.limit) }),
      this.prisma.auditLog.count(),
    ]);
    return paged(items.map((a) => ({ ...a, id: a.id.toString() })), total, q.page, q.limit);
  }
}
