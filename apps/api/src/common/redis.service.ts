import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';
import { env } from '../config/env';
import { logger } from './logger';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  readonly client: Redis;
  private lastErrorLog = 0;
  constructor() {
    this.client = new Redis(env().REDIS_URL, {
      // Быстрый отказ вместо зависания запросов: команды при обрыве не копятся в очереди
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 2000,
      commandTimeout: 1500,
      retryStrategy: (times) => Math.min(200 * times, 2000),
      lazyConnect: false,
    });
    this.client.on('error', (e: Error) => {
      const now = Date.now();
      if (now - this.lastErrorLog > 30_000) {
        this.lastErrorLog = now;
        logger.warn({ err: { name: e.name, code: (e as { code?: string }).code } }, 'redis unavailable');
      }
    });
    this.client.on('ready', () => { if (this.lastErrorLog) logger.info('redis connection restored'); this.lastErrorLog = 0; });
  }
  /** Ждём первого подключения (до 5 с), чтобы первые запросы после старта не получили 503 */
  async onModuleInit() {
    if (this.client.status === 'ready') return;
    await new Promise<void>((resolve) => {
      const t = setTimeout(resolve, 5000);
      this.client.once('ready', () => { clearTimeout(t); resolve(); });
    });
  }
  async onModuleDestroy() { await this.client.quit().catch(() => undefined); }
}
