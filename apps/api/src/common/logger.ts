import pino from 'pino';
import { LoggerService } from '@nestjs/common';
import { maskPhonesInText } from '@sam777/shared';

/** Логи без паролей/токенов/cookie; телефоны маскируются. */
export const REDACT_PATHS = [
  'req.headers.authorization', 'req.headers.cookie', 'req.headers["x-csrf-token"]', 'req.headers["x-stub-signature"]',
  'res.headers["set-cookie"]', '*.password', '*.passwordConfirm', '*.passwordHash', '*.token', '*.accessToken', '*.refreshToken',
];

export const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
  base: { service: 'sam777-api' },
  formatters: { level: (label) => ({ level: label }) },
  hooks: {
    logMethod(args, method) {
      const masked = args.map((a) => (typeof a === 'string' ? maskPhonesInText(a) : a)) as Parameters<typeof method>;
      method.apply(this, masked);
    },
  },
});

export class PinoNestLogger implements LoggerService {
  log(message: unknown, context?: string) { logger.info({ context }, String(message)); }
  error(message: unknown, trace?: string, context?: string) { logger.error({ context, trace }, String(message)); }
  warn(message: unknown, context?: string) { logger.warn({ context }, String(message)); }
  debug(message: unknown, context?: string) { logger.debug({ context }, String(message)); }
  verbose(message: unknown, context?: string) { logger.trace({ context }, String(message)); }
}
