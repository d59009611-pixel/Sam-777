import { NotImplementedException, UnauthorizedException } from '@nestjs/common';
import { env, paymentTestMode, resetEnvCache } from '../config/env';
import { PaymeProvider } from './payme.provider';
import { ClickProvider, clickSign } from './click.provider';
import { UzumProvider } from './uzum.provider';

const base: Record<string, string> = {
  NODE_ENV: 'test', DATABASE_URL: 'postgresql://u:p@127.0.0.1:5432/x', REDIS_URL: 'redis://127.0.0.1:6379/1',
  JWT_ACCESS_SECRET: 'test-only-jwt-access-key-0123456789abcdefghijklmnop',
  PAYMENT_WEBHOOK_SECRET: 'test-only-webhook-key-0123456789abcdefghijklmnop', PUBLIC_URL: 'https://shop.example.uz',
};
const KEYS = ['NODE_ENV', 'PAYMENT_PROVIDER', 'PAYMENT_TEST_MODE', 'PAYME_MERCHANT_ID', 'PAYME_KEY', 'CLICK_SERVICE_ID', 'CLICK_MERCHANT_ID', 'CLICK_SECRET_KEY', 'UZUM_SERVICE_ID', 'UZUM_LOGIN', 'UZUM_PASSWORD', 'COOKIE_SECURE'];
function setEnv(extra: Record<string, string>) {
  for (const k of KEYS) delete process.env[k];
  Object.assign(process.env, base, extra);
  resetEnvCache();
}
const basic = (l: string, p: string) => ({ authorization: `Basic ${Buffer.from(`${l}:${p}`).toString('base64')}` });
const ORDER = '3f2b8c1e-1d2a-4b5c-9e8f-0a1b2c3d4e5f';

afterAll(() => { for (const k of KEYS) delete process.env[k]; resetEnvCache(); });

describe('тестовый режим платежей', () => {
  it('по умолчанию выключен в production и включён в остальных средах; переменная главнее', () => {
    setEnv({ NODE_ENV: 'production', JWT_ACCESS_SECRET: 'Zq8x'.repeat(10), PAYMENT_WEBHOOK_SECRET: 'Wv3k'.repeat(10) });
    expect(paymentTestMode()).toBe(false);
    setEnv({ NODE_ENV: 'production', PAYMENT_TEST_MODE: 'true', JWT_ACCESS_SECRET: 'Zq8x'.repeat(10), PAYMENT_WEBHOOK_SECRET: 'Wv3k'.repeat(10) });
    expect(paymentTestMode()).toBe(true);
    setEnv({ NODE_ENV: 'development' });
    expect(paymentTestMode()).toBe(true);
    setEnv({ NODE_ENV: 'development', PAYMENT_TEST_MODE: 'false' });
    expect(paymentTestMode()).toBe(false);
  });
  it('выбранный провайдер без ключей — ошибка запуска', () => {
    setEnv({ PAYMENT_PROVIDER: 'payme' });
    expect(() => env()).toThrow(/PAYME_MERCHANT_ID, PAYME_KEY/);
    setEnv({ PAYMENT_PROVIDER: 'click', CLICK_SERVICE_ID: '1' });
    expect(() => env()).toThrow(/CLICK_MERCHANT_ID, CLICK_SECRET_KEY/);
    setEnv({ PAYMENT_PROVIDER: 'uzum', UZUM_SERVICE_ID: '1', UZUM_LOGIN: 'l', UZUM_PASSWORD: 'p' });
    expect(env().PAYMENT_PROVIDER).toBe('uzum');
  });
});

