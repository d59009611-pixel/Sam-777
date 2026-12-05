-- Defense in depth: бизнес-инварианты на уровне БД
ALTER TABLE "Product" ADD CONSTRAINT "product_stock_nonneg" CHECK ("stock" >= 0);
ALTER TABLE "Product" ADD CONSTRAINT "product_price_pos" CHECK ("price" > 0 AND "finalPrice" >= 0);
ALTER TABLE "Product" ADD CONSTRAINT "product_discount_range" CHECK ("discountPercent" BETWEEN 0 AND 90);
ALTER TABLE "Product" ADD CONSTRAINT "product_minstock_nonneg" CHECK ("minStock" >= 0);
ALTER TABLE "OrderItem" ADD CONSTRAINT "orderitem_qty_pos" CHECK ("quantity" > 0 AND "quantity" <= 99);
ALTER TABLE "OrderItem" ADD CONSTRAINT "orderitem_amounts" CHECK ("finalUnitPrice" >= 0 AND "lineTotal" = "finalUnitPrice" * "quantity");
ALTER TABLE "Order" ADD CONSTRAINT "order_totals" CHECK ("itemsTotal" >= 0 AND "deliveryFee" >= 0 AND "total" = "itemsTotal" + "deliveryFee");
ALTER SEQUENCE "Order_number_seq" MINVALUE 1001 START WITH 1001 RESTART WITH 1001;

-- Минимальные права для пользователя приложения (создаётся init-скриптом БД).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sam777_app') THEN
    GRANT USAGE ON SCHEMA public TO sam777_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO sam777_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO sam777_app;
    -- журнал аудита только на добавление и чтение
    REVOKE UPDATE, DELETE, TRUNCATE ON "AuditLog" FROM sam777_app;
    -- служебная таблица миграций недоступна приложению
    REVOKE ALL ON "_prisma_migrations" FROM sam777_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sam777_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO sam777_app;
  END IF;
END $$;
