#!/usr/bin/env bash
# Восстановление из ./scripts/backup.sh. ПЕРЕЗАПИСЫВАЕТ целевую БД — сначала проверяйте на тестовой.
#   ./scripts/restore.sh backups/sam777-20261130-030000.dump[.enc]  [целевая_БД]
#   TARGET_DB=sam777_restore_check ./scripts/restore.sh backups/...   # ежемесячная проверка восстановления
set -euo pipefail
cd "$(dirname "$0")/.."
SRC="${1:?укажите файл дампа}"; DB="${2:-${TARGET_DB:-sam777}}"
PG_EXEC="${PG_EXEC:-docker compose exec -T db}"; PGU="${PG_USER:-postgres}"
if [ -f "${SRC%.dump*}.sha256" ]; then ( cd "$(dirname "$SRC")" && sha256sum -c --ignore-missing "$(basename "${SRC%.dump*}").sha256" ); fi
if [[ "$SRC" == *.enc ]]; then : "${BACKUP_PASSPHRASE_FILE:?нужен BACKUP_PASSPHRASE_FILE}"
  DUMP() { openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:$BACKUP_PASSPHRASE_FILE" -in "$SRC"; }
else DUMP() { cat "$SRC"; }; fi
if [ "$DB" = sam777 ] && [ "${I_UNDERSTAND:-}" != yes ]; then echo "Перезапись рабочей БД sam777: запустите с I_UNDERSTAND=yes (и остановите api)"; exit 2; fi
$PG_EXEC psql -U "$PGU" -d postgres -v ON_ERROR_STOP=1 -q -c "DROP DATABASE IF EXISTS \"$DB\" WITH (FORCE)" -c "CREATE DATABASE \"$DB\" OWNER sam777_owner"
DUMP | $PG_EXEC pg_restore -U "$PGU" -d "$DB" --no-owner --role=sam777_owner --exit-on-error
$PG_EXEC psql -U "$PGU" -d "$DB" -At -c 'SELECT count(*) || '"' товаров, '"' || (SELECT count(*) FROM "Order") || '"' заказов'"' FROM "Product"'
echo "Восстановлено в БД $DB (права ролей восстановлены из дампа; роли sam777_owner и sam777_app должны существовать)."
