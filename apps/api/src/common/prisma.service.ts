import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { logger } from './logger';

/** Логи Prisma — через pino, одной строкой: без путей к файлам, фрагментов кода и параметров запросов. */
const firstLine = (m: string) => (m || '').split('\n').map((s) => s.trim()).filter(Boolean).pop()?.slice(0, 200) ?? '';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    super({ errorFormat: 'minimal', log: [{ emit: 'event', level: 'warn' }, { emit: 'event', level: 'error' }] });
    const on = this.$on.bind(this) as unknown as (ev: 'warn' | 'error', cb: (e: { message: string; target: string }) => void) => void;
    on('warn', (e) => logger.warn({ target: e.target }, `prisma: ${firstLine(e.message)}`));
    on('error', (e) => logger.error({ target: e.target }, `prisma: ${firstLine(e.message)}`));
  }
  async onModuleInit() { await this.$connect(); }
  async onModuleDestroy() { await this.$disconnect(); }
}
