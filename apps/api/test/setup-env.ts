const d = (k: string, v: string) => { if (!process.env[k]) process.env[k] = v; };
d('NODE_ENV', 'test');
d('DATABASE_URL', 'postgresql://sam777_app:apppass@127.0.0.1:5432/sam777_test');
d('OWNER_DATABASE_URL', 'postgresql://sam777_owner:ownerpass@127.0.0.1:5432/sam777_test');
d('REDIS_URL', 'redis://:devredis@127.0.0.1:6379/1');
d('JWT_ACCESS_SECRET', 'test-only-jwt-access-key-0123456789abcdefghijklmnop');
d('PAYMENT_WEBHOOK_SECRET', 'test-only-webhook-key-0123456789abcdefghijklmnop');
d('UPLOAD_DIR', '/tmp/sam777-test-uploads');
d('CORS_ORIGINS', 'http://localhost:8080');
d('PUBLIC_URL', 'http://localhost:8080');
d('LOG_LEVEL', 'silent');
d('CATALOG_CACHE_TTL_MS', '0'); // e2e меняют БД напрямую; кэш проверяется отдельно (src/catalog/catalog-cache.spec.ts)
d('SWAGGER_ENABLED', 'false');
