#!/usr/bin/env bash
# Вызывается certbot после выпуска/продления: certbot ... --deploy-hook /opt/sam777/scripts/certbot-deploy-hook.sh
# Копирует сертификат в каталог, который читает непривилегированный nginx (uid 101), и перечитывает конфиг.
set -euo pipefail
APP_DIR="${APP_DIR:-$(cd "$(dirname "$0")/.." && pwd)}"
CERTS_DIR="${CERTS_DIR:-$APP_DIR/certs}"
: "${RENEWED_LINEAGE:?запускайте из certbot --deploy-hook}"
install -d -m 750 -o 101 -g 101 "$CERTS_DIR"
install -m 644 -o 101 -g 101 "$RENEWED_LINEAGE/fullchain.pem" "$CERTS_DIR/fullchain.pem"
install -m 600 -o 101 -g 101 "$RENEWED_LINEAGE/privkey.pem"   "$CERTS_DIR/privkey.pem"
cd "$APP_DIR" && docker compose -f docker-compose.yml -f docker-compose.https.yml exec -T web nginx -s reload || true
