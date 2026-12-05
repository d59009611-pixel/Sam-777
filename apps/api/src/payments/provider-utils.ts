import { NotImplementedException, UnauthorizedException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'crypto';

type Headers = Record<string, string | string[] | undefined>;

/** Сравнение строк за постоянное время (через SHA-256, чтобы длины совпадали). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** Проверка HTTP Basic: Authorization: Basic base64(login:password). */
export function assertBasicAuth(headers: Headers, login: string, password: string) {
  const h = headers.authorization;
  const expected = `Basic ${Buffer.from(`${login}:${password}`).toString('base64')}`;
  if (typeof h !== 'string' || !login || !password || !safeEqual(h, expected)) throw new UnauthorizedException('Некорректная авторизация');
}

/** Сумы → тийины (Payme и Uzum считают в тийинах). */
export const toTiyin = (sum: number) => Math.round(sum * 100);

/** Заготовка: протокол провайдера подключается при интеграции по его спецификации. */
export function notImplemented(provider: string, what: string): never {
  throw new NotImplementedException(`${provider}: ${what} — заготовка, реализовать при подключении провайдера`);
}
