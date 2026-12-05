import type { Order, OrderItem } from '@prisma/client';
import type { OrderDto } from '@sam777/shared';

export function toOrderDto(o: Order & { items: OrderItem[] }, payment?: { redirectUrl: string } | null): OrderDto {
  return {
    id: o.id, number: o.number, status: o.status, paymentMethod: o.paymentMethod, paymentStatus: o.paymentStatus,
    customerName: o.customerName, phone: o.phone, city: o.city, address: o.address, comment: o.comment,
    itemsTotal: o.itemsTotal, deliveryFee: o.deliveryFee, total: o.total, createdAt: o.createdAt.toISOString(),
    items: o.items.map((i) => ({ productId: i.productId, sku: i.sku, name: i.name, ikpu: i.ikpu, packageCode: i.packageCode, unitPrice: i.unitPrice, discountPercent: i.discountPercent, finalUnitPrice: i.finalUnitPrice, quantity: i.quantity, lineTotal: i.lineTotal })),
    payment: payment ?? null,
  };
}
