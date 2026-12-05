import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { env } from '../config/env';
import { TokensService } from '../auth/tokens.service';
import { PrismaService } from './prisma.service';
import { AuthUser, IS_PUBLIC, RATE_LIMIT_KEY, RateLimitRule, ROLES_KEY } from './decorators';
import { hashKey, RateLimitService } from './rate-limit.service';
import { isInfraUnavailable } from './infra-errors';

/** 1) Глобальный лимит по IP + правила маршрута. */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly rl: RateLimitService) {}
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request>();
    const res = ctx.switchToHttp().getResponse<Response>();
    const ip = req.ip || 'unknown';
    try {
      try {
        await this.rl.consume(`g:${hashKey(ip)}`, env().RL_GLOBAL_PER_MIN, 60);
      } catch (e) {
        // Глобальный лимит при недоступном Redis не блокирует сайт (остаётся limit_req в nginx).
        // Лимиты входа/регистрации/заказов ниже — fail-closed: ошибка Redis → 503.
        if (!isInfraUnavailable(e)) throw e;
      }
      const rules = this.reflector.getAllAndOverride<RateLimitRule[]>(RATE_LIMIT_KEY, [ctx.getHandler(), ctx.getClass()]) ?? [];
      for (const r of rules) {
        if (r.by !== 'ip') continue; // правила по пользователю применяются после аутентификации (UserRateLimitGuard)
        const limit = typeof r.limit === 'function' ? r.limit() : r.limit;
        await this.rl.consume(`${r.name}:${hashKey(ip)}`, limit, r.windowSec);
      }
    } catch (e) {
      const ra = (e as { retryAfter?: number }).retryAfter;
      if (ra) res.setHeader('Retry-After', String(ra));
      throw e;
    }
    return true;
  }
}

/** 2) Аутентификация: всё закрыто, кроме @Public(). Пользователь и роль перечитываются из БД. */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly tokens: TokensService, private readonly prisma: PrismaService) {}
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const h = req.headers.authorization;
    if (!h || !/^Bearer [A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+$/.test(h)) throw new UnauthorizedException('Требуется вход');
    const payload = this.tokens.verifyAccess(h.slice(7));
    if (!payload) throw new UnauthorizedException('Сессия истекла');
    const user = await this.prisma.user.findUnique({ where: { id: payload.sub }, select: { id: true, role: true, name: true, phone: true } });
    if (!user) throw new UnauthorizedException('Требуется вход');
    req.user = user;
    return true;
  }
}

/** 3) RBAC + лимиты по пользователю. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly rl: RateLimitService) {}
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const roles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (roles?.length) {
      if (!req.user || !roles.includes(req.user.role)) throw new ForbiddenException('Недостаточно прав');
    }
    const rules = this.reflector.getAllAndOverride<RateLimitRule[]>(RATE_LIMIT_KEY, [ctx.getHandler(), ctx.getClass()]) ?? [];
    for (const r of rules) {
      if (r.by !== 'user' || !req.user) continue;
      const limit = typeof r.limit === 'function' ? r.limit() : r.limit;
      try {
        await this.rl.consume(`${r.name}:${req.user.id}`, limit, r.windowSec);
      } catch (e) {
        const ra = (e as { retryAfter?: number }).retryAfter;
        if (ra) ctx.switchToHttp().getResponse<Response>().setHeader('Retry-After', String(ra));
        throw e;
      }
    }
    return true;
  }
}
