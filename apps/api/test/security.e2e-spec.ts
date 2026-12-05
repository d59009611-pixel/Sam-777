import { INestApplication, RequestMethod } from '@nestjs/common';
import { ModulesContainer } from '@nestjs/core';
import { PrismaClient } from '@prisma/client';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { IS_PUBLIC } from '../src/common/decorators';
import { bootstrap, checkoutBody, idemKey, loginAdmin, nextIp, productBySku, registerUser, resetData, ORIGIN, Session } from './helpers';

let app: INestApplication; let user: Session; let admin: Session;
const http = () => request(app.getHttpServer());
beforeAll(async () => { await resetData(); app = await bootstrap(); user = await registerUser(app); admin = await loginAdmin(app); });
afterAll(async () => { await app.close(); });

const ADMIN_ENDPOINTS: [string, string][] = [
  ['get', '/api/admin/dashboard'], ['get', '/api/admin/products'], ['get', '/api/admin/products/1'], ['post', '/api/admin/products'],
  ['patch', '/api/admin/products/1'], ['delete', '/api/admin/products/1'], ['post', '/api/admin/products/1/image'],
  ['get', '/api/admin/categories'], ['post', '/api/admin/categories'], ['patch', '/api/admin/categories/1'], ['delete', '/api/admin/categories/1'],
  ['get', '/api/admin/orders'], ['get', '/api/admin/orders/00000000-0000-4000-8000-000000000000'],
  ['patch', '/api/admin/orders/00000000-0000-4000-8000-000000000000/status'],
  ['get', '/api/admin/stock'], ['post', '/api/admin/stock/receipt'], ['post', '/api/admin/stock/adjust'], ['get', '/api/admin/audit'],
];
const send = (m: string, url: string, token?: string) => {
  const r = (http() as unknown as Record<string, (u: string) => request.Test>)[m](url).set('X-Forwarded-For', nextIp());
  if (token) r.set('Authorization', `Bearer ${token}`);
  return ['post', 'patch'].includes(m) ? r.send({}) : r;
};

describe('RBAC и deny by default', () => {
  it.each(ADMIN_ENDPOINTS)('%s %s: аноним 401, USER 403', async (m, url) => {
    expect((await send(m, url)).status).toBe(401);
    expect((await send(m, url, user.token)).status).toBe(403);
  });

  it('ADMIN получает доступ к админке', async () => {
    expect((await send('get', '/api/admin/dashboard', admin.token)).status).toBe(200);
  });

  it('все не-@Public обработчики закрыты: список публичных маршрутов совпадает с разрешённым', () => {
    const container = app.get(ModulesContainer);
    const publicRoutes: string[] = [];
    for (const mod of container.values()) {
      for (const wrapper of mod.controllers.values()) {
        const cls = wrapper.metatype as unknown as { name: string; prototype: Record<string, unknown> } | null;
        if (!cls) continue;
        for (const key of Object.getOwnPropertyNames(cls.prototype)) {
          const h = cls.prototype[key];
          if (key === 'constructor' || typeof h !== 'function') continue;
          const method = Reflect.getMetadata('method', h);
          if (method === undefined) continue;
          const isPublic = Reflect.getMetadata(IS_PUBLIC, h) || Reflect.getMetadata(IS_PUBLIC, cls);
          if (isPublic) publicRoutes.push(`${RequestMethod[method]} ${cls.name}.${key}`);
        }
      }
    }
    expect(publicRoutes.sort()).toEqual([
      'GET CatalogController.categories', 'GET CatalogController.product', 'GET CatalogController.products', 'GET HealthController.health',
      'GET MediaController.get', 'POST AuthController.login', 'POST AuthController.logout', 'POST AuthController.refresh',
      'POST AuthController.register', 'POST CatalogController.quote', 'POST PaymentsController.webhook', 'GET PaymentsController.config',
    ].sort());
  });

  it('пользовательские маршруты без токена — 401', async () => {
    for (const [m, url] of [['get', '/api/auth/me'], ['get', '/api/orders/my'], ['post', '/api/orders'], ['get', '/api/orders/00000000-0000-4000-8000-000000000000']]) {
      expect((await send(m, url)).status).toBe(401);
    }
  });
});

