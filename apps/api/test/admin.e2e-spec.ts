import { INestApplication } from '@nestjs/common';
import { promises as fs } from 'fs';
import path from 'path';
import sharp from 'sharp';
import request from 'supertest';
import { pngBomb } from '../src/media/image.fixtures';
import { bootstrap, checkoutBody, idemKey, loginAdmin, owner, productBySku, registerUser, resetData, Session } from './helpers';

let app: INestApplication; let admin: Session; let user: Session;
const http = () => request(app.getHttpServer());
const A = () => ({ Authorization: `Bearer ${admin.token}` });
beforeAll(async () => { await resetData(); app = await bootstrap(); admin = await loginAdmin(app); user = await registerUser(app); });
afterAll(async () => { await app.close(); });

describe('Товары', () => {
  it('создание: артикул SAM-007 по порядку, цена со скидкой, аудит', async () => {
    const cat = await owner.category.findFirstOrThrow({ where: { slug: 'osveshchenie' } });
    const r = await http().post('/api/admin/products').set(A()).send({ name: 'LED-подсветка салона', categoryId: cat.id, price: 200000, discountPercent: 15, stock: 10, status: 'PUBLISHED' });
    expect(r.status).toBe(201);
    expect(r.body.sku).toBe('SAM-007'); expect(r.body.finalPrice).toBe(170000);
    const audit = await owner.auditLog.findFirst({ where: { action: 'product.create', actorId: admin.userId } });
    expect(audit).not.toBeNull();
    expect((await http().get('/api/products').query({ q: 'LED' })).body.total).toBe(1);
  });
  it('дубликат артикула — 409, mass assignment — 400', async () => {
    const cat = await owner.category.findFirstOrThrow();
    expect((await http().post('/api/admin/products').set(A()).send({ name: 'Дубль', sku: 'SAM-001', categoryId: cat.id, price: 1000 })).status).toBe(409);
    const p = await productBySku('SAM-001');
    for (const body of [{ soldCount: 999 }, { finalPrice: 1 }, { stock: 1000 }, { deletedAt: null }, { id: 99 }, { imageKey: '../../etc/passwd' }]) {
      expect((await http().patch(`/api/admin/products/${p.id}`).set(A()).send(body)).status).toBe(400);
    }
  });
  it('XSS в названии — 400; дробная/отрицательная цена — 400', async () => {
    const cat = await owner.category.findFirstOrThrow();
    expect((await http().post('/api/admin/products').set(A()).send({ name: '<svg onload=alert(1)>', categoryId: cat.id, price: 1000 })).status).toBe(400);
    expect((await http().post('/api/admin/products').set(A()).send({ name: 'Товар', categoryId: cat.id, price: 10.5 })).status).toBe(400);
    expect((await http().post('/api/admin/products').set(A()).send({ name: 'Товар', categoryId: cat.id, price: -1 })).status).toBe(400);
    expect((await http().post('/api/admin/products').set(A()).send({ name: 'Товар', categoryId: cat.id, price: 1000, discountPercent: 100 })).status).toBe(400);
  });
  it('мягкое удаление скрывает товар из каталога', async () => {
    const p = await productBySku('SAM-007');
    expect((await http().delete(`/api/admin/products/${p.id}`).set(A())).status).toBe(204);
    expect((await http().get(`/api/products/${p.id}`)).status).toBe(404);
    expect((await http().get('/api/admin/products').set(A())).body.items.find((x: { id: number }) => x.id === p.id)).toBeUndefined();
  });
});