describe('Payme (заготовка)', () => {
  it('ссылка checkout: тестовый/боевой домен, сумма в тийинах', async () => {
    setEnv({ PAYME_MERCHANT_ID: 'm123', PAYME_KEY: 'k' });
    const t = await new PaymeProvider().createPayment({ orderId: ORDER, orderNumber: 1001, amount: 150000 });
    expect(t.redirectUrl.startsWith('https://checkout.test.paycom.uz/')).toBe(true);
    expect(Buffer.from(t.redirectUrl.split('/').pop()!, 'base64').toString()).toBe(`m=m123;ac.order_id=${ORDER};a=15000000`);
    setEnv({ PAYME_MERCHANT_ID: 'm123', PAYME_KEY: 'k', PAYMENT_TEST_MODE: 'false' });
    expect((await new PaymeProvider().createPayment({ orderId: ORDER, orderNumber: 1001, amount: 1 })).redirectUrl.startsWith('https://checkout.paycom.uz/')).toBe(true);
  });
  it('Basic-авторизация Paycom:KEY; без неё — 401, с ней — 501 (протокол не реализован)', () => {
    setEnv({ PAYME_MERCHANT_ID: 'm', PAYME_KEY: 'secret-key' });
    const p = new PaymeProvider();
    expect(() => p.verifyWebhook(Buffer.from('{}'), {})).toThrow(UnauthorizedException);
    expect(() => p.verifyWebhook(Buffer.from('{}'), basic('Paycom', 'wrong'))).toThrow(UnauthorizedException);
    expect(() => p.verifyWebhook(Buffer.from('{}'), basic('Paycom', 'secret-key'))).toThrow(NotImplementedException);
    setEnv({}); // ключ не задан — никакая авторизация не проходит
    expect(() => new PaymeProvider().verifyWebhook(Buffer.from('{}'), basic('Paycom', ''))).toThrow(UnauthorizedException);
  });
});

describe('Click (заготовка)', () => {
  const S = 'click-secret';
  const form = (p: Record<string, string>) => Buffer.from(new URLSearchParams(p).toString());
  const complete = (extra: Record<string, string> = {}) => {
    const p: Record<string, string> = { click_trans_id: '987654', service_id: '55', merchant_trans_id: ORDER, merchant_prepare_id: '1', amount: '150000', action: '1', error: '0', sign_time: '2026-12-01 10:00:00', ...extra };
    return { ...p, sign_string: clickSign(p, S) };
  };
  beforeEach(() => setEnv({ CLICK_SERVICE_ID: '55', CLICK_MERCHANT_ID: '77', CLICK_SECRET_KEY: S }));
  it('верная подпись Complete → событие PAID с суммой и идентификаторами', () => {
    expect(new ClickProvider().verifyWebhook(form(complete()))).toEqual({ eventId: 'click_987654', externalId: `click_${ORDER}`, status: 'PAID', amount: 150000 });
    expect(new ClickProvider().verifyWebhook(form(complete({ error: '-5017' }))).status).toBe('FAILED');
  });
  it('подмена суммы, чужой сервис, неверная подпись — 401; Prepare — 501', () => {
    const c = complete();
    expect(() => new ClickProvider().verifyWebhook(form({ ...c, amount: '1' }))).toThrow(UnauthorizedException);
    expect(() => new ClickProvider().verifyWebhook(form({ ...c, sign_string: 'f'.repeat(32) }))).toThrow(UnauthorizedException);
    const other = { click_trans_id: '1', service_id: '99', merchant_trans_id: ORDER, amount: '1', action: '1', error: '0', sign_time: 't' };
    expect(() => new ClickProvider().verifyWebhook(form({ ...other, sign_string: clickSign(other, S) }))).toThrow(UnauthorizedException);
    const prep = { click_trans_id: '2', service_id: '55', merchant_trans_id: ORDER, amount: '1', action: '0', error: '0', sign_time: 't' };
    expect(() => new ClickProvider().verifyWebhook(form({ ...prep, sign_string: clickSign(prep, S) }))).toThrow(NotImplementedException);
  });
  it('ссылка на оплату содержит service_id, merchant_id и сумму в сумах', async () => {
    const u = new URL((await new ClickProvider().createPayment({ orderId: ORDER, orderNumber: 1, amount: 150000 })).redirectUrl);
    expect(u.origin).toBe('https://my.click.uz');
    expect(Object.fromEntries(u.searchParams)).toMatchObject({ service_id: '55', merchant_id: '77', amount: '150000', transaction_param: ORDER });
  });
});

describe('Uzum (заготовка)', () => {
  it('Basic-авторизация; создание оплаты не реализовано (501)', async () => {
    setEnv({ UZUM_SERVICE_ID: '1', UZUM_LOGIN: 'shop', UZUM_PASSWORD: 'pw' });
    const p = new UzumProvider();
    expect(() => p.verifyWebhook(Buffer.from('{}'), basic('shop', 'bad'))).toThrow(UnauthorizedException);
    expect(() => p.verifyWebhook(Buffer.from('{}'), basic('shop', 'pw'))).toThrow(NotImplementedException);
    await expect(p.createPayment({ orderId: ORDER, orderNumber: 1, amount: 1 })).rejects.toThrow(NotImplementedException);
  });
});
