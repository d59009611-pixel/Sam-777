import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { signStub } from '../src/payments/stub.provider';
import { bootstrap, checkoutBody, idemKey, owner, productBySku, registerUser, resetData, Session } from './helpers';

let app: INestApplication; let user: Session;
const http = () => request(app.getHttpServer());
const secret = () => process.env.PAYMENT_WEBHOOK_SECRET!;
const hook = (body: object, opts: { secret?: string; ts?: number } = {}) => {
  const raw = JSON.stringify(body); const ts = String(opts.ts ?? Math.floor(Date.now() / 1000));
  return http().post('/api/payments/webhook/stub').set('Content-Type', 'application/json')
    .set('x-stub-timestamp', ts).set('x-stub-signature', signStub(opts.secret ?? secret(), ts, raw)).send(raw);
};
async function onlineOrder() {
  const p = await productBySku('SAM-001');
  const r = await http().post('/api/orders').set('Authorization', `Bearer ${user.token}`).set('Idempotency-Key', idemKey()).send(checkoutBody([{ productId: p.id, quantity: 1 }], { paymentMethod: 'ONLINE' }));
  expect(r.status).toBe(201);
  expect(r.body.paymentStatus).toBe('PENDING');
  const pay = await owner.payment.findFirstOrThrow({ where: { orderId: r.body.id } });
  return { order: r.body, pay };
}

beforeAll(async () => { await resetData(); app = await bootstrap(); user = await registerUser(app); });
afterAll(async () => { await app.close(); });

