#!/bin/sh
# Создаёт роли с минимальными правами (выполняется один раз при инициализации тома БД).
#  sam777_owner — владелец схемы, только для миграций/seed (сервис migrate);
#  sam777_app   — рабочая роль API: только DML, без DDL; права на таблицы выдаёт миграция.
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v owner_pw="$DB_OWNER_PASSWORD" -v app_pw="$DB_APP_PASSWORD" -v db="$POSTGRES_DB" <<'EOSQL'
CREATE ROLE sam777_owner LOGIN PASSWORD :'owner_pw' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE sam777_app   LOGIN PASSWORD :'app_pw'   NOSUPERUSER NOCREATEDB NOCREATEROLE CONNECTION LIMIT 40;
ALTER DATABASE :"db" OWNER TO sam777_owner;
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"db" TO sam777_owner, sam777_app;
ALTER SCHEMA public OWNER TO sam777_owner;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO sam777_app;
EOSQL
