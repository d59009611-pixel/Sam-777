import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'crypto';
import jwt from 'jsonwebtoken';
import type { Role } from '@sam777/shared';
import { env } from '../config/env';
import { PrismaService } from '../common/prisma.service';
import { logger } from '../common/logger';

const ISS = 'sam777-api';
const AUD = 'sam777';
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export interface AccessPayload { sub: string; role: Role }

@Injectable()
export class TokensService {
  constructor(private readonly prisma: PrismaService) {}

  signAccess(user: { id: string; role: Role }): string {
    return jwt.sign({ role: user.role, typ: 'access' }, env().JWT_ACCESS_SECRET, {
      algorithm: 'HS256', subject: user.id, expiresIn: env().JWT_ACCESS_TTL_SEC, issuer: ISS, audience: AUD, jwtid: randomUUID(),
    });
  }

  verifyAccess(token: string): AccessPayload | null {
    try {
      const p = jwt.verify(token, env().JWT_ACCESS_SECRET, { algorithms: ['HS256'], issuer: ISS, audience: AUD }) as jwt.JwtPayload;
      if (p.typ !== 'access' || typeof p.sub !== 'string') return null;
      return { sub: p.sub, role: p.role };
    } catch {
      return null;
    }
  }

  async issueRefresh(userId: string, meta: { ip?: string; ua?: string }, familyId: string = randomUUID()) {
    const raw = randomBytes(32).toString('base64url');
    const rec = await this.prisma.refreshToken.create({
      data: {
        userId, familyId, tokenHash: sha256(raw),
        expiresAt: new Date(Date.now() + env().REFRESH_TTL_DAYS * 86400_000),
        ip: meta.ip?.slice(0, 64), userAgent: meta.ua?.slice(0, 256),
      },
    });
    return { raw, id: rec.id, familyId };
  }

  /** Ротация: старый токен отзывается, выдаётся новый в той же семье. Повтор отозванного — отзыв всей семьи. */
  async rotate(raw: string, meta: { ip?: string; ua?: string }) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(raw)) throw new UnauthorizedException('Сессия истекла');
    const rec = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(raw) } });
    if (!rec) throw new UnauthorizedException('Сессия истекла');
    if (rec.revokedAt) {
      await this.revokeFamily(rec.familyId);
      logger.warn({ familyId: rec.familyId, userId: rec.userId }, 'refresh token reuse detected, family revoked');
      throw new UnauthorizedException('Сессия истекла');
    }
    if (rec.expiresAt < new Date()) throw new UnauthorizedException('Сессия истекла');
    // атомарно «забираем» токен: только один параллельный запрос пройдёт
    const claimed = await this.prisma.refreshToken.updateMany({ where: { id: rec.id, revokedAt: null }, data: { revokedAt: new Date() } });
    if (claimed.count !== 1) {
      await this.revokeFamily(rec.familyId);
      throw new UnauthorizedException('Сессия истекла');
    }
    const next = await this.issueRefresh(rec.userId, meta, rec.familyId);
    await this.prisma.refreshToken.update({ where: { id: rec.id }, data: { replacedById: next.id } });
    return { userId: rec.userId, raw: next.raw };
  }

  async revokeFamily(familyId: string) {
    await this.prisma.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async revokeByRaw(raw: string | undefined) {
    if (!raw || !/^[A-Za-z0-9_-]{43}$/.test(raw)) return;
    const rec = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(raw) } });
    if (rec) await this.revokeFamily(rec.familyId);
  }
}
