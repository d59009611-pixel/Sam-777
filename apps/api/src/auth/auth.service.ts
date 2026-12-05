import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { LoginInput, maskPhone, PublicUser, RegisterInput } from '@sam777/shared';
import { env } from '../config/env';
import { PrismaService } from '../common/prisma.service';
import { hashKey, RateLimitService, tooMany } from '../common/rate-limit.service';
import { AuditService } from '../common/audit.service';
import { logger } from '../common/logger';
import { TokensService } from './tokens.service';

/** Параметры argon2id по рекомендации OWASP (m=19 MiB, t=2, p=1). */
export const ARGON_OPTS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
export const LOGIN_FAILED = 'Неверный номер телефона или пароль';

@Injectable()
export class AuthService {
  private dummyHash: Promise<string>;
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokensService,
    private readonly rl: RateLimitService,
    private readonly audit: AuditService,
  ) {
    this.dummyHash = argon2.hash('dummy-password-for-timing', ARGON_OPTS);
  }

  toPublic(u: { id: string; name: string; phone: string; role: PublicUser['role'] }): PublicUser {
    return { id: u.id, name: u.name, phone: u.phone, role: u.role };
  }

  async register(dto: RegisterInput, meta: { ip: string; ua?: string }) {
    const exists = await this.prisma.user.findUnique({ where: { phone: dto.phone }, select: { id: true } });
    if (exists) {
      // без SMS-подтверждения полностью скрыть факт регистрации нельзя: ответ общий, а частота ограничена rate limit
      throw new ConflictException('Не удалось зарегистрироваться. Если у вас уже есть аккаунт — войдите.');
    }
    const passwordHash = await argon2.hash(dto.password, ARGON_OPTS);
    const user = await this.prisma.user.create({ data: { name: dto.name, phone: dto.phone, passwordHash, role: 'USER' } });
    logger.info({ userId: user.id }, `user registered ${maskPhone(user.phone)}`);
    return this.session(user, meta);
  }

  async login(dto: LoginInput, meta: { ip: string; ua?: string }) {
    const e = env();
    const phoneKey = `login-phone:${hashKey(dto.phone)}`;
    const locked = await this.rl.isLocked(phoneKey);
    if (locked) throw tooMany(locked, 'Слишком много попыток входа. Попробуйте позже.');

    const user = await this.prisma.user.findUnique({ where: { phone: dto.phone } });
    // одинаковая работа для существующего и несуществующего пользователя (без user enumeration по времени)
    const ok = user
      ? await argon2.verify(user.passwordHash, dto.password).catch(() => false)
      : await argon2.verify(await this.dummyHash, dto.password).catch(() => false);

    if (!user || !ok) {
      const { count } = await this.rl.hit(phoneKey, e.RL_LOCK_MINUTES * 60);
      if (count >= e.RL_LOGIN_PHONE_FAILS) {
        await this.rl.lock(phoneKey, e.RL_LOCK_MINUTES * 60);
        logger.warn(`login locked for ${maskPhone(dto.phone)} ip=${meta.ip}`);
      } else {
        logger.info(`login failed for ${maskPhone(dto.phone)} ip=${meta.ip}`);
      }
      throw new UnauthorizedException(LOGIN_FAILED);
    }
    await this.rl.reset(phoneKey);
    if (argon2.needsRehash(user.passwordHash, ARGON_OPTS)) {
      await this.prisma.user.update({ where: { id: user.id }, data: { passwordHash: await argon2.hash(dto.password, ARGON_OPTS) } });
    }
    if (user.role === 'ADMIN') await this.audit.log({ actorId: user.id, action: 'admin.login', entity: 'user', entityId: user.id, ip: meta.ip });
    return this.session(user, meta);
  }

  async refresh(raw: string | undefined, meta: { ip: string; ua?: string }) {
    if (!raw) throw new UnauthorizedException('Сессия истекла');
    const { userId, raw: nextRaw } = await this.tokens.rotate(raw, meta);
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('Сессия истекла');
    return { ...this.accessFor(user), refreshRaw: nextRaw };
  }

  private async session(user: { id: string; name: string; phone: string; role: PublicUser['role'] }, meta: { ip: string; ua?: string }) {
    const { raw } = await this.tokens.issueRefresh(user.id, meta);
    return { ...this.accessFor(user), refreshRaw: raw };
  }

  private accessFor(user: { id: string; name: string; phone: string; role: PublicUser['role'] }) {
    return { accessToken: this.tokens.signAccess(user), expiresIn: env().JWT_ACCESS_TTL_SEC, user: this.toPublic(user) };
  }
}
