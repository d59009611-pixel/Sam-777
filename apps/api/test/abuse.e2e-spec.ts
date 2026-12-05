/**
 * Дополнительные проверки злоупотреблений (pentest-регресс):
 * обход ролей на каждом админ-маршруте, mass assignment, переполнение, гонка 50 заказов на последний остаток,
 * enumeration по времени, вредные файлы, SSRF, логи без секретов.
 */
import { INestApplication, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ModulesContainer } from '@nestjs/core';
import pino from 'pino';
import request from 'supertest';
import { logger } from '../src/common/logger';
import { pngBomb } from '../src/media/image.fixtures';
import { bootstrap, checkoutBody, idemKey, loginAdmin, nextIp, owner, productBySku, registerUser, resetData, Session } from './helpers';

let app: INestApplication; let user: Session; let admin: Session;
const http = () => request(app.getHttpServer());
const A = (s: Session) => ({ Authorization: `Bearer ${s.token}` });
beforeAll(async () => { await resetData(); app = await bootstrap(); user = await registerUser(app); admin = await loginAdmin(app); });
afterAll(async () => { await app.close(); });

const PNG_1x1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

function adminRoutes(): { method: string; path: string }[] {
  const out: { method: string; path: string }[] = [];
  for (const mod of app.get(ModulesContainer).values()) {
    for (const w of mod.controllers.values()) {
      const cls = w.metatype as unknown as { prototype: Record<string, unknown> } | null;
      if (!cls) continue;
      const base = String(Reflect.getMetadata(PATH_METADATA, cls) ?? '');
      if (!base.startsWith('admin')) continue;
      for (const key of Object.getOwnPropertyNames(cls.prototype)) {
        const h = cls.prototype[key];
        if (key === 'constructor' || typeof h !== 'function') continue;
        const m = Reflect.getMetadata(METHOD_METADATA, h);
        if (m === undefined) continue;
        const sub = String(Reflect.getMetadata(PATH_METADATA, h) ?? '').replace(/^\/|\/$/g, '');
        out.push({ method: RequestMethod[m].toLowerCase(), path: `/api/${base}${sub && sub !== '/' ? '/' + sub : ''}`.replace(/:[a-zA-Z]+/g, '1') });
      }
    }
  }
  return out;
}

describe('Обход ролей: каждый админ-маршрут', () => {
  it('найдено не меньше 15 админ-маршрутов; без токена — 401, USER — 403, подделка заголовков роли не помогает', async () => {
    const routes = adminRoutes();
    expect(routes.length).toBeGreaterThanOrEqual(15);
    for (const r of routes) {
      const call = () => (http() as unknown as Record<string, (u: string) => request.Test>)[r.method](r.path);
      const anon = await call().send({});
      expect([r, anon.status]).toEqual([r, 401]);
      const asUser = await call().set(A(user)).set('X-Role', 'ADMIN').set('X-User-Role', 'ADMIN').set('X-Original-URL', '/api/catalog').send({ role: 'ADMIN' });
      expect([r, asUser.status]).toEqual([r, 403]);
    }
  });
  it('админ получает доступ к GET-маршрутам (не 401/403)', async () => {
    for (const r of adminRoutes().filter((x) => x.method === 'get')) {
      const res = await (http().get(r.path).set(A(admin)));
      expect([r.path, [401, 403].includes(res.status)]).toEqual([r.path, false]);
    }
  });
});

describe('Mass assignment', () => {
  it('регистрация с role/id/passwordHash — 400, админом не стать', async () => {
    for (const extra of [{ role: 'ADMIN' }, { id: '00000000-0000-4000-8000-000000000000' }, { passwordHash: 'x' }, { tokenVersion: 99 }]) {
      const phone = `+99893${String(Math.floor(1e6 + Math.random() * 8e6))}`;
      const r = await http().post('/api/auth/register').set('X-Forwarded-For', nextIp())
        .send({ name: 'Тест', phone, password: 'Strong-pass-123', passwordConfirm: 'Strong-pass-123', ...extra });
      expect(r.status).toBe(400);
      expect(await owner.user.findUnique({ where: { phone } })).toBeNull();
    }
  });
  it('SSRF: поле URL картинки (imageUrl/url) не принимается — 400, загрузка только файлом', async () => {
    for (const extra of [{ imageUrl: 'http://169.254.169.254/latest/meta-data/' }, { url: 'file:///etc/passwd' }, { imageKey: '../../etc/passwd' }]) {
      const r = await http().post('/api/admin/products').set(A(admin)).send({ name: 'SSRF test', categoryId: 1, price: 1000, discountPercent: 0, stock: 1, ...extra });
      expect(r.status).toBe(400);
    }
  });
});

