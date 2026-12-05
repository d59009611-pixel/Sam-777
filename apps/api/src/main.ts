import 'reflect-metadata';
import type { Server } from 'http';
import { createApp } from './app.factory';
import { env } from './config/env';
import { logger } from './common/logger';

/** Таймауты HTTP-сервера: медленные заголовки/тела (slowloris) не держат соединения. nginx keepalive_timeout к API — 30 с. */
export const HTTP_TIMEOUTS = { headersTimeout: 20_000, requestTimeout: 30_000, keepAliveTimeout: 35_000 } as const;
const SHUTDOWN_GRACE_MS = 10_000;

async function bootstrap() {
  const app = await createApp();
  const server = app.getHttpServer() as Server;
  Object.assign(server, HTTP_TIMEOUTS);
  // Graceful shutdown: Nest (enableShutdownHooks) перестаёт принимать запросы, дожидается текущих и закрывает БД/Redis.
  // Если что-то зависло — принудительный выход через 10 с, чтобы оркестратор не ждал бесконечно.
  for (const sig of ['SIGTERM', 'SIGINT'] as const) {
    process.once(sig, () => {
      logger.info({ signal: sig }, 'shutting down');
      setTimeout(() => { logger.error('shutdown timeout, forcing exit'); process.exit(1); }, SHUTDOWN_GRACE_MS).unref();
    });
  }
  await app.listen(env().PORT, '0.0.0.0');
  logger.info(`API listening on :${env().PORT}`);
}
bootstrap().catch((e) => {
  logger.fatal({ err: e?.message }, 'failed to start');
  process.exit(1);
});
