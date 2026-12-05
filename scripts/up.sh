#!/usr/bin/env bash
# Запуск всего магазина одной командой: ./scripts/up.sh
#  - создаёт .env из .env.example со случайными секретами (если .env ещё нет)
#  - собирает образы, применяет миграции и seed, поднимает nginx + api + db + redis
#  - ADMIN_PHONE=+998XXXXXXXXX ./scripts/up.sh — создаёт администратора со случайным паролем (показывается один раз)
#  - SEED_DEMO=true ./scripts/up.sh — демо-стенд с 24 заказами (не для продажи!)
set -euo pipefail
cd "$(dirname "$0")/.."

command -v docker >/dev/null || { echo "Нужен Docker 24+ с docker compose v2"; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "Нужен плагин docker compose v2"; exit 1; }

rand() { openssl rand -hex "${1:-24}" 2>/dev/null || head -c "${1:-24}" /dev/urandom | od -An -tx1 | tr -d ' \n'; }

if [ ! -f .env ]; then
  echo "→ Создаю .env со случайными секретами"
  sed -e "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(rand)/" \
      -e "s/^DB_OWNER_PASSWORD=.*/DB_OWNER_PASSWORD=$(rand)/" \
      -e "s/^DB_APP_PASSWORD=.*/DB_APP_PASSWORD=$(rand)/" \
      -e "s/^REDIS_PASSWORD=.*/REDIS_PASSWORD=$(rand)/" \
      -e "s/^JWT_ACCESS_SECRET=.*/JWT_ACCESS_SECRET=$(rand 48)/" \
      -e "s/^PAYMENT_WEBHOOK_SECRET=.*/PAYMENT_WEBHOOK_SECRET=$(rand 32)/" \
      -e "s/^SEED_DEMO=.*/SEED_DEMO=${SEED_DEMO:-false}/" \
      -e "s/^SEED_DEMO_ALLOW_PRODUCTION=.*/SEED_DEMO_ALLOW_PRODUCTION=$([ "${SEED_DEMO:-false}" = true ] && echo yes || echo no)/" \
      .env.example > .env
  chmod 600 .env
fi

docker compose up -d --build
echo "→ Жду готовности…"
for i in $(seq 1 90); do
  if docker compose ps web --format '{{.Health}}' 2>/dev/null | grep -q healthy; then break; fi
  sleep 2
done
if [ -n "${ADMIN_PHONE:-}" ]; then
  ADMIN_PASSWORD="${ADMIN_PASSWORD:-Sam-$(rand 12)}"; export ADMIN_PASSWORD ADMIN_PHONE
  if docker compose run --rm -T -e ADMIN_PHONE -e ADMIN_PASSWORD migrate node dist/prisma/create-admin.js; then
    echo "  Пароль администратора (показан один раз, нигде не сохранён): ${ADMIN_PASSWORD}"
    echo "  Сохраните его в менеджере паролей."
  fi
  unset ADMIN_PASSWORD
else
  echo "Администратор не создан. Создайте: ADMIN_PHONE=+998XXXXXXXXX ./scripts/up.sh  (или см. docs/DEPLOY.md)"
fi
PORT=$(grep ^HTTP_PORT .env | cut -d= -f2); PORT=${PORT:-8080}
docker compose ps
echo
echo "Магазин:  http://localhost:${PORT}/"
echo "Админка:  http://localhost:${PORT}/admin/"
echo "Health:   http://localhost:${PORT}/api/health"
