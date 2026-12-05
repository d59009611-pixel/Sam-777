import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role } from '@sam777/shared';

export const IS_PUBLIC = 'isPublic';
/** Маршрут доступен без аутентификации. Всё остальное закрыто по умолчанию (deny by default). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ROLES_KEY = 'roles';
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

export interface RateLimitRule { name: string; limit: number | (() => number); windowSec: number; by: 'ip' | 'user' }
export const RATE_LIMIT_KEY = 'rateLimit';
export const RateLimit = (...rules: RateLimitRule[]) => SetMetadata(RATE_LIMIT_KEY, rules);

export interface AuthUser { id: string; role: Role; name: string; phone: string }
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest().user;
});
export const ClientIp = createParamDecorator((_: unknown, ctx: ExecutionContext): string => {
  return ctx.switchToHttp().getRequest().ip || 'unknown';
});
