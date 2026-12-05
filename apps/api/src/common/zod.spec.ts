import { BadRequestException } from '@nestjs/common';
import { checkoutSchema, quoteSchema } from '@sam777/shared';
import { inputShapeError, MAX_ARRAY_ITEMS, MAX_REPORTED_ISSUES, ZodPipe } from './zod';

describe('ZodPipe: защита от раздувания ошибок zod (GHSA-mrhx-c7xc-m3w5)', () => {
  it('массив из 50 000 элементов (≈100 КБ) отклоняется до zod быстро и без роста памяти', () => {
    const big = Array(50_000).fill('x');
    const h0 = process.memoryUsage().heapUsed; const t = Date.now();
    let err: unknown;
    try { new ZodPipe(checkoutSchema).transform({ items: big }); } catch (e) { err = e; }
    expect(err).toBeInstanceOf(BadRequestException);
    expect(((err as BadRequestException).getResponse() as { errors: unknown[] }).errors).toHaveLength(1);
    expect(Date.now() - t).toBeLessThan(50);
    expect(process.memoryUsage().heapUsed - h0).toBeLessThan(5_000_000);
  });
  it('глубокая вложенность отклоняется', () => {
    let deep: unknown = 1; for (let i = 0; i < 50; i++) deep = { a: deep };
    expect(inputShapeError(deep)).toMatch(/вложенность/);
  });
  it('законные данные проходят; ошибок в ответе не больше лимита', () => {
    expect(new ZodPipe(quoteSchema).transform({ items: [{ productId: 1, quantity: 1 }] })).toEqual({ items: [{ productId: 1, quantity: 1 }] });
    expect(inputShapeError({ items: Array(MAX_ARRAY_ITEMS).fill(0) })).toBeNull();
    try { new ZodPipe(quoteSchema).transform({ items: Array(MAX_ARRAY_ITEMS).fill('x') }); throw new Error('должно упасть'); }
    catch (e) { expect(((e as BadRequestException).getResponse() as { errors: unknown[] }).errors.length).toBeLessThanOrEqual(MAX_REPORTED_ISSUES); }
  });
});
