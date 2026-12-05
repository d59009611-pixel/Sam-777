import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { RedisService } from './redis.service';
import { RateLimitService } from './rate-limit.service';
import { AuditService } from './audit.service';

@Global()
@Module({ providers: [PrismaService, RedisService, RateLimitService, AuditService], exports: [PrismaService, RedisService, RateLimitService, AuditService] })
export class CommonModule {}
