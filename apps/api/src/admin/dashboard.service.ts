import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { DashboardDto } from '@sam777/shared';
import { PrismaService } from '../common/prisma.service';

const TZ_OFFSET_MS = 5 * 3600_000; // Asia/Tashkent, UTC+5 без перехода на летнее время
const DAY = 86400_000;
const WD = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async get(now = new Date()): Promise<DashboardDto> {
    const localMidnight = Math.floor((now.getTime() + TZ_OFFSET_MS) / DAY) * DAY; // полночь по Ташкенту в «локальных» мс
    const fromUtc = new Date(localMidnight - 6 * DAY - TZ_OFFSET_MS);
    const rows = await this.prisma.$queryRaw<{ d: string; rev: bigint }[]>(Prisma.sql`
      SELECT to_char(("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Tashkent')::date, 'YYYY-MM-DD') AS d, COALESCE(SUM("total"), 0)::bigint AS rev
      FROM "Order" WHERE "createdAt" >= ${fromUtc} AND "status" <> 'CANCELLED' GROUP BY 1`);
    const byDay = new Map(rows.map((r) => [r.d, Number(r.rev)]));
    const daily = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(localMidnight - (6 - i) * DAY);
      const key = d.toISOString().slice(0, 10);
      return { date: key, weekday: WD[d.getUTCDay()], revenue: byDay.get(key) ?? 0 };
    });
    const [ordersCount, productsCount, publishedCount, newOrdersCount, lowStock] = await Promise.all([
      this.prisma.order.count({ where: { createdAt: { gte: fromUtc } } }),
      this.prisma.product.count({ where: { deletedAt: null } }),
      this.prisma.product.count({ where: { deletedAt: null, status: 'PUBLISHED' } }),
      this.prisma.order.count({ where: { status: 'NEW' } }),
      this.prisma.product.findMany({
        where: { deletedAt: null, stock: { lt: this.prisma.product.fields.minStock } },
        select: { id: true, sku: true, name: true, stock: true, minStock: true },
        orderBy: { stock: 'asc' },
      }),
    ]);
    return {
      range: { from: daily[0].date, to: daily[6].date },
      revenue: daily.reduce((s, d) => s + d.revenue, 0),
      ordersCount, productsCount, publishedCount, newOrdersCount,
      lowStockCount: lowStock.length, lowStock: lowStock.slice(0, 5), daily,
    };
  }
}
