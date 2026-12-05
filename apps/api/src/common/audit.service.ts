import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from './prisma.service';
import { logger } from './logger';

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}
  async log(entry: { actorId?: string | null; action: string; entity: string; entityId?: string | number | null; meta?: Record<string, unknown>; ip?: string }, tx?: Prisma.TransactionClient) {
    const db = tx ?? this.prisma;
    await db.auditLog.create({
      data: {
        actorId: entry.actorId ?? null,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId != null ? String(entry.entityId) : null,
        meta: (entry.meta ?? undefined) as Prisma.InputJsonValue | undefined,
        ip: entry.ip ?? null,
      },
    });
    logger.info({ audit: { action: entry.action, entity: entry.entity, entityId: entry.entityId, actorId: entry.actorId } }, 'audit');
  }
}