describe('Подделка JWT', () => {
  const secret = () => process.env.JWT_ACCESS_SECRET!;
  const base = () => ({ sub: user.userId, role: 'ADMIN', typ: 'access' });
  it('alg=none — 401', async () => {
    const h = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const p = Buffer.from(JSON.stringify({ ...base(), iss: 'sam777-api', aud: 'sam777', exp: Math.floor(Date.now() / 1000) + 600 })).toString('base64url');
    expect((await send('get', '/api/admin/dashboard', `${h}.${p}.`)).status).toBe(401);
  });
  it('чужой секрет — 401', async () => {
    const t = jwt.sign(base(), 'attacker-secret-0123456789abcdefghijklmnop', { algorithm: 'HS256', issuer: 'sam777-api', audience: 'sam777', expiresIn: 600 });
    expect((await send('get', '/api/admin/dashboard', t)).status).toBe(401);
  });
  it('подменённый payload (role: ADMIN) у токена пользователя — 401', async () => {
    const [h, , s] = user.token.split('.');
    const p = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(user.token.split('.')[1], 'base64url').toString()), role: 'ADMIN' })).toString('base64url');
    expect((await send('get', '/api/admin/dashboard', `${h}.${p}.${s}`)).status).toBe(401);
  });
  it('даже корректно подписанный токен с role=ADMIN не даёт прав USER (роль берётся из БД) — 403', async () => {
    const t = jwt.sign(base(), secret(), { algorithm: 'HS256', issuer: 'sam777-api', audience: 'sam777', expiresIn: 600 });
    expect((await send('get', '/api/admin/dashboard', t)).status).toBe(403);
  });
  it('истёкший токен и неверная аудитория — 401', async () => {
    const expired = jwt.sign({ ...base(), role: 'USER', exp: Math.floor(Date.now() / 1000) - 10 }, secret(), { algorithm: 'HS256', issuer: 'sam777-api', audience: 'sam777' });
    const wrongAud = jwt.sign({ ...base(), role: 'USER' }, secret(), { algorithm: 'HS256', issuer: 'sam777-api', audience: 'other', expiresIn: 600 });
    expect((await send('get', '/api/auth/me', expired)).status).toBe(401);
    expect((await send('get', '/api/auth/me', wrongAud)).status).toBe(401);
  });
});

describe('IDOR', () => {
  it('чужой заказ не виден и не отменяется (404), в «моих заказах» его нет', async () => {
    const p = await productBySku('SAM-006');
    const created = await http().post('/api/orders').set('Authorization', `Bearer ${user.token}`).set('Idempotency-Key', idemKey()).send(checkoutBody([{ productId: p.id, quantity: 1 }]));
    expect(created.status).toBe(201);
    const other = await registerUser(app);
    expect((await http().get(`/api/orders/${created.body.id}`).set('Authorization', `Bearer ${other.token}`)).status).toBe(404);
    expect((await http().post(`/api/orders/${created.body.id}/cancel`).set('Authorization', `Bearer ${other.token}`)).status).toBe(404);
    const mine = await http().get('/api/orders/my').set('Authorization', `Bearer ${other.token}`);
    expect(mine.body.items).toHaveLength(0);
    expect((await http().get(`/api/orders/${created.body.id}`).set('Authorization', `Bearer ${user.token}`)).status).toBe(200);
  });
  it('ID заказа не перебирается: числовой/неверный id — 400', async () => {
    expect((await http().get('/api/orders/1001').set('Authorization', `Bearer ${user.token}`)).status).toBe(400);
  });
});

describe('Инъекции и XSS', () => {
  it.each([
    "' OR 1=1 --", '"; DROP TABLE "Product"; --', "%' UNION SELECT phone, \"passwordHash\" FROM \"User\" --", '\\x27 OR 1=1', '%%%%%%', '_____',
  ])('SQLi в поиске безопасна: %s', async (q) => {
    const r = await http().get('/api/products').query({ q });
    expect(r.status).toBe(200);
    expect(r.body.items.length).toBe(0);
    expect(JSON.stringify(r.body)).not.toMatch(/argon2|passwordHash/);
  });
  it('таблицы целы после попыток', async () => {
    const r = await http().get('/api/products');
    expect(r.body.total).toBe(6);
  });
  it('SQLi в сортировке/категории/id — 400', async () => {
    expect((await http().get('/api/products').query({ sort: 'price; DROP TABLE "Order"' })).status).toBe(400);
    expect((await http().get('/api/products').query({ category: "' OR '1'='1" })).status).toBe(400);
    expect((await http().get('/api/products/1 OR 1=1')).status).toBe(400);
    expect((await http().get('/api/products').query({ ids: '1,2) OR (1=1' })).status).toBe(400);
  });
  it('лишние/неизвестные query-параметры отклоняются', async () => {
    expect((await http().get('/api/products').query({ deletedAt: 'null' })).status).toBe(400);
  });
  it('XSS-пейлоады в полях заказа отклоняются', async () => {
    const p = await productBySku('SAM-006');
    for (const patch of [{ address: '<img src=x onerror=alert(1)>' }, { comment: '<script>alert(document.cookie)</script>' }, { city: '`${alert(1)}`' }, { customerName: 'javascript:alert(1)' }]) {
      const r = await http().post('/api/orders').set('Authorization', `Bearer ${user.token}`).set('Idempotency-Key', idemKey()).send(checkoutBody([{ productId: p.id, quantity: 1 }], patch));
      expect(r.status).toBe(400);
    }
  });
  it('ReDoS: длинные строки обрабатываются быстро', async () => {
    const t = Date.now();
    const r = await http().get('/api/products').query({ q: 'a'.repeat(100) });
    expect(r.status).toBe(200);
    await http().post('/api/auth/login').set('X-Forwarded-For', nextIp()).send({ phone: '+998' + '9'.repeat(5000), password: 'x' });
    expect(Date.now() - t).toBeLessThan(2000);
  });
});

