import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { OrderStatus, Prisma } from '@prisma/client';
import { createHash, timingSafeEqual } from 'crypto';
import { calcFinalPrice, calcTotals, canTransition, CheckoutInput, DELIVERY_FEE, maskPhone } from '@sam777/shared';
import { PrismaService } from '../common/prisma.service';
import { paged, skipTake } from '../common/pagination';
import { logger } from '../common/logger';
import { PaymentsService } from '../payments/payments.service';
import { lockProducts, moveStock } from './stock';
import { toOrderDto } from './order.mapper';

function requestHash(dto: CheckoutInput) {
  const canonical = { ...dto, items: [...dto.items].sort((a, b) => a.productId - b.productId) };
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService, private readonly payments: PaymentsService) {}

  async create(userId: string, dto: CheckoutInput, idempotencyKey: string) {
    const hash = requestHash(dto);
    const existing = await this.findByKey(userId, idempotencyKey);
    if (existing) return this.replay(existing, hash);
    if (dto.paymentMethod === 'ONLINE' && !this.payments.onlineAvailable()) {
      throw new BadRequestException('Онлайн-оплата пока недоступна. Выберите оплату при получении.');
    }

    let order;
    try {
      order = await this.prisma.$transaction(
        async (tx) => {
          const locked = await lockProducts(tx, dto.items.map((i) => i.productId));
          const lines = dto.items.map((i) => {
            const p = locked.get(i.productId);
            if (!p || p.status !== 'PUBLISHED' || p.deletedAt) throw new ConflictException({ message: 'Товар недоступен', productId: i.productId });
            if (p.stock < i.quantity) {
              throw new ConflictException({ message: `Недостаточно товара «${p.name}» на складе (доступно ${p.stock})`, productId: p.id, available: p.stock });
            }
            const finalUnitPrice = calcFinalPrice(p.price, p.discountPercent); // цена — только из БД
            return { p, quantity: i.quantity, finalUnitPrice };
          });
          const totals = calcTotals(lines, DELIVERY_FEE);
          const created = await tx.order.create({
            data: {
              userId, idempotencyKey, requestHash: hash, status: 'NEW',
              customerName: dto.customerName, phone: dto.phone, city: dto.city, address: dto.address, comment: dto.comment ?? '',
              paymentMethod: dto.paymentMethod, paymentStatus: dto.paymentMethod === 'ONLINE' ? 'PENDING' : 'NOT_REQUIRED',
              itemsTotal: totals.itemsTotal, deliveryFee: totals.deliveryFee, total: totals.total,
              items: {
                create: lines.map((l) => ({
                  productId: l.p.id, sku: l.p.sku, name: l.p.name, ikpu: l.p.ikpu, packageCode: l.p.packageCode, unitPrice: l.p.price, discountPercent: l.p.discountPercent,
                  finalUnitPrice: l.finalUnitPrice, quantity: l.quantity, lineTotal: l.finalUnitPrice * l.quantity,
                })),
              },
            },
            include: { items: true },
          });
          for (const l of lines) {
            await moveStock(tx, { productId: l.p.id, delta: -l.quantity, type: 'ORDER', orderId: created.id, soldDelta: l.quantity });
          }
          return created;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, maxWait: 10_000, timeout: 20_000 },
      );
    } catch (e) {
      // параллельный запрос с тем же ключом успел создать заказ — возвращаем его
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const again = await this.findByKey(userId, idempotencyKey);
        if (again) return this.replay(again, hash);
      }
      throw e;
    }
    logger.info({ orderId: order.id, number: order.number }, `order created for ${maskPhone(order.phone)}`);
    const payment = order.paymentMethod === 'ONLINE' ? await this.payments.createForOrder(order) : null;
    return { order: toOrderDto(order, payment), replayed: false };
  }

  private findByKey(userId: string, idempotencyKey: string) {
    return this.prisma.order.findUnique({ where: { userId_idempotencyKey: { userId, idempotencyKey } }, include: { items: true, payments: true } });
  }

  private replay(o: NonNullable<Awaited<ReturnType<OrdersService['findByKey']>>>, hash: string) {
    const a = Buffer.from(o.requestHash), b = Buffer.from(hash);
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new UnprocessableEntityException('Idempotency-Key уже использован для другого заказа');
    const pending = o.payments.find((p) => p.status === 'PENDING');
    return { order: toOrderDto(o, pending ? { redirectUrl: `/pay/${pending.externalId}?order=${o.number}` } : null), replayed: true };
  }

  async my(userId: string, page: number, limit: number) {
    const where = { userId };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({ where, include: { items: true }, orderBy: { createdAt: 'desc' }, ...skipTake(page, limit) }),
      this.prisma.order.count({ where }),
    ]);
    return paged(items.map((o) => toOrderDto(o)), total, page, limit);
  }

  /** Защита от IDOR: заказ ищется только среди заказов текущего пользователя; чужой = 404. */
  async getOwn(userId: string, id: string) {
    const o = await this.prisma.order.findFirst({ where: { id, userId }, include: { items: true, payments: true } });
    if (!o) throw new NotFoundException('Заказ не найден');
    const pending = o.payments.find((p) => p.status === 'PENDING');
    return toOrderDto(o, pending ? { redirectUrl: `/pay/${pending.externalId}?order=${o.number}` } : null);
  }

  async cancelOwn(userId: string, id: string) {
    const o = await this.prisma.order.findFirst({ where: { id, userId }, select: { id: true, status: true } });
    if (!o) throw new NotFoundException('Заказ не найден');
    if (o.status !== 'NEW') throw new ConflictException('Отменить можно только новый заказ');
    return this.changeStatus(id, 'CANCELLED', { actorId: userId, expectedFrom: 'NEW' });
  }

  /** Смена статуса по машине состояний; при отмене товар возвращается на склад. */
  async changeStatus(id: string, to: OrderStatus, opts: { actorId: string; expectedFrom?: OrderStatus }) {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string; status: OrderStatus }[]>(Prisma.sql`SELECT "id", "status"::text AS "status" FROM "Order" WHERE "id" = ${id}::uuid FOR UPDATE`);
      const cur = rows[0];
      if (!cur) throw new NotFoundException('Заказ не найден');
      if (opts.expectedFrom && cur.status !== opts.expectedFrom) throw new ConflictException('Статус заказа уже изменился');
      if (cur.status === to) throw new ConflictException('Заказ уже в этом статусе');
      if (!canTransition(cur.status, to)) throw new ConflictException('Недопустимый переход статуса');
      if (to === 'CANCELLED') {
        const items = await tx.orderItem.findMany({ where: { orderId: id } });
        await lockProducts(tx, items.map((i) => i.productId));
        for (const i of items) {
          await moveStock(tx, { productId: i.productId, delta: i.quantity, type: 'CANCEL', orderId: id, actorId: opts.actorId, soldDelta: -i.quantity });
        }
      }
      const updated = await tx.order.update({ where: { id }, data: { status: to }, include: { items: true } });
      return { order: toOrderDto(updated), from: cur.status };
    });
  }
}
