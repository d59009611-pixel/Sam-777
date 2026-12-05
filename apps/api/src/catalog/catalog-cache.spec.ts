import { lastValueFrom, of, throwError } from 'rxjs';
import { CatalogCache, CatalogCacheInvalidator } from './catalog-cache';
import { resetEnvCache } from '../config/env';

const base: Record<string, string> = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://u:p@127.0.0.1:5432/x',
  REDIS_URL: 'redis://127.0.0.1:6379/1',
  JWT_ACCESS_SECRET: 'test-only-jwt-access-key-0123456789abcdefghijklmnop',
  PAYMENT_WEBHOOK_SECRET: 'test-only-webhook-key-0123456789abcdefghijklmnop',
  CORS_ORIGINS: 'http://localhost:8080',
  PUBLIC_URL: 'http://localhost:8080',
};
function setTtl(ttl: string) {
  Object.assign(process.env, base, { CATALOG_CACHE_TTL_MS: ttl });
  resetEnvCache();
}
const ctx = (method: string, url: string) => ({ switchToHttp: () => ({ getRequest: () => ({ method, url, originalUrl: url }) }) }) as never;

describe('CatalogCache', () => {
  afterEach(() => { jest.useRealTimers(); resetEnvCache(); });

  it('отдаёт закэшированное значение до истечения TTL и перечитывает после', async () => {
    setTtl('10000');
    jest.useFakeTimers({ now: 1_000_000 });
    const cache = new CatalogCache();
    const load = jest.fn().mockResolvedValueOnce('v1').mockResolvedValueOnce('v2');
    expect(await cache.wrap('k', load)).toBe('v1');
    expect(await cache.wrap('k', load)).toBe('v1');
    expect(load).toHaveBeenCalledTimes(1);
    jest.setSystemTime(1_000_000 + 10_001);
    expect(await cache.wrap('k', load)).toBe('v2');
  });

  it('не кэширует ошибки и при TTL=0 выключен', async () => {
    setTtl('10000');
    const cache = new CatalogCache();
    const failing = jest.fn().mockRejectedValueOnce(new Error('db down')).mockResolvedValueOnce('ok');
    await expect(cache.wrap('e', failing)).rejects.toThrow('db down');
    expect(await cache.wrap('e', failing)).toBe('ok');

    setTtl('0');
    const off = new CatalogCache();
    const load = jest.fn().mockResolvedValue('x');
    await off.wrap('k', load); await off.wrap('k', load);
    expect(load).toHaveBeenCalledTimes(2);
    expect(off.size).toBe(0);
  });

  it('ограничен по числу записей', async () => {
    setTtl('10000');
    const cache = new CatalogCache();
    for (let i = 0; i < CatalogCache.MAX_ENTRIES + 50; i++) await cache.wrap(`k${i}`, async () => i);
    expect(cache.size).toBe(CatalogCache.MAX_ENTRIES);
  });

  it('сбрасывается изменяющими запросами к /api/admin (успех и ошибка), но не GET и не заказами', async () => {
    setTtl('10000');
    const cache = new CatalogCache();
    const inv = new CatalogCacheInvalidator(cache);
    const fill = () => cache.wrap('p', async () => 1);

    await fill();
    await lastValueFrom(inv.intercept(ctx('GET', '/api/admin/products'), { handle: () => of(1) }));
    await lastValueFrom(inv.intercept(ctx('POST', '/api/orders'), { handle: () => of(1) }));
    expect(cache.size).toBe(1);

    await lastValueFrom(inv.intercept(ctx('PATCH', '/api/admin/products/1'), { handle: () => of(1) }));
    expect(cache.size).toBe(0);

    await fill();
    await expect(lastValueFrom(inv.intercept(ctx('POST', '/api/admin/categories'), { handle: () => throwError(() => new Error('x')) }))).rejects.toThrow();
    expect(cache.size).toBe(0);
  });
});
