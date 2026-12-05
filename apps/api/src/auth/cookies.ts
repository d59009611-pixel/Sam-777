import type { Request, Response } from 'express';
import { ForbiddenException } from '@nestjs/common';
import { randomBytes, timingSafeEqual } from 'crypto';
import { env } from '../config/env';

export const RT_COOKIE = 'sam_rt';
export const CSRF_COOKIE = 'sam_csrf';
export const RT_PATH = '/api/auth';

export function setAuthCookies(res: Response, refreshRaw: string) {
  const secure = env().COOKIE_SECURE;
  const maxAge = env().REFRESH_TTL_DAYS * 86400_000;
  res.cookie(RT_COOKIE, refreshRaw, { httpOnly: true, secure, sameSite: 'strict', path: RT_PATH, maxAge });
  // double-submit CSRF token: читается JS своего origin и отправляется в X-CSRF-Token
  res.cookie(CSRF_COOKIE, randomBytes(24).toString('base64url'), { httpOnly: false, secure, sameSite: 'strict', path: '/', maxAge });
}

export function clearAuthCookies(res: Response) {
  const secure = env().COOKIE_SECURE;
  res.clearCookie(RT_COOKIE, { httpOnly: true, secure, sameSite: 'strict', path: RT_PATH });
  res.clearCookie(CSRF_COOKIE, { httpOnly: false, secure, sameSite: 'strict', path: '/' });
}

/** Проверка CSRF для эндпоинтов, использующих cookie (refresh/logout). */
export function assertCsrf(req: Request) {
  const cookie = req.cookies?.[CSRF_COOKIE];
  const header = req.headers['x-csrf-token'];
  if (typeof cookie !== 'string' || typeof header !== 'string' || cookie.length < 16 || cookie.length !== header.length) {
    throw new ForbiddenException('CSRF-проверка не пройдена');
  }
  if (!timingSafeEqual(Buffer.from(cookie), Buffer.from(header))) throw new ForbiddenException('CSRF-проверка не пройдена');
}
