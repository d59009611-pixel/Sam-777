import type { NextFunction, Request, Response } from 'express';
import { BadRequestException, ForbiddenException, UnsupportedMediaTypeException } from '@nestjs/common';
import { corsOrigins, env } from '../config/env';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_ARRAY = 100;

/** Отклоняет тела запросов с ключами, ведущими к prototype pollution, и слишком глубокие структуры. */
export function assertSafeObject(value: unknown, depth = 0, counter = { n: 0 }): void {
  if (depth > 20) throw new BadRequestException('Слишком глубокая вложенность');
  if (value === null || typeof value !== 'object') return;
  // Самый длинный легальный список — 50 строк заказа. Длинные массивы отсекаются ДО Zod:
  // Zod 3 копит ошибку на каждый неверный элемент (GHSA-mrhx-c7xc-m3w5, исправлено только в Zod 4.6.6).
  if (Array.isArray(value) && value.length > MAX_ARRAY) throw new BadRequestException('Слишком длинный список');
  for (const key of Object.keys(value as object)) {
    if (++counter.n > 2000) throw new BadRequestException('Слишком много полей');
    if (FORBIDDEN_KEYS.has(key)) throw new BadRequestException('Недопустимое поле');
    assertSafeObject((value as Record<string, unknown>)[key], depth + 1, counter);
  }
}

export function prototypePollutionGuard(req: Request, _res: Response, next: NextFunction) {
  try {
    assertSafeObject(req.body);
    assertSafeObject(req.query);
    next();
  } catch (e) { next(e); }
}

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const MULTIPART_PATHS = /^\/api\/admin\/products\/\d+\/image$/;
/** Click SHOP API шлёт вебхуки как application/x-www-form-urlencoded — разрешено только на его адресе. */
export const FORM_WEBHOOK_PATH = '/api/payments/webhook/click';

/**
 * CSRF defense in depth для state-changing запросов:
 *  - Origin (если прислан) должен быть в allowlist;
 *  - тело только application/json (multipart — только для загрузки фото), чтобы HTML-формы
 *    с другого сайта не могли отправить «простой» запрос.
 */
export function originAndContentTypeGuard(req: Request, _res: Response, next: NextFunction) {
  if (!MUTATING.has(req.method)) return next();
  const origin = req.headers.origin;
  if (origin) {
    const allowed = new Set([...corsOrigins(), new URL(env().PUBLIC_URL).origin]);
    if (!allowed.has(origin)) return next(new ForbiddenException('Недопустимый источник запроса'));
  }
  const len = Number(req.headers['content-length'] ?? 0);
  const hasBody = len > 0 || req.headers['transfer-encoding'] !== undefined;
  if (!hasBody) return next();
  const ct = String(req.headers['content-type'] ?? '').toLowerCase();
  if (ct.startsWith('application/json')) return next();
  if (ct.startsWith('multipart/form-data') && MULTIPART_PATHS.test(req.path)) return next();
  if (ct.startsWith('application/x-www-form-urlencoded') && req.path === FORM_WEBHOOK_PATH) return next();
  return next(new UnsupportedMediaTypeException('Ожидается application/json'));
}

export function noStore(req: Request, res: Response, next: NextFunction) {
  if (!req.path.startsWith('/api/media/')) res.setHeader('Cache-Control', 'no-store');
  next();
}
