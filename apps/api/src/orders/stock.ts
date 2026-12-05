import { Prisma, StockMovementType } from '@prisma/client';

export interface LockedProduct { id: number; sku: string; name: string; ikpu: string | null; packageCode: string | null; price: number; discountPercent: number; stock: number; status: string; deletedAt: Date | null }

/** Пессимистическая блокировка строк товаров в детерминированном порядке (без дедлоков). */
export async function lockProducts(tx: Prisma.TransactionClient, ids: number[]): Promise<Map<number, LockedProduct>> {
  const sorted = [...new Set(ids)].sort((a, b) => a - b);
  if (!sorted.length) return new Map();
  const rows = await tx.$queryRaw<LockedProduct[]>(Prisma.sql`
    SELECT "id", "sku", "name", "ikpu", "packageCode", "price", "discountPercent", "stock", "status"::text AS "status", "deletedAt"
    FROM "Product" WHERE "id" IN (${Prisma.join(sorted)}) ORDER BY "id" FOR UPDATE`);
  return new Map(rows.map((r) => [r.id, r]));
}

export async function moveStock(
  tx: Prisma.TransactionClient,
  p: { productId: number; delta: number; type: StockMovementType; reason?: string; orderId?: string; actorId?: string; soldDelta?: number },
) {
  const updated = await tx.product.update({
    where: { id: p.productId },
    data: { stock: { increment: p.delta }, ...(p.soldDelta ? { soldCount: { increment: p.soldDelta } } : {}) },
    select: { stock: true },
  });
  await tx.stockMovement.create({
    data: { productId: p.productId, type: p.type, delta: p.delta, stockAfter: updated.stock, reason: p.reason ?? '', orderId: p.orderId, actorId: p.actorId },
  });
  return updated.stock;
}
