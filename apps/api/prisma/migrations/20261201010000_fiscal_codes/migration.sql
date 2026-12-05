-- Фискальные коды для чеков (РУз): ИКПУ (MXIK, 17 цифр) и код упаковки — в товаре и снимком в позиции заказа.
ALTER TABLE "Product" ADD COLUMN "ikpu" VARCHAR(17), ADD COLUMN "packageCode" VARCHAR(20);
ALTER TABLE "OrderItem" ADD COLUMN "ikpu" VARCHAR(17), ADD COLUMN "packageCode" VARCHAR(20);
ALTER TABLE "Product" ADD CONSTRAINT "Product_ikpu_check" CHECK ("ikpu" IS NULL OR "ikpu" ~ '^[0-9]{17}$');
ALTER TABLE "Product" ADD CONSTRAINT "Product_packageCode_check" CHECK ("packageCode" IS NULL OR "packageCode" ~ '^[0-9]{1,20}$');
