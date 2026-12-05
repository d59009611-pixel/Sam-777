import { DELIVERY_FEE } from './constants';

/** Цена со скидкой, целые сумы. Используется сервером как единственный источник истины. */
export function calcFinalPrice(price: number, discountPercent: number): number {
  if (!Number.isSafeInteger(price) || price < 0) throw new Error('invalid price');
  if (!Number.isInteger(discountPercent) || discountPercent < 0 || discountPercent > 100) throw new Error('invalid discount');
  return Math.round((price * (100 - discountPercent)) / 100);
}

export interface PricedLine { finalUnitPrice: number; quantity: number }
export function calcTotals(lines: PricedLine[], deliveryFee = DELIVERY_FEE) {
  const itemsTotal = lines.reduce((s, l) => s + l.finalUnitPrice * l.quantity, 0);
  const itemsCount = lines.reduce((s, l) => s + l.quantity, 0);
  const delivery = itemsCount > 0 ? deliveryFee : 0;
  return { itemsTotal, itemsCount, deliveryFee: delivery, total: itemsTotal + delivery };
}
