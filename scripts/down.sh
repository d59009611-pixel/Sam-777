#!/usr/bin/env bash
# Остановить стек (данные в томах сохраняются). Полное удаление: docker compose down -v
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose down
