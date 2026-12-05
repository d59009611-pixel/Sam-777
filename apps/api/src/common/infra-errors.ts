import { Prisma } from '@prisma/client';

/** Ошибки недоступности инфраструктуры (БД, Redis, пул соединений) → 503 без деталей наружу. */
const PRISMA_UNAVAILABLE = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024']);
const REDIS_ERROR_NAMES = new Set(['MaxRetriesPerRequestError', 'ConnectionError', 'ClosedConnectionError']);

export function isInfraUnavailable(e: unknown): boolean {
  if (e instanceof Prisma.PrismaClientInitializationError || e instanceof Prisma.PrismaClientRustPanicError) return true;
  if (e instanceof Prisma.PrismaClientKnownRequestError) return PRISMA_UNAVAILABLE.has(e.code);
  if (!(e instanceof Error)) return false;
  if (REDIS_ERROR_NAMES.has(e.name)) return true;
  const m = e.message || '';
  return /Stream isn't writeable|Command timed out|Connection is closed|ECONNREFUSED|ETIMEDOUT|Can't reach database server|Timed out fetching a new connection/i.test(m);
}

export function infraKind(e: unknown): 'db' | 'redis' {
  if (e instanceof Prisma.PrismaClientInitializationError || e instanceof Prisma.PrismaClientKnownRequestError || e instanceof Prisma.PrismaClientRustPanicError) return 'db';
  return /database|prisma/i.test((e as Error)?.message ?? '') ? 'db' : 'redis';
}
