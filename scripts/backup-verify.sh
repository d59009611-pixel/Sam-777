#!/usr/bin/env bash
# Проверка восстановления: берёт последнюю копию из BACKUP_DIR, восстанавливает во временную БД,
# сверяет таблицы и миграции с рабочей БД, проверяет архив фото и удаляет временную БД.
#   BACKUP_DIR=/var/backups/sam777 BACKUP_PASSPHRASE_FILE=/root/.sam777-backup-key ./scripts/backup-verify.sh
# Код выхода 0 — копия пригодна; иначе — ошибка (cron пришлёт письмо / попадёт в лог).
set -euo pipefail
cd "$(dirname "$0")/.."
BACKUP_DIR="${BACKUP_DIR:-./backups}"; LIVE_DB="${DB_NAME:-sam777}"; CHECK_DB="${CHECK_DB:-sam777_restore_check}"
PG_EXEC="${PG_EXEC:-docker compose exec -T db}"; PGU="${PG_USER:-postgres}"
[ "$CHECK_DB" != "$LIVE_DB" ] || { echo "CHECK_DB не может совпадать с рабочей БД" >&2; exit 2; }
SRC="$(ls -1t "$BACKUP_DIR"/sam777-*.dump "$BACKUP_DIR"/sam777-*.dump.enc 2>/dev/null | head -1 || true)"
[ -n "$SRC" ] || { echo "ОШИБКА: в $BACKUP_DIR нет копий" >&2; exit 1; }
AGE_H=$(( ( $(date +%s) - $(stat -c %Y "$SRC") ) / 3600 ))
echo "Копия: $SRC (возраст ${AGE_H} ч)"
[ "$AGE_H" -le "${MAX_AGE_HOURS:-26}" ] || { echo "ОШИБКА: последняя копия старше ${MAX_AGE_HOURS:-26} ч — cron бэкапа не работает?" >&2; exit 1; }

cleanup() { $PG_EXEC psql -U "$PGU" -d postgres -q -c "DROP DATABASE IF EXISTS \"$CHECK_DB\" WITH (FORCE)" >/dev/null 2>&1 || true; }
trap cleanup EXIT
TARGET_DB="$CHECK_DB" ./scripts/restore.sh "$SRC" "$CHECK_DB" >/dev/null

q() { $PG_EXEC psql -U "$PGU" -d "$1" -At -v ON_ERROR_STOP=1 -c "$2"; }
fail=0
for t in Category Product User Order OrderItem Payment StockMovement AuditLog _prisma_migrations; do
  r=$(q "$CHECK_DB" "SELECT count(*) FROM \"$t\"") || { echo "ОШИБКА: таблица $t не восстановилась" >&2; fail=1; continue; }
  l=$(q "$LIVE_DB" "SELECT count(*) FROM \"$t\"" 2>/dev/null || echo "?")
  printf '  %-16s в копии %-8s сейчас %s\n' "$t" "$r" "$l"
  # копия может отставать от рабочей БД (новые заказы после бэкапа), но не может быть больше
  if [ "$l" != "?" ] && [ "$r" -gt "$l" ]; then echo "ОШИБКА: в копии $t больше строк, чем в рабочей БД" >&2; fail=1; fi
done
[ "$(q "$CHECK_DB" 'SELECT count(*) FROM "Category"')" -gt 0 ] || { echo "ОШИБКА: каталог пуст" >&2; fail=1; }
m_r=$(q "$CHECK_DB" "SELECT string_agg(migration_name, ',' ORDER BY migration_name) FROM _prisma_migrations WHERE finished_at IS NOT NULL")
m_l=$(q "$LIVE_DB" "SELECT string_agg(migration_name, ',' ORDER BY migration_name) FROM _prisma_migrations WHERE finished_at IS NOT NULL")
[ "$m_r" = "$m_l" ] && echo "  миграции совпадают" || echo "ПРЕДУПРЕЖДЕНИЕ: миграции копии и рабочей БД различаются (копия до обновления?)"
# права приложения: роль sam777_app должна читать восстановленные таблицы
q "$CHECK_DB" "SELECT has_table_privilege('sam777_app', '\"Product\"', 'SELECT') AND has_table_privilege('sam777_app', '\"Order\"', 'INSERT')" | grep -qx t \
  && echo "  права sam777_app на месте" || { echo "ОШИБКА: у sam777_app нет прав в восстановленной БД" >&2; fail=1; }

UP="${SRC%.dump*}.uploads.tgz"; [ -f "$UP.enc" ] && UP="$UP.enc"
if [ -f "$UP" ]; then
  if [[ "$UP" == *.enc ]]; then n=$(openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:${BACKUP_PASSPHRASE_FILE:?}" -in "$UP" | tar -tzf - | grep -c '\.webp$' || true)
  else n=$(tar -tzf "$UP" | grep -c '\.webp$' || true); fi
  echo "  фото в архиве: $n"
else echo "ПРЕДУПРЕЖДЕНИЕ: архива фото рядом с копией нет"; fi

[ "$fail" = 0 ] && echo "OK: копия восстанавливается" || { echo "ПРОВЕРКА НЕ ПРОЙДЕНА" >&2; exit 1; }
