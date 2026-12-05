-- Поиск по каталогу: ILIKE '%…%' по name/sku/specs. Trigram GIN-индексы вместо полного скана таблицы.
-- pg_trgm — доверенное расширение (PostgreSQL 13+): создаётся владельцем БД без прав суперпользователя.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "Product_name_trgm_idx" ON "Product" USING gin ("name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "Product_sku_trgm_idx" ON "Product" USING gin ("sku" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "Product_specs_trgm_idx" ON "Product" USING gin ("specs" gin_trgm_ops);