describe('Webhook платежей', () => {
  it('онлайн-заказ получает ссылку на оплату', async () => {
    const { order, pay } = await onlineOrder();
    expect(order.payment.redirectUrl).toBe(`/pay/${pay.externalId}?order=${order.number}`);
  });
  it('без подписи / неверная подпись / устаревшее время — 401', async () => {
    const { pay } = await onlineOrder();
    const ev = { eventId: 'evt_nosig_000001', paymentId: pay.externalId, status: 'PAID', amount: pay.amount };
    expect((await http().post('/api/payments/webhook/stub').send(ev)).status).toBe(401);
    expect((await hook(ev, { secret: 'forged-secret-xxxxxxxxxxxxxxxxxxxxxxxx' })).status).toBe(401);
    expect((await hook(ev, { ts: Math.floor(Date.now() / 1000) - 3600 })).status).toBe(401);
    expect((await owner.payment.findUniqueOrThrow({ where: { id: pay.id } })).status).toBe('PENDING');
  });
  it('неверная сумма — 400, статус не меняется', async () => {
    const { pay } = await onlineOrder();
    expect((await hook({ eventId: 'evt_amount_00001', paymentId: pay.externalId, status: 'PAID', amount: 1 })).status).toBe(400);
    expect((await owner.payment.findUniqueOrThrow({ where: { id: pay.id } })).status).toBe('PENDING');
  });
  it('успешная оплата идемпотентна: повтор события — duplicate, другое событие — ignored', async () => {
    const { order, pay } = await onlineOrder();
    const ev = { eventId: 'evt_paid_0000001', paymentId: pay.externalId, status: 'PAID', amount: pay.amount };
    const a = await hook(ev); expect(a.status).toBe(200); expect(a.body.status).toBe('processed');
    const b = await hook(ev); expect(b.status).toBe(200); expect(b.body.status).toBe('duplicate');
    const c = await hook({ ...ev, eventId: 'evt_fail_0000001', status: 'FAILED' }); expect(c.body.status).toBe('ignored');
    expect((await owner.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus).toBe('PAID');
    expect(await owner.paymentEvent.count({ where: { eventId: 'evt_paid_0000001' } })).toBe(1);
  });
  it('неизвестный провайдер — 404; кривой JSON при валидной подписи — 400', async () => {
    expect((await http().post('/api/payments/webhook/payme').send({})).status).toBe(404);
    const raw = '{"eventId":'; const ts = String(Math.floor(Date.now() / 1000));
    const r = await http().post('/api/payments/webhook/stub').set('Content-Type', 'application/json').set('x-stub-timestamp', ts).set('x-stub-signature', signStub(secret(), ts, raw)).send(raw);
    expect(r.status).toBe(400);
  });
  it('страница-заглушка оплаты: только владелец заказа', async () => {
    const { pay, order } = await onlineOrder();
    const other = await registerUser(app);
    expect((await http().post(`/api/payments/stub/${pay.externalId}/complete`).set('Authorization', `Bearer ${other.token}`)).status).toBe(404);
    expect((await http().post(`/api/payments/stub/${pay.externalId}/complete`)).status).toBe(401);
    const ok = await http().post(`/api/payments/stub/${pay.externalId}/complete`).set('Authorization', `Bearer ${user.token}`);
    expect(ok.status).toBe(200);
    expect((await owner.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus).toBe('PAID');
  });
});

describe('Тестовый режим платежей выключен (как в production по умолчанию)', () => {
  const { resetEnvCache } = jest.requireActual('../src/config/env') as typeof import('../src/config/env');
  beforeAll(() => { process.env.PAYMENT_TEST_MODE = 'false'; resetEnvCache(); });
  afterAll(() => { delete process.env.PAYMENT_TEST_MODE; resetEnvCache(); });

  it('витрина видит, что онлайн-оплата недоступна; ONLINE-заказ — 400 без создания заказа; CASH — 201', async () => {
    expect((await http().get('/api/payments/config')).body).toEqual({ online: false, testMode: false });
    const p = await productBySku('SAM-001');
    const before = await owner.order.count();
    const online = await http().post('/api/orders').set('Authorization', `Bearer ${user.token}`).set('Idempotency-Key', idemKey()).send(checkoutBody([{ productId: p.id, quantity: 1 }], { paymentMethod: 'ONLINE' }));
    expect(online.status).toBe(400);
    expect(online.body.message).toMatch(/Онлайн-оплата/);
    expect(await owner.order.count()).toBe(before);
    const cash = await http().post('/api/orders').set('Authorization', `Bearer ${user.token}`).set('Idempotency-Key', idemKey()).send(checkoutBody([{ productId: p.id, quantity: 1 }]));
    expect(cash.status).toBe(201);
  });

  it('имитация оплаты и вебхук заглушки недоступны даже с верной подписью', async () => {
    // платёж, созданный ранее в тестовом режиме
    process.env.PAYMENT_TEST_MODE = 'true'; resetEnvCache();
    const { order, pay } = await onlineOrder();
    process.env.PAYMENT_TEST_MODE = 'false'; resetEnvCache();
    expect((await http().post(`/api/payments/stub/${pay.externalId}/complete`).set('Authorization', `Bearer ${user.token}`)).status).toBe(403);
    expect((await hook({ eventId: 'evt_prodmode_1', paymentId: pay.externalId, status: 'PAID', amount: pay.amount })).status).toBe(404);
    expect((await owner.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus).toBe('PENDING');
  });

  it('вебхуки невыбранных провайдеров — 404; form-urlencoded разрешён только для Click', async () => {
    for (const prov of ['payme', 'uzum']) {
      expect((await http().post(`/api/payments/webhook/${prov}`).set('Authorization', 'Basic ' + Buffer.from('Paycom:x').toString('base64')).send({ method: 'PerformTransaction' })).status).toBe(404);
    }
    expect((await http().post('/api/payments/webhook/click').type('form').send({ action: '1', sign_string: 'a'.repeat(32) })).status).toBe(404);
    expect((await http().post('/api/payments/webhook/payme').type('form').send({ a: '1' })).status).toBe(415);
    expect((await http().post('/api/orders').type('form').send({ a: '1' })).status).toBe(415);
  });
});
