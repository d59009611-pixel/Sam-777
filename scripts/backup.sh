#!/usr/bin/env bash
# Резервная копия БД SAM 777 (pg_dump custom format) + фото товаров, с шифрованием и ротацией.
#   ./scripts/backup.sh                       # в ./backups/
#   BACKUP_DIR=/mnt/backup KEEP_DAYS=30 BACKUP_PASSPHRASE_FILE=/root/.sam777-backup-key ./scripts/backup.sh
# Без BACKUP_PASSPHRASE_FILE копия НЕ шифруется (только для локальной разработки).
# PG_EXEC переопределяет способ вызова pg_dump (по умолчанию — внутри контейнера db).
set -euo pipefail
cd "$(dirname "$0")/.."
BACKUP_DIR="${BACKUP_DIR:-./backups}"; KEEP_DAYS="${KEEP_DAYS:-14}"; DB="${DB_NAME:-sam777}"
PG_EXEC="${PG_EXEC:-docker compose exec -T db}"
TS="$(date +%Y%m%d-%H%M%S)"; umask 077; mkdir -p "$BACKUP_DIR"
OUT="$BACKUP_DIR/sam777-$TS"

$PG_EXEC pg_dump -U "${PG_USER:-postgres}" -d "$DB" -Fc > "$OUT.dump"
pg_restore_list="$($PG_EXEC pg_restore --list < "$OUT.dump" | grep -c 'TABLE DATA' || true)"
[ "${pg_restore_list:-0}" -gt 0 ] || { echo "ОШИБКА: дамп пустой или повреждён" >&2; rm -f "$OUT.dump"; exit 1; }

if [ -n "${UPLOAD_DIR:-}" ] && [ -d "$UPLOAD_DIR" ]; then tar -C "$UPLOAD_DIR" -czf "$OUT.uploads.tgz" .
elif docker compose ps api >/dev/null 2>&1; then docker compose exec -T api tar -C /data/uploads -czf - . > "$OUT.uploads.tgz" 2>/dev/null || rm -f "$OUT.uploads.tgz"; fi

if [ -n "${BACKUP_PASSPHRASE_FILE:-}" ]; then
  for f in "$OUT".dump "$OUT".uploads.tgz; do [ -f "$f" ] || continue
    openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass "file:$BACKUP_PASSPHRASE_FILE" -in "$f" -out "$f.enc" && shred -u "$f" 2>/dev/null || rm -f "$f"; done
fi
( cd "$BACKUP_DIR" && sha256sum sam777-"$TS".* > "sam777-$TS.sha256" )
find "$BACKUP_DIR" -maxdepth 1 -name 'sam777-*' -mtime +"$KEEP_DAYS" -delete
echo "Готово: $(ls "$BACKUP_DIR"/sam777-"$TS".* | tr '\n' ' ')(таблиц с данными: $pg_restore_list)"
