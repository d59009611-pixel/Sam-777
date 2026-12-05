import { Prisma } from '@prisma/client';
import { HttpException } from '@nestjs/common';
import { isInfraUnavailable } from './infra-errors';
import { AllExceptionsFilter } from './exception.filter';

const known = (code: string) => new Prisma.PrismaClientKnownRequestError('x', { code, clientVersion: '5' });

describe('отказы инфраструктуры', () => {
  it('распознаёт недоступность БД, пула и Redis', () => {
    expect(isInfraUnavailable(new Prisma.PrismaClientInitializationError("Can't reach database server", '5'))).toBe(true);
    for (const c of ['P1001', 'P1002', 'P1008', 'P1017', 'P2024']) expect(isInfraUnavailable(known(c))).toBe(true);
    expect(isInfraUnavailable(new Error("Stream isn't writeable and enableOfflineQueue options is false"))).toBe(true);
    expect(isInfraUnavailable(Object.assign(new Error('x'), { name: 'MaxRetriesPerRequestError' }))).toBe(true);
    expect(isInfraUnavailable(new Error('Command timed out'))).toBe(true);
  });
  it('обычные ошибки не считаются отказом', () => {
    expect(isInfraUnavailable(known('P2002'))).toBe(false);
    expect(isInfraUnavailable(new HttpException('bad', 400))).toBe(false);
    expect(isInfraUnavailable(new Error('boom'))).toBe(false);
    expect(isInfraUnavailable('str')).toBe(false);
  });
  it('фильтр отвечает 503 с Retry-After и без деталей', () => {
    const headers: Record<string, string> = {}; let status = 0; let body: unknown;
    const res = { setHeader: (k: string, v: string) => (headers[k] = v), status: (s: number) => { status = s; return res; }, json: (b: unknown) => { body = b; return res; }, headersSent: false };
    const host = { switchToHttp: () => ({ getResponse: () => res, getRequest: () => ({ id: 'r1', path: '/api/x', method: 'GET' }) }) };
    new AllExceptionsFilter().catch(new Prisma.PrismaClientInitializationError("Can't reach database server at 10.0.0.5:5432", '5'), host as never);
    expect(status).toBe(503);
    expect(headers['Retry-After']).toBe('30');
    expect(JSON.stringify(body)).not.toMatch(/10\.0\.0\.5|5432|Prisma|stack/i);
  });
});
