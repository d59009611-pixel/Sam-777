import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { createHash } from 'crypto';
import { RedisService } from './redis.service';

export const hashKey = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 32);

@Injectable()
export class RateLimitService {
  constructor(private readonly redis: RedisService) {}

  /** Фиксированное окно на Redis. Возвращает число попаданий в окне и TTL. */
  async hit(key: string, windowSec: number): Promise<{ count: number; ttl: number }> {
    const k = `rl:${key}`;
    const res = await this.redis.client.multi().incr(k).expire(k, windowSec, 'NX').ttl(k).exec();
    const count = Number(res?.[0]?.[1] ?? 0);
    const ttl = Number(res?.[2]?.[1] ?? windowSec);
    return { count, ttl: ttl > 0 ? ttl : windowSec };
  }

  async consume(key: string, limit: number, windowSec: number): Promise<void> {
    const { count, ttl } = await this.hit(key, windowSec);
    if (count > limit) throw tooMany(ttl);
  }

  async isLocked(key: string): Promise<number> {
    const ttl = await this.redis.client.ttl(`lock:${key}`);
    return ttl > 0 ? ttl : 0;
  }
  async lock(key: string, sec: number) { await this.redis.client.set(`lock:${key}`, '1', 'EX', sec); }
  async reset(key: string) { await this.redis.client.del(`rl:${key}`); }
}

export function tooMany(retryAfterSec: number, message = 'Слишком много запросов. Попробуйте позже.') {
  const e = new HttpException({ statusCode: 429, message, retryAfter: retryAfterSec }, HttpStatus.TOO_MANY_REQUESTS);
  (e as HttpException & { retryAfter?: number }).retryAfter = retryAfterSec;
  return e;
}