describe('Загрузка фото', () => {
  const up = (id: number, buf: Buffer, filename: string, contentType: string) =>
    http().post(`/api/admin/products/${id}/image`).set(A()).attach('file', buf, { filename, contentType });
  it('JPEG c EXIF → webp без EXIF, случайное имя, отдача с nosniff', async () => {
    const p = await productBySku('SAM-002');
    const jpg = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#2a2' } }).jpeg().withExif({ IFD0: { Copyright: 'GPS-LEAK-123' } }).toBuffer();
    const r = await up(p.id, jpg, 'my photo.jpg', 'image/jpeg');
    expect(r.status).toBe(201);
    expect(r.body.imageUrl).toMatch(/^\/api\/media\/[a-f0-9-]{36}\.webp$/);
    const key = r.body.imageUrl.split('/').pop();
    const stored = await fs.readFile(path.join(process.env.UPLOAD_DIR!, key));
    expect((await sharp(stored).metadata()).exif).toBeUndefined();
    const m = await http().get(r.body.imageUrl).buffer(true);
    expect(m.status).toBe(200);
    expect(m.headers['content-type']).toBe('image/webp');
    expect(m.headers['x-content-type-options']).toBe('nosniff');
    expect(m.headers['content-security-policy']).toContain('sandbox');
  });
  it('PNG принимается', async () => {
    const p = await productBySku('SAM-003');
    const png = await sharp({ create: { width: 32, height: 32, channels: 4, background: '#fff' } }).png().toBuffer();
    expect((await up(p.id, png, 'a.png', 'image/png')).status).toBe(201);
  });
  it.each([
    ['PHP под видом JPG', Buffer.from('<?php system($_GET["c"]); ?>'), 'shell.jpg', 'image/jpeg'],
    ['PHP с двойным расширением', Buffer.from('<?php echo 1; ?>'), 'shell.php.jpg', 'image/jpeg'],
    ['SVG со скриптом', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'), 'x.svg', 'image/svg+xml'],
    ['HTML', Buffer.from('<html><script>alert(1)</script></html>'), 'x.html', 'text/html'],
    ['полиглот JPEG+HTML', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('<script>alert(1)</script>')]), 'p.jpg', 'image/jpeg'],
    ['GIF', Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;'), 'x.gif', 'image/gif'],
    ['PNG-бомба 50000×50000', pngBomb(), 'bomb.png', 'image/png'],
  ])('%s — 400', async (_t, buf, name, ct) => {
    const p = await productBySku('SAM-006');
    const r = await up(p.id, buf as Buffer, name as string, ct as string);
    expect(r.status).toBe(400);
  });
  it('файл > 10 МБ — 413', async () => {
    const p = await productBySku('SAM-006');
    const big = Buffer.alloc(10 * 1024 * 1024 + 10, 0); big[0] = 0xff; big[1] = 0xd8; big[2] = 0xff;
    expect((await up(p.id, big, 'big.jpg', 'image/jpeg')).status).toBe(413);
  });
  it('USER не может загружать — 403; path traversal при чтении — 404', async () => {
    const p = await productBySku('SAM-006');
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } }).png().toBuffer();
    expect((await http().post(`/api/admin/products/${p.id}/image`).set('Authorization', `Bearer ${user.token}`).attach('file', png, 'a.png')).status).toBe(403);
    for (const bad of ['..%2F..%2F..%2Fetc%2Fpasswd', '%2e%2e%2fpackage.json', 'x.webp', 'a'.repeat(36) + '.webp']) {
      expect((await http().get(`/api/media/${bad}`)).status).toBe(404);
    }
  });
});

describe('Категории', () => {
  it('создание со slug, дубликат 409, удаление непустой — 409, пустой — 204', async () => {
    const r = await http().post('/api/admin/categories').set(A()).send({ name: 'Ароматизаторы' });
    expect(r.status).toBe(201); expect(r.body.slug).toBe('aromatizatory');
    expect((await http().post('/api/admin/categories').set(A()).send({ name: 'Ароматизаторы' })).status).toBe(409);
    const kov = await owner.category.findFirstOrThrow({ where: { slug: 'kovriki' } });
    expect((await http().delete(`/api/admin/categories/${kov.id}`).set(A())).status).toBe(409);
    expect((await http().delete(`/api/admin/categories/${r.body.id}`).set(A())).status).toBe(204);
    expect((await http().post('/api/admin/categories').set(A()).send({ name: '<b>x</b>' })).status).toBe(400);
  });
});

