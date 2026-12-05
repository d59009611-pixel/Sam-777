/*
 * Идемпотентный seed. Production: только категории и товары каталога (SEED_CATALOG=false — только категории).
 * Пользователей seed НЕ создаёт: администратор — отдельной командой `npm run admin:create` (prisma/create-admin.ts).
 * SEED_DEMO=true — демо-покупатель и 24 заказа; при NODE_ENV=production запрещено без SEED_DEMO_ALLOW_PRODUCTION=yes.
 */
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { promises as fs } from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { calcFinalPrice, calcTotals } from '@sam777/shared';
import { reencodeImage } from '../src/media/image.service';
import { demoSeedAllowed } from '../src/bootstrap/seed-policy';
import { SEED_CATEGORIES, SEED_PRODUCTS } from './seed-data';

const prisma = new PrismaClient();
const ARGON = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

const uploadDir = () => path.resolve(process.env.UPLOAD_DIR || '/var/lib/sam777/uploads');

async function saveImage(file: string, existingKey?: string): Promise<string | null> {
  const dir = uploadDir();
  try {
    const out = await reencodeImage(await fs.readFile(file));
    await fs.mkdir(dir, { recursive: true });
    const key = existingKey && /^[0-9a-f-]{36}\.webp$/.test(existingKey) ? existingKey : `${randomUUID()}.webp`;
    await fs.writeFile(path.join(dir, key), out, { mode: 0o640 });
    return key;
  } catch (e) {
    console.warn(`image skipped: ${path.basename(file)}: ${(e as Error).message}`);
    return null;
  }
}

async function main() {
  for (const [i, c] of SEED_CATEGORIES.entries()) {
    await prisma.category.upsert({ where: { slug: c.slug }, update: {}, create: { name: c.name, slug: c.slug, sortOrder: i + 1 } });
  }
  const cats = new Map((await prisma.category.findMany()).map((c) => [c.slug, c.id]));
  const assets = path.resolve(__dirname, '../../prisma/seed-assets');
  const assetsDir = (await fs.stat(assets).catch(() => null)) ? assets : path.resolve(__dirname, 'seed-assets');
  for (const p of process.env.SEED_CATALOG === 'false' ? [] : SEED_PRODUCTS) {
    const exists = await prisma.product.findUnique({ where: { sku: p.sku } });
    if (exists) {
      // том с загрузками потерян/пересоздан — восстановить фото seed-товара под тем же ключом
      if (exists.imageKey && !(await fs.stat(path.join(uploadDir(), exists.imageKey)).catch(() => null))) {
        if (await saveImage(path.join(assetsDir, `${p.sku.toLowerCase()}.jpg`), exists.imageKey)) console.log(`image restored: ${p.sku}`);
      }
      continue;
    }
    const imageKey = await saveImage(path.join(assetsDir, `${p.sku.toLowerCase()}.jpg`));
    const created = await prisma.product.create({
      data: {
        sku: p.sku, name: p.name, specs: p.specs, description: p.description, categoryId: cats.get(p.category)!, price: p.price,
        discountPercent: 0, finalPrice: calcFinalPrice(p.price, 0), stock: p.stock, minStock: 5, status: 'PUBLISHED', badge: p.badge,
        soldCount: p.sold, imageKey,
      },
    });
    await prisma.stockMovement.create({ data: { productId: created.id, type: 'INITIAL', delta: p.stock, stockAfter: p.stock, reason: 'seed' } });
  }

  if (process.env.SEED_ADMIN_PHONE || process.env.SEED_ADMIN_PASSWORD) {
    console.warn('SEED_ADMIN_* больше не используются: администратор создаётся командой admin:create (ADMIN_PHONE, ADMIN_PASSWORD)');
  }

  if (demoSeedAllowed(process.env) && (await prisma.order.count()) === 0) await demoOrders();
  console.log('seed done');
}

/** Демо-история заказов за 7 дней (только для разработки/демо, SEED_DEMO=true). */
async function demoOrders() {
  const user = await prisma.user.upsert({
    where: { phone: '+998901234567' },
    update: {},
    create: { phone: '+998901234567', name: 'Демо Покупатель', role: 'USER', passwordHash: await argon2.hash(randomUUID(), ARGON) },
  });
  const products = await prisma.product.findMany({ orderBy: { id: 'asc' } });
  const statuses = ['COMPLETED', 'COMPLETED', 'DELIVERING', 'ASSEMBLING', 'COMPLETED', 'CANCELLED', 'COMPLETED'] as const;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const now = Date.now();
  for (let i = 0; i < 24; i++) {
    const dayAgo = 6 - Math.floor(i / 3.5);
    const createdAt = new Date(now - dayAgo * 86400_000 - Math.floor(rnd() * 6) * 3600_000);
    const p = products[Math.floor(rnd() * products.length)];
    const qty = 1 + Math.floor(rnd() * 2);
    const totals = calcTotals([{ finalUnitPrice: p.finalPrice, quantity: qty }]);
    const status = i >= 21 ? 'NEW' : statuses[i % statuses.length];
    await prisma.order.create({
      data: {
        userId: user.id, status, customerName: user.name, phone: user.phone, city: 'Ташкент', address: 'ул. Амира Темура, 1',
        paymentMethod: 'CASH', paymentStatus: 'NOT_REQUIRED', itemsTotal: totals.itemsTotal, deliveryFee: totals.deliveryFee, total: totals.total,
        idempotencyKey: `demo-${i}-${randomUUID()}`.slice(0, 64), requestHash: '0'.repeat(64), createdAt,
        items: { create: [{ productId: p.id, sku: p.sku, name: p.name, unitPrice: p.price, discountPercent: 0, finalUnitPrice: p.finalPrice, quantity: qty, lineTotal: p.finalPrice * qty }] },
      },
    });
  }
  console.log('demo orders created');
}

main()
  .catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); })
  .finally(() => prisma.$disconnect());
