import { z } from 'zod';

const bool = (def: boolean) =>
  z.enum(['true', 'false']).default(def ? 'true' : 'false').transform((v) => v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET должен быть не короче 32 символов'),
  JWT_ACCESS_TTL_SEC: z.coerce.number().int().min(60).max(3600).default(900),
  REFRESH_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  COOKIE_SECURE: bool(true),
  CORS_ORIGINS: z.string().default('http://localhost:8080'),
  PUBLIC_URL: z.string().url().default('http://localhost:8080'),
  UPLOAD_DIR: z.string().min(1).default('/var/lib/sam777/uploads'),
  PAYMENT_PROVIDER: z.enum(['stub', 'payme', 'click', 'uzum']).default('stub'),
  /** Тестовый режим платежей: заглушка stub, песочницы провайдеров. Не задан → true вне production, false в production. */
  PAYMENT_TEST_MODE: z.enum(['true', 'false']).optional(),
  // ключи провайдеров — только из окружения, в репозитории их нет
  PAYME_MERCHANT_ID: z.string().optional(),
  PAYME_KEY: z.string().optional(),
  CLICK_SERVICE_ID: z.string().optional(),
  CLICK_MERCHANT_ID: z.string().optional(),
  CLICK_SECRET_KEY: z.string().optional(),
  UZUM_SERVICE_ID: z.string().optional(),
  UZUM_LOGIN: z.string().optional(),
  UZUM_PASSWORD: z.string().optional(),
  PAYMENT_WEBHOOK_SECRET: z.string().min(32),
  PAYMENT_STUB_UI: bool(true),
  SWAGGER_ENABLED: bool(false),
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(1),
  /** Микрокэш публичного каталога в памяти процесса, мс (0 — выключен). Сбрасывается при любом изменении через админку. */
  CATALOG_CACHE_TTL_MS: z.coerce.number().int().min(0).max(300_000).default(10_000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  RL_GLOBAL_PER_MIN: z.coerce.number().int().min(1).default(300),
  RL_LOGIN_IP_PER_15MIN: z.coerce.number().int().min(1).default(20),
  RL_LOGIN_PHONE_FAILS: z.coerce.number().int().min(1).default(5),
  RL_LOCK_MINUTES: z.coerce.number().int().min(1).default(15),
  RL_REGISTER_IP_PER_HOUR: z.coerce.number().int().min(1).default(10),
  RL_REFRESH_IP_PER_MIN: z.coerce.number().int().min(1).default(30),
  RL_ORDER_USER_PER_MIN: z.coerce.number().int().min(1).default(10),
});

export type Env = z.infer<typeof schema>;

const WEAK = /change[-_]?me|secret|example|password|12345/i;

let cached: Env | null = null;
export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment: ${msg}`);
  }
  const e = parsed.data;
  if (e.NODE_ENV === 'production') {
    if (WEAK.test(e.JWT_ACCESS_SECRET) || WEAK.test(e.PAYMENT_WEBHOOK_SECRET)) {
      throw new Error('Production secrets look like placeholders. Generate them: openssl rand -base64 48');
    }
    if (!e.COOKIE_SECURE) throw new Error('COOKIE_SECURE must be true in production');
  }
  const need: Record<string, (keyof Env)[]> = {
    payme: ['PAYME_MERCHANT_ID', 'PAYME_KEY'],
    click: ['CLICK_SERVICE_ID', 'CLICK_MERCHANT_ID', 'CLICK_SECRET_KEY'],
    uzum: ['UZUM_SERVICE_ID', 'UZUM_LOGIN', 'UZUM_PASSWORD'],
  };
  const missing = (need[e.PAYMENT_PROVIDER] ?? []).filter((k) => !e[k]);
  if (missing.length) throw new Error(`PAYMENT_PROVIDER=${e.PAYMENT_PROVIDER}: не заданы ${missing.join(', ')}`);
  cached = e;
  return e;
}

/** Тестовый режим платежей. В production по умолчанию выключен: заглушка и имитация оплаты недоступны. */
export function paymentTestMode(e: Env = env()): boolean {
  return e.PAYMENT_TEST_MODE ? e.PAYMENT_TEST_MODE === 'true' : e.NODE_ENV !== 'production';
}
export function resetEnvCache() { cached = null; }
export function corsOrigins(): string[] {
  return env().CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
}