describe('Склад и Dashboard (реальные данные)', () => {
  it('приход и корректировка меняют остаток, пишут движение и аудит', async () => {
    const p = await productBySku('SAM-006');
    const r = await http().post('/api/admin/stock/receipt').set(A()).send({ productId: p.id, quantity: 10, note: 'Поставка' });
    expect(r.status).toBe(201); expect(r.body.stock).toBe(p.stock + 10);
    const adj = await http().post('/api/admin/stock/adjust').set(A()).send({ productId: p.id, stock: 2, reason: 'Инвентаризация' });
    expect(adj.status).toBe(201); expect((await productBySku('SAM-006')).stock).toBe(2);
    expect((await http().post('/api/admin/stock/adjust').set(A()).send({ productId: p.id, stock: -5 })).status).toBe(400);
    expect((await http().post('/api/admin/stock/receipt').set(A()).send({ productId: p.id, quantity: 1.5 })).status).toBe(400);
    const stock = await http().get('/api/admin/stock').set(A());
    expect(stock.body.find((x: { sku: string }) => x.sku === 'SAM-006').low).toBe(true);
    expect(await owner.auditLog.count({ where: { action: { in: ['stock.receipt', 'stock.adjust'] } } })).toBeGreaterThanOrEqual(2);
  });
  it('dashboard считает выручку и заказы из БД, отменённые не входят в выручку', async () => {
    const before = (await http().get('/api/admin/dashboard').set(A())).body;
    const p = await productBySku('SAM-002');
    const o1 = await http().post('/api/orders').set('Authorization', `Bearer ${user.token}`).set('Idempotency-Key', idemKey()).send(checkoutBody([{ productId: p.id, quantity: 1 }]));
    const o2 = await http().post('/api/orders').set('Authorization', `Bearer ${user.token}`).set('Idempotency-Key', idemKey()).send(checkoutBody([{ productId: p.id, quantity: 1 }]));
    await http().patch(`/api/admin/orders/${o2.body.id}/status`).set(A()).send({ status: 'CANCELLED' });
    const d = (await http().get('/api/admin/dashboard').set(A())).body;
    expect(d.revenue - before.revenue).toBe(o1.body.total);
    expect(d.ordersCount - before.ordersCount).toBe(2);
    expect(d.daily).toHaveLength(7);
    expect(d.daily[6].revenue).toBeGreaterThanOrEqual(o1.body.total);
    expect(d.lowStock.map((x: { sku: string }) => x.sku)).toEqual(expect.arrayContaining(['SAM-004', 'SAM-006']));
    const orders = await http().get('/api/admin/orders').set(A()).query({ status: 'NEW', limit: 5 });
    expect(orders.status).toBe(200); expect(orders.body.items.length).toBeGreaterThan(0);
    expect(orders.body.items.every((o: { status: string }) => o.status === 'NEW')).toBe(true);
  });
  it('аудит-лог доступен админу и содержит вход администратора', async () => {
    const r = await http().get('/api/admin/audit').set(A());
    expect(r.status).toBe(200);
    expect(r.body.items.some((a: { action: string }) => a.action === 'admin.login')).toBe(true);
  });
});

describe('Фискальные коды (ИКПУ, код упаковки)', () => {
  const IKPU = '10701001001000000';
  it('сохраняются, валидируются и очищаются', async () => {
    const cat = await owner.category.findFirstOrThrow();
    const r = await http().post('/api/admin/products').set(A()).send({ name: 'Фискальный товар', categoryId: cat.id, price: 5000, ikpu: IKPU, packageCode: '1510953' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ ikpu: IKPU, packageCode: '1510953' });
    for (const bad of [{ ikpu: '1070100100100000' }, { ikpu: '107010010010000001' }, { ikpu: '1070100100100000A' }, { ikpu: "10701001001000000' OR 1=1" }, { packageCode: 'abc' }, { packageCode: '-1' }, { ikpu: 10701001001000000 }]) {
      expect((await http().patch(`/api/admin/products/${r.body.id}`).set(A()).send(bad)).status).toBe(400);
    }
    const cleared = await http().patch(`/api/admin/products/${r.body.id}`).set(A()).send({ ikpu: null, packageCode: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body).toMatchObject({ ikpu: null, packageCode: null });
    // публичная витрина не раскрывает служебные коды
    const pub = await http().get('/api/products').query({ q: 'Фискальный' });
    expect(pub.body.items.length).toBeLessThanOrEqual(1);
    for (const it of pub.body.items) expect(it).not.toHaveProperty('ikpu');
  });
  it('копируются в позицию заказа и не меняются при правке товара', async () => {
    const p = await productBySku('SAM-002');
    expect((await http().patch(`/api/admin/products/${p.id}`).set(A()).send({ ikpu: IKPU, packageCode: '1510953' })).status).toBe(200);
    const o = await http().post('/api/orders').set('Authorization', `Bearer ${user.token}`).set('Idempotency-Key', idemKey()).send(checkoutBody([{ productId: p.id, quantity: 1 }]));
    expect(o.status).toBe(201);
    expect(o.body.items[0]).toMatchObject({ ikpu: IKPU, packageCode: '1510953' });
    await http().patch(`/api/admin/products/${p.id}`).set(A()).send({ ikpu: '10701001001000001' });
    const item = await owner.orderItem.findFirstOrThrow({ where: { orderId: o.body.id } });
    expect(item.ikpu).toBe(IKPU);
  });
  it('ограничение в БД отвергает неверный ИКПУ в обход API', async () => {
    const p = await productBySku('SAM-003');
    await expect(owner.product.update({ where: { id: p.id }, data: { ikpu: '123' } })).rejects.toThrow();
  });
});
