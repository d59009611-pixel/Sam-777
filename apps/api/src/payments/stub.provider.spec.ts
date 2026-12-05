process.env.PAYMENT_WEBHOOK_SECRET ||= 'unit-test-webhook-secret-0123456789abcdefgh';
process.env.JWT_ACCESS_SECRET ||= 'unit-test-jwt-secret-0123456789abcdefghijklmnop';
process.env.DATABASE_URL ||= 'postgresql://u:p@localhost:5432/x';
process.env.REDIS_URL ||= 'redis://localhost:6379';
import { signStub, StubPaymentProvider } from './stub.provider';

const p = new StubPaymentProvider();
const body = (o: object) => Buffer.from(JSON.stringify(o));
const ev = { eventId: 'evt_12345678', paymentId: 'stub_3f1c2b9a-1d2e-4f3a-8b9c-0123456789ab', status: 'PAID', amount: 350000 };
const now = () => String(Math.floor(Date.now() / 1000));

describe('StubPaymentProvider.verifyWebhook', () => {
  it('принимает корректную подпись', () => {
    const raw = body(ev); const ts = now();
    expect(p.verifyWebhook(raw, { 'x-stub-signature': signStub(process.env.PAYMENT_WEBHOOK_SECRET!, ts, raw), 'x-stub-timestamp': ts }).externalId).toBe(ev.paymentId);
  });
  it('отклоняет отсутствующую/неверную подпись', () => {
    const raw = body(ev); const ts = now();
    expect(() => p.verifyWebhook(raw, {})).toThrow();
    expect(() => p.verifyWebhook(raw, { 'x-stub-signature': signStub('wrong-secret', ts, raw), 'x-stub-timestamp': ts })).toThrow();
  });
  it('отклоняет изменённое тело (подмена суммы)', () => {
    const raw = body(ev); const ts = now();
    const sig = signStub(process.env.PAYMENT_WEBHOOK_SECRET!, ts, raw);
    expect(() => p.verifyWebhook(body({ ...ev, amount: 1 }), { 'x-stub-signature': sig, 'x-stub-timestamp': ts })).toThrow();
  });
  it('отклоняет старую метку времени (replay)', () => {
    const raw = body(ev); const ts = String(Math.floor(Date.now() / 1000) - 3600);
    expect(() => p.verifyWebhook(raw, { 'x-stub-signature': signStub(process.env.PAYMENT_WEBHOOK_SECRET!, ts, raw), 'x-stub-timestamp': ts })).toThrow();
  });
});
