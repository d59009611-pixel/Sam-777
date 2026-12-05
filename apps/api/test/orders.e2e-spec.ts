import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DELIVERY_FEE } from '@sam777/shared';
import { bootstrap, checkoutBody, idemKey, loginAdmin, owner, productBySku, registerUser, resetData, Session } from './helpers';

let app: INestApplication; let user: Session; let admin: Session;
const http = () => request(app.getHttpServer());
const order = (s: Session, body: object, key = idemKey()) => http().post('/api/orders').set('Authorization', `Bearer ${s.token}`).set('Idempotency-Key', key).send(body);
beforeAll(async () => { await resetData(); app = await bootstrap(); admin = await loginAdmin(app); });
// у каждого теста свой покупатель: лимит 10 заказов/мин на пользователя проверяется отдельно
beforeEach(async () => { user = await registerUser(app); });
afterAll(async () => { await app.close(); });

describe('Цены считает только сервер', () => {
  it('итог = цена из БД × кол-во + доставка 30 000', async () => {
    const p = await productBySku('SAM-001');
    const r = await order(user, checkoutBody([{ productId: p.id, quantity: 2 }]));
    expect(r.status).toBe(201);
    expect(r.body.itemsTotal).toBe(p.finalPrice * 2);
    expect(r.body.deliveryFee).toBe(DELIVERY_FEE);
    expect(r.body.total).toBe(p.finalPrice * 2 + DELIVERY_FEE);
    expect(r.body.number).toBeGreaterThanOrEqual(1001);
    expect(r.body.status).toBe('NEW');
  });
  it.each([
    ['цена в позиции', (id: number) => checkoutBody([{ productId: id, quantity: 1, price: 1 } as never])],
    ['итог в заказе', (id: number) => checkoutBody([{ productId: id, quantity: 1 }], { total: 1 })],
    ['скидка', (id: number) => checkoutBody([{ productId: id, quantity: 1 }], { discountPercent: 90 })],
    ['доставка', (id: number) => checkoutBody([{ productId: id, quantity: 1 }], { deliveryFee: 0 })],
    ['статус', (id: number) => checkoutBody([{ productId: id, quantity: 1 }], { status: 'COMPLETED' })],
    ['статус оплаты', (id: number) => checkoutBody([{ productId: id, quantity: 1 }], { paymentStatus: 'PAID' })],
    ['userId', (id: number) => checkoutBody([{ productId: id, quantity: 1 }], { userId: '00000000-0000-4000-8000-000000000000' })],
  ])('подмена (%s) — 400', async (_t, mk) => {
    const p = await productBySku('SAM-001');
    expect((await order(user, mk(p.id))).status).toBe(400);
  });
  it('quote тоже считает по БД и игнорирует нечего — лишние поля 400', async () => {
    const p = await productBySku('SAM-002');
    const r = await http().post('/api/cart/quote').send({ items: [{ productId: p.id, quantity: 1 }] });
    expect(r.status).toBe(200); expect(r.body.total).toBe(p.finalPrice + DELIVERY_FEE);
    expect((await http().post('/api/cart/quote').send({ items: [{ productId: p.id, quantity: 1, price: 1 }] })).status).toBe(400);
  });
  it('скидка из админки применяется на сервере', async () => {
    const p = await productBySku('SAM-003');
    const upd = await http().patch(`/api/admin/products/${p.id}`).set('Authorization', `Bearer ${admin.token}`).send({ discountPercent: 10 });
    expect(upd.status).toBe(200); expect(upd.body.finalPrice).toBe(585000);
    const r = await order(user, checkoutBody([{ productId: p.id, quantity: 1 }]));
    expect(r.body.items[0].finalUnitPrice).toBe(585000); expect(r.body.total).toBe(585000 + DELIVERY_FEE);
  });
});

describe('Количество', () => {
  it.each([[0], [-1], [1.5], [100], ['1'], [null], [1e309]])('quantity=%p — 400', async (q) => {
    const p = await productBySku('SAM-001');
    expect((await order(user, checkoutBody([{ productId: p.id, quantity: q as number }]))).status).toBe(400);
  });
  it('дубли позиций, пустая корзина, несуществующий/отрицательный товар', async () => {
    const p = await productBySku('SAM-001');
    expect((await order(user, checkoutBody([{ productId: p.id, quantity: 1 }, { productId: p.id, quantity: 1 }]))).status).toBe(400);
    expect((await order(user, checkoutBody([]))).status).toBe(400);
    expect((await order(user, checkoutBody([{ productId: -5, quantity: 1 }]))).status).toBe(400);
    expect((await order(user, checkoutBody([{ productId: 999999, quantity: 1 }]))).status).toBe(409);
  });
  it('больше, чем на складе — 409, остаток не меняется', async () => {
    const p = await productBySku('SAM-002');
    expect((await order(user, checkoutBody([{ productId: p.id, quantity: p.stock + 1 }]))).status).toBe(409);
    expect((await productBySku('SAM-002')).stock).toBe(p.stock);
  });
});

