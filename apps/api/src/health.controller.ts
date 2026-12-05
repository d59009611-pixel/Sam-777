import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from './common/decorators';
import { PrismaService } from './common/prisma.service';
import { RedisService } from './common/redis.service';

@ApiTags('health')
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService, private readonly redis: RedisService) {}
  @Get()
  async health() {
    const withTimeout = <T>(p: Promise<T>) =>
      Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 2000).unref())]);
    const [db, redis] = await Promise.all([
      withTimeout(this.prisma.$queryRaw`SELECT 1`).then(() => 'ok' as const, () => 'down' as const),
      withTimeout(this.redis.client.ping()).then(() => 'ok' as const, () => 'down' as const),
    ]);
    if (db !== 'ok' || redis !== 'ok') throw new ServiceUnavailableException({ status: 'degraded', checks: { db, redis } });
    return { status: 'ok', checks: { db, redis } };
  }
}
