import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { env } from '../config/env';

/**
 * Микрокэш публичного каталога (категории, списки, карточка товара) в памяти процесса.
 * Цены и остатки при расчёте корзины и оформлении заказа всегда читаются из БД — кэш влияет только на витрину.
 */
@Injectable()
export class CatalogCache {
  static readonly MAX_ENTRIES = 1000;
  private readonly map = new Map<string, { exp: number; value: Promise<unknown> }>();

  async wrap<T>(key: string, load: () => Promise<T>): Promise<T> {
    const ttl = env().CATALOG_CACHE_TTL_MS;
    if (ttl <= 0) return load();
    const now = Date.now();
    const hit = this.map.get(key);
    if (hit && hit.exp > now) return hit.value as Promise<T>;
    if (this.map.size >= CatalogCache.MAX_ENTRIES) this.map.delete(this.map.keys().next().value as string);
    const value = load();
    this.map.set(key, { exp: now + ttl, value }); // одновременные запросы ждут один и тот же промис
    value.catch(() => this.map.delete(key)); // ошибки не кэшируются
    return value;
  }

  clear() { this.map.clear(); }
  get size() { return this.map.size; }
}

/** Любой успешный изменяющий запрос к /api/admin сбрасывает кэш витрины. */
@Injectable()
export class CatalogCacheInvalidator implements NestInterceptor {
  constructor(private readonly cache: CatalogCache) {}
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<{ method: string; originalUrl?: string; url: string }>();
    const mutating = req.method !== 'GET' && req.method !== 'HEAD' && (req.originalUrl ?? req.url).startsWith('/api/admin');
    if (!mutating) return next.handle();
    this.cache.clear(); // до изменения — чтобы параллельный запрос не закэшировал старое…
    return next.handle().pipe(tap({ next: () => this.cache.clear(), error: () => this.cache.clear() })); // …и после
  }
}
