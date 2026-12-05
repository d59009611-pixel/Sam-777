-- Удаление ПДн покупателя по его запросу (право субъекта). Заказы остаются для учёта, но обезличиваются.
-- Запуск владельцем схемы:  psql -v phone="'+998901234567'" -f scripts/sql/forget-user.sql
--   (docker: docker compose exec -T db psql -U sam777_owner -d sam777 -v phone="'+998…'" < scripts/sql/forget-user.sql)
\set ON_ERROR_STOP on
BEGIN;
CREATE TEMP TABLE forget ON COMMIT DROP AS SELECT id FROM "User" WHERE phone = :phone AND role = 'USER';
SELECT count(*) AS "найдено_пользователей" FROM forget \gset
\if :найдено_пользователей
  UPDATE "Order" SET "customerName" = 'Удалено', phone = '+998000000000', address = '', comment = ''
   WHERE "userId" IN (SELECT id FROM forget);
  DELETE FROM "RefreshToken" WHERE "userId" IN (SELECT id FROM forget);
  -- телефон уникален: заменяется на нерабочий идентификатор; хэш '!' не проходит проверку — вход невозможен
  UPDATE "User" SET name = 'Удалено', phone = 'del' || substr(replace(id::text, '-', ''), 1, 13), "passwordHash" = '!'
   WHERE id IN (SELECT id FROM forget);
  \echo 'Готово: ПДн пользователя удалены, заказы обезличены.'
\else
  \echo 'Покупатель с таким телефоном не найден (администраторы этим скриптом не удаляются).'
\endif
COMMIT;
