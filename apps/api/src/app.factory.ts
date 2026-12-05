import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { randomUUID } from 'crypto';
import { maskPhonesInText } from '@sam777/shared';
import { AppModule } from './app.module';
import { corsOrigins, env } from './config/env';
import { logger, PinoNestLogger } from './common/logger';
import { FORM_WEBHOOK_PATH, noStore, originAndContentTypeGuard, prototypePollutionGuard } from './common/http-security';

export async function createApp(): Promise<INestApplication> {
  const e = env();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false, logger: new PinoNestLogger() });
  app.set('trust proxy', e.TRUST_PROXY); // за nginx: X-Forwarded-For перезаписывается прокси
  app.set('query parser', 'simple');
  app.disable('x-powered-by');
  app.setGlobalPrefix('api');

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const id = randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      serializers: {
        req: (req) => ({ id: req.id, method: req.method, url: maskPhonesInText(String(req.url).split('?')[0]), ip: req.remoteAddress }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
      autoLogging: { ignore: (req) => req.url === '/api/health' },
      quietReqLogger: true,
    }),
  );

  const strictCsp = helmet({
    contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"], formAction: ["'none'"] } },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    crossOriginOpenerPolicy: { policy: 'same-origin' },
    crossOriginEmbedderPolicy: { policy: 'require-corp' },
    hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
    referrerPolicy: { policy: 'no-referrer' },
    frameguard: { action: 'deny' },
  });
  const docsCsp = helmet({
    contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:'], frameAncestors: ["'none'"] } },
    hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
  });
  // Permissions-Policy Helmet не выставляет — API не нужны никакие возможности браузера (находка Nuclei).
  app.use((_req: express.Request, res: express.Response, next: express.NextFunction) => {
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    next();
  });
  app.use((req: express.Request, res: express.Response, next: express.NextFunction) =>
    (e.SWAGGER_ENABLED && req.path.startsWith('/api/docs') ? docsCsp : strictCsp)(req, res, next));

  app.enableCors({
    origin: (origin, cb) => cb(null, !origin || corsOrigins().includes(origin)),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'Idempotency-Key'],
    exposedHeaders: ['X-Request-Id', 'Retry-After'],
    maxAge: 600,
  });

  app.use(noStore);
  app.use(originAndContentTypeGuard);
  const keepRaw = (req: unknown, _res: unknown, buf: Buffer) => { (req as { rawBody: Buffer }).rawBody = Buffer.from(buf); };
  app.use(FORM_WEBHOOK_PATH, express.raw({ type: 'application/x-www-form-urlencoded', limit: '16kb', verify: keepRaw }));
  app.use(
    express.json({
      limit: '100kb',
      strict: true,
      verify: (req, _res, buf) => { (req as unknown as { rawBody: Buffer }).rawBody = Buffer.from(buf); },
    }),
  );
  app.use(cookieParser());
  app.use(prototypePollutionGuard);

  if (e.SWAGGER_ENABLED) {
    const cfg = new DocumentBuilder()
      .setTitle('SAM 777 API').setDescription('Интернет-магазин автоаксессуаров SAM 777 / AVTOTUNING').setVersion('1.0')
      .addBearerAuth().addCookieAuth('sam_rt').build();
    SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, cfg));
  }
  app.enableShutdownHooks();
  return app;
}
