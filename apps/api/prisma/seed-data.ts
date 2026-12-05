import { DEFAULT_CATEGORIES } from '@sam777/shared';

export const SEED_CATEGORIES = DEFAULT_CATEGORIES;

/** Товары из макета (SAM-001…SAM-006). */
export const SEED_PRODUCTS = [
  { sku: 'SAM-001', name: 'Коврики 3D', specs: 'Комплект · 4 предмета', category: 'kovriki', price: 320000, stock: 24, badge: 'HIT', sold: 40, description: 'Полиуретановые 3D-коврики с высокими бортами. Комплект на весь салон.' },
  { sku: 'SAM-002', name: 'Руль Sport', specs: 'Кожа · Чёрный', category: 'ruli', price: 850000, stock: 12, badge: 'NONE', sold: 31, description: 'Спортивный руль в коже с анатомическим хватом.' },
  { sku: 'SAM-003', name: 'Чехлы Premium', specs: 'Экокожа · Комплект', category: 'chehly', price: 650000, stock: 8, badge: 'NONE', sold: 25, description: 'Комплект чехлов из экокожи с ромбовидной прострочкой.' },
  { sku: 'SAM-004', name: 'Держатель телефона', specs: 'Карбон · Магнитный', category: 'derzhateli', price: 150000, stock: 3, badge: 'NEW', sold: 12, description: 'Магнитный держатель. Карбон. Для вашего автомобиля.' },
  { sku: 'SAM-005', name: 'Оплётка руля — Кожа', specs: 'Натуральная кожа · Чёрная', category: 'ruli', price: 320000, stock: 18, badge: 'NEW', sold: 10, description: 'Оплётка из натуральной кожи. Мягкая и нескользящая.' },
  { sku: 'SAM-006', name: 'Набор для салона', specs: 'Органайзер · 3 в 1', category: 'salon', price: 280000, stock: 14, badge: 'NONE', sold: 18, description: 'Органайзер, держатель и подставка — порядок в салоне.' },
] as const;