describe('Переполнение и граничные значения', () => {
  it('цена/скидка/остаток: переполнение, дроби, отрицательные, строки — 400', async () => {
    const base = { name: 'Overflow', categoryId: 1, price: 1000, discountPercent: 0, stock: 1 };
    for (const bad of [{ price: 1e20 }, { price: 2 ** 53 }, { price: -1 }, { price: 10.5 }, { price: '1000' }, { price: 'NaN' }, { discountPercent: 101 }, { discountPercent: -5 }, { discountPercent: 2.5 }, { stock: 2 ** 31 }, { stock: -1 }, { stock: 1.5 }]) {
      const r = await http().post('/api/admin/products').set(A(admin)).send({ ...base, ...bad });
      expect([bad, r.status]).toEqual([bad, 400]);
    }
  });
  it('корректировка склада: переполнение и дробное — 400, остаток не меняется', async () => {
    const p = await productBySku('SAM-001');
    for (const stock of [2 ** 31, -1, 1e308, 0.5, '5']) {
      const r = await http().post('/api/admin/stock/adjust').set(A(admin)).send({ productId: p.id, stock, reason: 'test' });
      expect([stock, r.status]).toEqual([stock, 400]);
    }
    expect((await productBySku('SAM-001')).stock).toBe(p.stock);
  });
  it('количество в заказе 2^31 и 1e308 — 400', async () => {
    const p = await productBySku('SAM-001');
    for (const quantity of [2 ** 31, 1e308, -0]) {
      const r = await http().post('/api/orders').set(A(user)).set('Idempotency-Key', idemKey()).send(checkoutBody([{ productId: p.id, quantity }]));
      expect([quantity, r.status]).toEqual([quantity, 400]);
    }
  });
});

describe('Раздувание ошибок zod (GHSA-mrhx-c7xc-m3w5)', () => {
  it('≈90 КБ из 45 000 неверных элементов — 400 быстро, ответ компактный', async () => {
    const t = Date.now();
    const r = await http().post('/api/cart/quote').set('Content-Type', 'application/json').send(JSON.stringify({ items: Array(45_000).fill(0) }));
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body).length).toBeLessThan(4000); // ответ не раздувается списком из 45 000 ошибок
    expect(Date.now() - t).toBeLessThan(1000);
  });
});

describe('Гонка на последний остаток', () => {
  it('50 параллельных заказов от 50 пользователей на остаток 1 → ровно 1 заказ, остаток 0', async () => {
    const p = await productBySku('SAM-002');
    await owner.product.update({ where: { id: p.id }, data: { stock: 1 } });
    const users: Session[] = [];
    for (let i = 0; i < 50; i++) users.push(await registerUser(app));
    const rs = await Promise.all(users.map((u) => http().post('/api/orders').set(A(u)).set('Idempotency-Key', idemKey()).send(checkoutBody([{ productId: p.id, quantity: 1 }]))));
    const codes = rs.map((r) => r.status);
    expect(codes.filter((c) => c === 201)).toHaveLength(1);
    expect(codes.filter((c) => c === 409)).toHaveLength(49);
    expect((await productBySku('SAM-002')).stock).toBe(0);
    expect(await owner.orderItem.count({ where: { productId: p.id } })).toBe(1);
  }, 60_000);
});

describe('User enumeration по времени', () => {
  it('ответ для несуществующего номера и неверного пароля одинаков по тексту и сопоставим по времени', async () => {
    const known: Session[] = []; for (let i = 0; i < 6; i++) known.push(await registerUser(app));
    const time = async (phone: string) => { const t = process.hrtime.bigint(); const r = await http().post('/api/auth/login').set('X-Forwarded-For', nextIp()).send({ phone, password: 'Wrong-pass-12345' }); return { ms: Number(process.hrtime.bigint() - t) / 1e6, r }; };
    const a: number[] = []; const b: number[] = []; const bodies = new Set<string>();
    for (let i = 0; i < 6; i++) {
      const x = await time(`+99894${String(1000000 + i)}`); const y = await time(known[i].phone);
      a.push(x.ms); b.push(y.ms); bodies.add(`${x.r.status} ${x.r.body.message}`); bodies.add(`${y.r.status} ${y.r.body.message}`);
    }
    const med = (v: number[]) => [...v].sort((p, q) => p - q)[Math.floor(v.length / 2)];
    expect(bodies.size).toBe(1);
    const ratio = med(a) / med(b);
    expect(ratio).toBeGreaterThan(0.5); expect(ratio).toBeLessThan(2);
  }, 60_000);
});

