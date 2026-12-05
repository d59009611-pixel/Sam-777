import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';
import { logger } from './logger';
import { infraKind, isInfraUnavailable } from './infra-errors';

/** Единый формат ошибок, без стектрейсов и внутренних деталей наружу. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const req = host.switchToHttp().getRequest<Request & { id?: string }>();
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let body: Record<string, unknown> = { message: 'Внутренняя ошибка сервера' };

    if (isInfraUnavailable(exception)) {
      status = HttpStatus.SERVICE_UNAVAILABLE;
      body = { message: 'Сервис временно недоступен. Попробуйте через минуту.' };
      res.setHeader('Retry-After', '30');
      logger.warn({ dependency: infraKind(exception), err: { name: (exception as Error)?.name, code: (exception as { code?: string })?.code }, reqId: req.id, path: req.path }, 'dependency unavailable');
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const r = exception.getResponse();
      body = typeof r === 'string' ? { message: r } : { ...(r as Record<string, unknown>) };
      if (status === 413) body = { message: 'Файл или запрос слишком большой' };
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') { status = 409; body = { message: 'Запись с такими данными уже существует' }; }
      else if (exception.code === 'P2025') { status = 404; body = { message: 'Не найдено' }; }
      else if (exception.code === 'P2003') { status = 409; body = { message: 'Связанные данные мешают операции' }; }
      else logger.error({ code: exception.code, reqId: req.id }, 'prisma error');
    } else if ((exception as { type?: string })?.type === 'entity.too.large') {
      status = 413; body = { message: 'Запрос слишком большой' };
    } else if ((exception as { type?: string })?.type === 'entity.parse.failed') {
      status = 400; body = { message: 'Некорректный JSON' };
    } else if ((exception as { code?: string })?.code === 'LIMIT_FILE_SIZE') {
      status = 413; body = { message: 'Файл больше 10 МБ' };
    } else {
      logger.error({ err: exception instanceof Error ? { name: exception.name, message: exception.message, stack: exception.stack } : String(exception), reqId: req.id, path: req.path }, 'unhandled error');
    }
    if (status === 429) {
      const ra = (exception as { retryAfter?: number }).retryAfter ?? body.retryAfter;
      if (typeof ra === 'number' && ra > 0) res.setHeader('Retry-After', String(Math.ceil(ra)));
    }
    delete body.error;
    delete body.retryAfter;
    res.status(status).json({ statusCode: status, ...body, requestId: req.id });
  }
}