describe('Prototype pollution и размер тела', () => {
  it.each([
    '{"__proto__":{"isAdmin":true},"phone":"+998901234567","password":"x"}',
    '{"constructor":{"prototype":{"isAdmin":true}},"phone":"+998901234567","password":"x"}',
    '{"phone":"+998901234567","password":"x","a":{"b":{"__proto__":{"polluted":1}}}}',
  ])('%s → 400', async (raw) => {
    const r = await http().post('/api/auth/login').set('X-Forwarded-For', nextIp()).set('Content-Type', 'application/json').send(raw);
    expect(r.status).toBe(400);
    expect(({} as Record<string, unknown>).isAdmin).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
  it('тело > 100 КБ — 413', async () => {
    const r = await http().post('/api/auth/login').set('X-Forwarded-For', nextIp()).send({ phone: '+998901234567', password: 'x'.repeat(200 * 1024) });
    expect(r.status).toBe(413);
  });
  it('огромный массив (атака на Zod GHSA-mrhx-c7xc-m3w5) — 400 до валидации, быстро', async () => {
    // 101 неверных строк и 5000 «мусорных» элементов (~10 КБ — меньше лимита тела, доходит до guard)
    for (const items of [Array.from({ length: 101 }, () => ({ productId: 'x', quantity: -1 })), Array(5000).fill(0)]) {
      const t = Date.now();
      const r = await http().post('/api/cart/quote').set('X-Forwarded-For', nextIp()).send({ items });
      expect(r.status).toBe(400);
      expect(Date.now() - t).toBeLessThan(1000);
    }
    const ok = await http().post('/api/cart/quote').set('X-Forwarded-For', nextIp()).send({ items: [] });
    expect(ok.status).not.toBe(500);
  });
  it('битый JSON — 400 без стека', async () => {
    const r = await http().post('/api/auth/login').set('X-Forwarded-For', nextIp()).set('Content-Type', 'application/json').send('{"phone":');
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).not.toMatch(/at .*\.js|node_modules|SyntaxError/);
  });
});

describe('HTTP-заголовки и CORS', () => {
  it('строгие заголовки безопасности', async () => {
    const r = await http().get('/api/health');
    expect(r.status).toBe(200);
    expect(r.headers['content-security-policy']).toContain("default-src 'none'");
    expect(r.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(r.headers['strict-transport-security']).toMatch(/max-age=\d{8}/);
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['x-frame-options']).toBe('DENY');
    expect(r.headers['referrer-policy']).toBe('no-referrer');
    expect(r.headers['x-powered-by']).toBeUndefined();
    expect(r.headers['cache-control']).toContain('no-store');
  });
  it('CORS: чужой origin не получает разрешения, свой — получает', async () => {
    const evil = await http().options('/api/products').set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'GET');
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
    const ok = await http().options('/api/products').set('Origin', ORIGIN).set('Access-Control-Request-Method', 'GET');
    expect(ok.headers['access-control-allow-origin']).toBe(ORIGIN);
    expect(ok.headers['access-control-allow-credentials']).toBe('true');
  });
  it('ошибки 404 не раскрывают внутренности', async () => {
    const r = await http().get('/api/../../etc/passwd');
    expect([400, 404]).toContain(r.status);
    expect(JSON.stringify(r.body)).not.toMatch(/root:|node_modules/);
  });
});

describe('Пагинация', () => {
  it('limit > 100 — 400, корректная пагинация работает', async () => {
    expect((await http().get('/api/products').query({ limit: 1000 })).status).toBe(400);
    expect((await http().get('/api/products').query({ page: 0 })).status).toBe(400);
    const r = await http().get('/api/products').query({ limit: 2, page: 2 });
    expect(r.status).toBe(200); expect(r.body.items).toHaveLength(2); expect(r.body.total).toBe(6);
  });
});

describe('Минимальные права БД', () => {
  it('пользователь приложения не может менять/удалять аудит-лог и схему', async () => {
    const appDb = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    try {
      await expect(appDb.$executeRawUnsafe('DELETE FROM "AuditLog"')).rejects.toThrow(/permission denied/);
      await expect(appDb.$executeRawUnsafe('UPDATE "AuditLog" SET action = \'x\'')).rejects.toThrow(/permission denied/);
      await expect(appDb.$executeRawUnsafe('TRUNCATE "AuditLog"')).rejects.toThrow(/permission denied/);
      await expect(appDb.$executeRawUnsafe('DROP TABLE "Product"')).rejects.toThrow();
      await expect(appDb.$executeRawUnsafe('CREATE TABLE x (id int)')).rejects.toThrow(/permission denied/);
      await expect(appDb.$queryRawUnsafe('SELECT * FROM "_prisma_migrations"')).rejects.toThrow(/permission denied/);
    } finally { await appDb.$disconnect(); }
  });
  it('CHECK в БД не даёт уйти остатку в минус даже в обход приложения', async () => {
    const appDb = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    try { await expect(appDb.$executeRawUnsafe('UPDATE "Product" SET stock = -1 WHERE id = 1')).rejects.toThrow(/check/i); }
    finally { await appDb.$disconnect(); }
  });
});