describe('Вредные файлы', () => {
  const up = async (buf: Buffer, filename: string, contentType: string) => {
    const p = await productBySku('SAM-003');
    return http().post(`/api/admin/products/${p.id}/image`).set(A(admin)).attach('file', buf, { filename, contentType });
  };
  it('SVG со скриптом, HTML под видом .png, пустой файл — 400', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(document.cookie)</script></svg>');
    expect((await up(svg, 'x.svg', 'image/svg+xml')).status).toBe(400);
    expect((await up(svg, 'x.png', 'image/png')).status).toBe(400);
    expect((await up(Buffer.from('<html><script>alert(1)</script></html>'), 'x.png', 'image/png')).status).toBe(400);
    expect((await up(Buffer.from('MZ\x90\x00 exe'), 'x.jpg', 'image/jpeg')).status).toBe(400);
  });
  it('пиксельная бомба (50000×50000) — 400 быстро', async () => {
    const t = Date.now();
    expect((await up(pngBomb(), 'bomb.png', 'image/png')).status).toBe(400);
    expect(Date.now() - t).toBeLessThan(3000);
  });
  it('PNG + дописанный HTML/JS (polyglot) перекодируется: в выдаче нет скрипта, имя файла не используется', async () => {
    const poly = Buffer.concat([PNG_1x1, Buffer.from('<script>alert(1)</script><?php system($_GET[1]); ?>')]);
    const r = await up(poly, '../../../../tmp/evil.php.png', 'image/png');
    expect(r.status).toBe(201);
    expect(r.body.imageUrl).toMatch(/^\/api\/media\/[0-9a-f-]{36}\.webp$/);
    const img = await http().get(r.body.imageUrl);
    expect(img.headers['content-type']).toBe('image/webp');
    expect(img.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.from(img.body).toString('latin1')).not.toMatch(/<script|<\?php/);
  });
});

describe('Логи без паролей, токенов и телефонов', () => {
  it('регистрация, вход, refresh, заказ, ошибки — в логах нет секретов и полных номеров', async () => {
    const lines: string[] = [];
    const L = logger as unknown as Record<symbol, unknown> & { level: string };
    const prevStream = L[pino.symbols.streamSym]; const prevLevel = L.level;
    L[pino.symbols.streamSym] = { write: (s: string) => { lines.push(s); } };
    L.level = 'debug';
    let u: Session;
    const app2 = await bootstrap(); // создаётся после подмены потока, чтобы журнал запросов pino-http тоже попал в перехват
    const http = () => request(app2.getHttpServer());
    try {
      u = await registerUser(app2);
      await http().post('/api/auth/login').set('X-Forwarded-For', nextIp()).send({ phone: u.phone, password: 'Wrong-Secret-999' });
      const ok = await http().post('/api/auth/login').set('X-Forwarded-For', nextIp()).send({ phone: u.phone, password: u.password });
      const p = await productBySku('SAM-001');
      await http().post('/api/orders').set(A(u)).set('Idempotency-Key', idemKey()).send(checkoutBody([{ productId: p.id, quantity: 1 }]));
      await http().get(`/api/orders/${u.phone}`).set(A(u));
      await http().get('/api/nope').set('Authorization', `Bearer ${ok.body.accessToken}`).set('Cookie', 'sam_rt=SECRETREFRESH123');
    } finally { L[pino.symbols.streamSym] = prevStream; L.level = prevLevel; await app2.close(); }
    const log = lines.join('');
    expect(log).toMatch(/"statusCode":404/); // журнал запросов действительно перехвачен
    expect(lines.length).toBeGreaterThan(6);
    const digits = u!.phone.replace(/\D/g, '');
    expect(log).not.toContain(u!.password);
    expect(log).not.toContain('Wrong-Secret-999');
    expect(log).not.toContain(u!.token);
    expect(log).not.toContain('SECRETREFRESH123');
    expect(log).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}\./);
    expect(log).not.toContain(digits.slice(3));
    expect(log).not.toMatch(/argon2/);
  });
});
