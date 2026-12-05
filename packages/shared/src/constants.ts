export const CURRENCY = 'сум';
export const DELIVERY_FEE = 30_000;
export const PRICE_MIN = 150_000;
export const PRICE_MAX = 850_000;
export const LOW_STOCK_DEFAULT_MIN = 5;
export const MAX_QTY_PER_LINE = 99;
export const MAX_CART_LINES = 50;
export const MAX_DISCOUNT_PERCENT = 90;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const PAGE_LIMIT_MAX = 100;

export const ROLES = ['USER', 'ADMIN'] as const;
export type Role = (typeof ROLES)[number];

export const ORDER_STATUSES = ['NEW', 'ASSEMBLING', 'DELIVERING', 'COMPLETED', 'CANCELLED'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  NEW: 'Новый',
  ASSEMBLING: 'В сборке',
  DELIVERING: 'Доставляется',
  COMPLETED: 'Завершён',
  CANCELLED: 'Отменён',
};
/** Разрешённые переходы статусов заказа (серверная машина состояний). */
export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  NEW: ['ASSEMBLING', 'CANCELLED'],
  ASSEMBLING: ['DELIVERING', 'CANCELLED'],
  DELIVERING: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};
export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

export const PRODUCT_STATUSES = ['DRAFT', 'PUBLISHED'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];
export const PRODUCT_STATUS_LABEL: Record<ProductStatus, string> = { DRAFT: 'Черновик', PUBLISHED: 'Опубликован' };

export const PRODUCT_BADGES = ['NONE', 'HIT', 'NEW'] as const;
export type ProductBadge = (typeof PRODUCT_BADGES)[number];

export const PAYMENT_METHODS = ['CASH', 'ONLINE'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  CASH: 'Наличными или картой при получении',
  ONLINE: 'Онлайн-оплата',
};

export const SORTS = ['popular', 'price_asc', 'price_desc', 'new'] as const;
export type Sort = (typeof SORTS)[number];

/** Категории магазина (seed + порядок вывода). */
export const DEFAULT_CATEGORIES = [
  { name: 'Коврики', slug: 'kovriki' },
  { name: 'Рули', slug: 'ruli' },
  { name: 'Чехлы', slug: 'chehly' },
  { name: 'Аксессуары для салона', slug: 'salon' },
  { name: 'Держатели для телефона', slug: 'derzhateli' },
  { name: 'Освещение', slug: 'osveshchenie' },
  { name: 'Другие аксессуары', slug: 'drugie' },
] as const;