describe('Идемпотентность', () => {
  it('без ключа — 400; повтор — тот же заказ (200, Idempotent-Replayed), склад списан один раз; другое тело — 422', async () => {
    const p = await productBySku('SAM-005');
    expect((await http().post('/api/orders').set('Authorization', `Bearer ${user.token}`).send(checkoutBody([{ productId: p.id, quantity: 1 }]))).status).toBe(400);
    const key = idemKey(); const body = checkoutBody([{ productId: p.id, quantity: 2 }]);
    const a = await order(user, body, key); const b = await order(user, body, key);
    expect(a.status).toBe(201); expect(b.status).toBe(200);
    expect(b.headers['idempotent-replayed']).toBe('true'); expect(b.body.id).toBe(a.body.id);
    expect((await productBySku('SAM-005')).stock).toBe(p.stock - 2);
    expect((await order(user, checkoutBody([{ productId: p.id, quantity: 3 }]), key)).status).toBe(422);
  });
  it('параллельная двойная отправка с одним ключом создаёт один заказ', async () => {
    const p = await productBySku('SAM-005'); const key = idemKey(); const body = checkoutBody([{ productId: p.id, quantity: 1 }]);
    const rs = await Promise.all(Array.from({ length: 5 }, () => order(user, body, key)));
    const ids = new Set(rs.map((r) => r.body.id));
    expect(rs.every((r) => [200, 201].includes(r.status))).toBe(true);
    expect(ids.size).toBe(1);
    expect(await owner.order.count({ where: { idempotencyKey: key } })).toBe(1);
    expect((await productBySku('SAM-005')).stock).toBe(p.stock - 1);
  });
  it('тот же ключ у другого пользователя — независимый заказ', async () => {
    const p = await productBySku('SAM-005'); const key = idemKey(); const other = await registerUser(app);
    const a = await order(user, checkoutBody([{ productId: p.id, quantity: 1 }]), key);
    const b = await order(other, checkoutBody([{ productId: p.id, quantity: 1 }]), key);
    expect(a.status).toBe(201); expect(b.status).toBe(201); expect(a.body.id).not.toBe(b.body.id);
  });
});

describe('Гонка на складе', () => {
  it('15 параллельных заказов на остаток 3 → ровно 3 успешных, остаток 0', async () => {
    const p = await productBySku('SAM-004');
    expect(p.stock).toBe(3);
    const users: Session[] = [];
    for (let i = 0; i < 15; i++) users.push(await registerUser(app));
    const rs = await Promise.all(users.map((u) => order(u, checkoutBody([{ productId: p.id, quantity: 1 }]))));
    const codes = rs.map((r) => r.status);
    expect(codes.filter((c) => c === 201)).toHaveLength(3);
    expect(codes.filter((c) => c === 409)).toHaveLength(12);
    const after = await productBySku('SAM-004');
    expect(after.stock).toBe(0);
    const moves = await owner.stockMovement.aggregate({ where: { productId: p.id, type: 'ORDER' }, _sum: { delta: true } });
    expect(moves._sum.delta).toBe(-3);
  });
});

describe('Статусы заказа', () => {
  it('машина статусов и возврат на склад при отмене', async () => {
    const p = await productBySku('SAM-001');
    const r = await order(user, checkoutBody([{ productId: p.id, quantity: 2 }]));
    const id = r.body.id; const set = (status: string, s: Session = admin) => http().patch(`/api/admin/orders/${id}/status`).set('Authorization', `Bearer ${s.token}`).send({ status });
    expect((await set('ASSEMBLING', user)).status).toBe(403);
    expect((await set('COMPLETED')).status).toBe(409);
    expect((await set('HACKED')).status).toBe(400);
    expect((await set('ASSEMBLING')).status).toBe(200);
    expect((await http().post(`/api/orders/${id}/cancel`).set('Authorization', `Bearer ${user.token}`)).status).toBe(409);
    expect((await set('DELIVERING')).status).toBe(200);
    const before = (await productBySku('SAM-001')).stock;
    expect((await set('CANCELLED')).status).toBe(200);
    expect((await productBySku('SAM-001')).stock).toBe(before + 2);
    expect((await set('NEW')).status).toBe(409);
    expect((await set('CANCELLED')).status).toBe(409);
  });
  it('пользователь отменяет свой новый заказ, остаток возвращается', async () => {
    const p = await productBySku('SAM-006');
    const r = await order(user, checkoutBody([{ productId: p.id, quantity: 3 }]));
    expect((await productBySku('SAM-006')).stock).toBe(p.stock - 3);
    const c = await http().post(`/api/orders/${r.body.id}/cancel`).set('Authorization', `Bearer ${user.token}`);
    expect(c.status).toBe(200);
    expect((await productBySku('SAM-006')).stock).toBe(p.stock);
  });
  it('лимит заказов в минуту на пользователя', async () => {
    const u = await registerUser(app); const p = await productBySku('SAM-002'); let last = 0;
    for (let i = 0; i < 11; i++) last = (await order(u, checkoutBody([{ productId: p.id, quantity: 1 }]))).status;
    expect(last).toBe(429);
  });
});
