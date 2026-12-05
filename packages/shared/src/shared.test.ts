import { describe, expect, it } from 'vitest';
import { calcFinalPrice, calcTotals, canTransition, checkoutSchema, formatSum, maskPhone, maskPhonesInText, phoneSchema, registerSchema, productCreateSchema, ikpuSchema, packageCodeSchema } from './index';

describe('pricing', () => {
  it('discount', () => { expect(calcFinalPrice(150000, 10)).toBe(135000); expect(calcFinalPrice(320000, 0)).toBe(320000); });
  it('rejects bad input', () => { expect(() => calcFinalPrice(-1, 0)).toThrow(); expect(() => calcFinalPrice(1.5, 0)).toThrow(); expect(() => calcFinalPrice(1, 101)).toThrow(); });
  it('totals with delivery', () => {
    expect(calcTotals([{ finalUnitPrice: 150000, quantity: 1 }, { finalUnitPrice: 320000, quantity: 1 }])).toEqual({ itemsTotal: 470000, itemsCount: 2, deliveryFee: 30000, total: 500000 });
    expect(calcTotals([]).total).toBe(0);
  });
});
describe('format', () => {
  it('sum', () => expect(formatSum(500000)).toBe('500 000 сум'));
  it('mask', () => { expect(maskPhone('+998901234567')).toBe('+998 90 *** ** 67'); expect(maskPhonesInText('login +998901234567 ok')).toBe('login +998 90 *** ** 67 ok'); });
});
describe('validation', () => {
  it('phone', () => {
    expect(phoneSchema.parse('+998 90 123 45 67')).toBe('+998901234567');
    expect(phoneSchema.safeParse('+7 900 123 45 67').success).toBe(false);
    expect(phoneSchema.safeParse('+99890123456').success).toBe(false);
  });
  it('register mismatch', () => {
    const r = registerSchema.safeParse({ name: 'Иван Петров', phone: '+998901234567', password: 'Secret-pass1', passwordConfirm: 'Other-pass1' });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].message).toBe('Пароли не совпадают. Попробуйте ещё раз.');
  });
  it('register rejects extra fields (mass assignment)', () => {
    expect(registerSchema.safeParse({ name: 'Иван', phone: '+998901234567', password: 'Secret-pass1', passwordConfirm: 'Secret-pass1', role: 'ADMIN' }).success).toBe(false);
  });
  it('checkout rejects price / fractional / negative qty', () => {
    const base = { customerName: 'Иван', phone: '+998901234567', city: 'Ташкент', address: 'ул. Навои, 1', paymentMethod: 'CASH' };
    expect(checkoutSchema.safeParse({ ...base, items: [{ productId: 1, quantity: 1, price: 1 }] }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...base, items: [{ productId: 1, quantity: 1.5 }] }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...base, items: [{ productId: 1, quantity: -1 }] }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...base, items: [{ productId: 1, quantity: 2 }] }).success).toBe(true);
  });
  it('xss in product name rejected', () => {
    expect(productCreateSchema.safeParse({ name: '<img src=x onerror=alert(1)>', categoryId: 1, price: 1000 }).success).toBe(false);
  });
  it('state machine', () => { expect(canTransition('NEW', 'ASSEMBLING')).toBe(true); expect(canTransition('COMPLETED', 'NEW')).toBe(false); expect(canTransition('NEW', 'COMPLETED')).toBe(false); });
});

describe('фискальные коды', () => {
  it('ИКПУ — ровно 17 цифр, код упаковки — цифры', () => {
    expect(ikpuSchema.safeParse('10701001001000000').success).toBe(true);
    for (const v of ['1070100100100000', '107010010010000001', '1070100100100000a', '']) expect(ikpuSchema.safeParse(v).success).toBe(false);
    expect(packageCodeSchema.safeParse('1510953').success).toBe(true);
    for (const v of ['abc', '-1', '', '1'.repeat(21)]) expect(packageCodeSchema.safeParse(v).success).toBe(false);
    expect(productCreateSchema.safeParse({ name: 'Товар', categoryId: 1, price: 1000, ikpu: null }).success).toBe(true);
  });
});
