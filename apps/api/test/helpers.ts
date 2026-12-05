import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import Redis from 'ioredis';
import request from 'supertest';
import { calcFinalPrice } from '@sam777/shared';
import { createApp } from '../src/app.factory';
import { SEED_CATEGORIES, SEED_PRODUCTS } from '../prisma/seed-data';

export const owner = new PrismaClient({ datasources: { db: { url: process.env.OWNER_DATABASE_URL } } });
export const ORIGIN = 'http://localhost:8080';
export const ADMIN = { phone: '+998900000001', password: 'Admin-pass-777!' };

let ipN = Math.floor(Math.random() * 1000);
export const nextIp = () => { ipN++; return `10.${(ipN >> 16) & 255}.${(ipN >> 8) & 255}.${ipN & 255}`; };
let phoneN = 1000000 + Math.floor(Math.random() * 8000000);
export const nextPhone = () => `+99891${String(phoneN++).padStart(7, '0')}`;

export async function bootstrap(): Promise<INestApplication> {
  const app = await createApp();
  await app.init();
  return app;
}

export async function resetData() {
  const redis = new Redis(process.env.REDIS_URL!);
  await redis.flushdb();
  await redis.quit();
  await owner.$executeRawUnsafe(
    'TRUNCATE "PaymentEvent","Payment","OrderItem","Order","StockMovement","AuditLog","RefreshToken","Product","Category","User" RESTART IDENTITY CASCADE',
  );
  for (const [i, c] of SEED_CATEGORIES.entries()) await owner.category.create({ data: { name: c.name, slug: c.slug, sortOrder: i + 1 } });
  const cats = new Map((await owner.category.findMany()).map((c) => [c.slug, c.id]));
  for (const p of SEED_PRODUCTS) {
    await owner.product.create({
      data: { sku: p.sku, name: p.name, specs: p.specs, categoryId: cats.get(p.category)!, price: p.price, finalPrice: calcFinalPrice(p.price, 0), stock: p.stock, status: 'PUBLISHED', badge: p.badge, soldCount: p.sold },
    });
  }
  await owner.user.create({ data: { phone: ADMIN.phone, name: 'Администратор', role: 'ADMIN', passwordHash: await argon2.hash(ADMIN.password, { type: argon2.argon2id }) } });
}

export function parseCookies(res: request.Response): Record<string, string> {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  const out: Record<string, string> = {};
  for (const c of raw ?? []) { const [kv] = c.split(';'); const i = kv.indexOf('='); out[kv.slice(0, i)] = kv.slice(i + 1); }
  return out;
}
export const cookieHeader = (c: Record<string, string>) => Object.entries(c).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join('; ');

export interface Session { token: string; cookies: Record<string, string>; userId: string; phone: string; password: string; ip: string }

export async function registerUser(app: INestApplication, ip = nextIp()): Promise<Session> {
  const phone = nextPhone();
  const password = 'Strong-pass-123';
  const res = await request(app.getHttpServer()).post('/api/auth/register').set('X-Forwarded-For', ip)
    .send({ name: 'Тест Пользователь', phone, password, passwordConfirm: password });
  if (res.status !== 201) throw new Error(`register failed ${res.status} ${JSON.stringify(res.body)}`);
  return { token: res.body.accessToken, cookies: parseCookies(res), userId: res.body.user.id, phone, password, ip };
}

export async function loginAdmin(app: INestApplication): Promise<Session> {
  const ip = nextIp();
  const res = await request(app.getHttpServer()).post('/api/auth/login').set('X-Forwarded-For', ip).send(ADMIN);
  if (res.status !== 200) throw new Error(`admin login failed ${res.status}`);
  return { token: res.body.accessToken, cookies: parseCookies(res), userId: res.body.user.id, phone: ADMIN.phone, password: ADMIN.password, ip };
}

export const productBySku = (sku: string) => owner.product.findUniqueOrThrow({ where: { sku } });

export const checkoutBody = (items: { productId: number; quantity: number }[], extra: Record<string, unknown> = {}) => ({
  items, customerName: 'Тест Пользователь', phone: '+998901234567', city: 'Ташкент', address: 'ул. Навои, 10', paymentMethod: 'CASH', ...extra,
});
let keyN = 0;
export const idemKey = () => `test-${Date.now()}-${++keyN}-${Math.random().toString(36).slice(2, 10)}`;
