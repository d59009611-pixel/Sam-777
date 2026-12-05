#!/usr/bin/env bash
# Сканирование СОБСТВЕННОГО локального стенда SAM 777: Semgrep, OWASP ZAP baseline (+ API scan), Nuclei, sqlmap.
#
#   ./scripts/security-scan.sh                         # всё, цель http://localhost:8080 (docker compose)
#   TARGET=http://localhost:4173 API_URL=http://127.0.0.1:3000/api TOOLS=semgrep,sqlmap ./scripts/security-scan.sh
#   ADMIN_PHONE=+998... ADMIN_PASSWORD=... ./scripts/security-scan.sh   # + проверка админ-эндпоинтов с Bearer-токеном
#   SQLMAP_ONLY=catalog-a,quote ./scripts/security-scan.sh             # только выбранные цели sqlmap
#
# Только localhost. Удалённые цели — лишь с ALLOW_REMOTE=1 и письменным разрешением владельца.
# Инструменты берутся из PATH, иначе запускаются в Docker. Отчёты: reports/security/<дата>/.
set -uo pipefail

TARGET="${TARGET:-http://localhost:8080}"
API_URL="${API_URL:-$TARGET/api}"
TOOLS="${TOOLS:-semgrep,zap,nuclei,sqlmap}"
SQLMAP_LEVEL="${SQLMAP_LEVEL:-3}"
SQLMAP_RISK="${SQLMAP_RISK:-2}"
# СУБД известна (PostgreSQL). Техники: B — boolean, E — error, U — union, S — stacked, T — time-based (медленные).
SQLMAP_TECHNIQUE="${SQLMAP_TECHNIQUE:-BEUST}"
# Жёсткие лимиты времени (сек): зависший сканер убивается и помечается в SUMMARY.md как пропущенный.
NUCLEI_MAX_SEC="${NUCLEI_MAX_SEC:-300}"
NUCLEI_UPDATE_SEC="${NUCLEI_UPDATE_SEC:-60}"
SQLMAP_MAX_SEC="${SQLMAP_MAX_SEC:-120}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/reports/security/$(date +%Y%m%d-%H%M%S)"

host_of() { echo "$1" | sed -E 's#^[a-z]+://(\[[^]]+\]|[^/:]+).*#\1#'; }
for u in "$TARGET" "$API_URL"; do
  case "$(host_of "$u")" in
    localhost|127.0.0.1|'[::1]'|host.docker.internal) ;;
    *) if [ "${ALLOW_REMOTE:-0}" != 1 ]; then echo "ОТКАЗ: $u — не localhost. Сканировать можно только свой локальный стенд (ALLOW_REMOTE=1 — под вашу ответственность)." >&2; exit 2; fi ;;
  esac
done
has() { [[ ",$TOOLS," == *",$1,"* ]]; }
mkdir -p "$OUT"
SUMMARY="$OUT/SUMMARY.md"
echo "# Security scan $(date -Iseconds)" > "$SUMMARY"
echo "Цель: $TARGET · API: $API_URL · Инструменты: $TOOLS" >> "$SUMMARY"
log() { echo -e "\n== $*"; echo -e "\n## $*" >> "$SUMMARY"; }
note() { echo "$*"; echo "- $*" >> "$SUMMARY"; }

if [ "$TOOLS" != semgrep ]; then curl -sf "$API_URL/health" >/dev/null || { echo "API недоступен: $API_URL/health — поднимите стенд (./scripts/up.sh)" >&2; exit 3; }; fi
ORIGIN="$TARGET"
DOCKER_NET=()
[[ "$(host_of "$TARGET")" =~ ^(localhost|127\.0\.0\.1)$ ]] && DOCKER_NET=(--network host)

# --- Токен администратора (опционально) -----------------------------------------------------
ADMIN_TOKEN=""
if [ -n "${ADMIN_PHONE:-}" ] && [ -n "${ADMIN_PASSWORD:-}" ]; then
  ADMIN_TOKEN=$(curl -s -X POST "$API_URL/auth/login" -H 'Content-Type: application/json' -H "Origin: $ORIGIN" \
    --data "$(printf '{"phone":"%s","password":"%s"}' "$ADMIN_PHONE" "$ADMIN_PASSWORD")" \
    | sed -nE 's/.*"accessToken":"([^"]+)".*/\1/p')
  [ -n "$ADMIN_TOKEN" ] && echo "Токен администратора получен (в отчёты не пишется)." || echo "Не удалось войти администратором — админ-эндпоинты пропущены."
fi

# --- Semgrep (SAST) ---------------------------------------------------------------------------
if has semgrep; then
  log "Semgrep"
  ARGS=(scan --metrics=off --config p/owasp-top-ten --config p/typescript --config p/nodejsscan --config p/react --config .semgrep.yml
        --exclude node_modules --exclude dist --exclude '*.spec.ts' --exclude '*.test.ts' --exclude '*.test.tsx' --exclude e2e
        --json --output "$OUT/semgrep.json")
  if command -v semgrep >/dev/null; then (cd "$ROOT" && semgrep "${ARGS[@]}") ; rc=$?
  elif command -v docker >/dev/null; then docker run --rm -v "$ROOT:/src" -w /src semgrep/semgrep semgrep "${ARGS[@]/$OUT/\/src\/reports\/security\/$(basename "$OUT")}"; rc=$?
  else note "semgrep: не установлен и нет docker — пропущено"; rc=-1; fi
  [ -f "$OUT/semgrep.json" ] && note "semgrep: находок $(python3 -c "import json;print(len(json.load(open('$OUT/semgrep.json'))['results']))" 2>/dev/null) (semgrep.json)"
fi

# --- OWASP ZAP baseline + API scan ------------------------------------------------------------
if has zap; then
  log "OWASP ZAP"
  if command -v docker >/dev/null; then
    chmod 777 "$OUT"
    docker run --rm "${DOCKER_NET[@]}" -v "$OUT:/zap/wrk:rw" ghcr.io/zaproxy/zaproxy:stable \
      zap-baseline.py -t "$TARGET" -j -m 3 -r zap-baseline.html -J zap-baseline.json -I
    if curl -sf "$API_URL/docs-json" -o "$OUT/openapi.json"; then
      docker run --rm "${DOCKER_NET[@]}" -v "$OUT:/zap/wrk:rw" ghcr.io/zaproxy/zaproxy:stable \
        zap-api-scan.py -t /zap/wrk/openapi.json -f openapi -O "$API_URL/.." -r zap-api.html -J zap-api.json -I \
        -z "-config replacer.full_list(0).matchtype=REQ_HEADER -config replacer.full_list(0).matchstr=Origin -config replacer.full_list(0).replacement=$ORIGIN"
    else note "ZAP API scan: Swagger выключен (SWAGGER_ENABLED=false) — только baseline"; fi
    for f in "$OUT"/zap-*.json; do [ -f "$f" ] && note "$(basename "$f"): $(python3 -c "
import json,collections;d=json.load(open('$f'));c=collections.Counter(a['riskdesc'].split(' ')[0] for s in d.get('site',[]) for a in s.get('alerts',[]));print(dict(c) or 'нет алертов')")"; done
  elif [ -n "${ZAP_JAR:-}" ] && [ -f "$ZAP_JAR" ]; then
    # без Docker: ZAP jar + план автоматизации (≈ baseline). ZAP_JAVA — java 17+, память ограничена -Xmx.
    sed "s#__TARGET__#$TARGET#g; s#__OUT__#$OUT#g" "$ROOT/scripts/zap-baseline.plan.yaml" > "$OUT/zap-plan.yaml"
    mkdir -p "$OUT/zap-home"
    (cd "$(dirname "$ZAP_JAR")" && timeout -k 10 "${ZAP_MAX_SEC:-300}" "${ZAP_JAVA:-java}" -Xmx"${ZAP_XMX:-384m}" -jar "$ZAP_JAR" -cmd -port "${ZAP_PORT:-8090}" -host 127.0.0.1 \
      -dir "$OUT/zap-home" -config start.checkForUpdates=false -autorun "$OUT/zap-plan.yaml" > "$OUT/zap.log" 2>&1) || note "ZAP: код возврата $? (см. zap.log)"
    rm -rf "$OUT/zap-home"
    for f in "$OUT"/zap-*.json; do [ -f "$f" ] && note "$(basename "$f"): $(python3 -c "
import json,collections;d=json.load(open('$f'));c=collections.Counter(a['riskdesc'].split(' ')[0] for s in d.get('site',[]) for a in s.get('alerts',[]));print(dict(c) or 'нет алертов')")"; done
  else note "ZAP: нужен docker или ZAP_JAR (jar ZAP 2.15+ и Java 17) — пропущено"; fi
fi

# --- Nuclei -----------------------------------------------------------------------------------
if has nuclei; then
  log "Nuclei"
  # -ni: без interactsh (никаких внешних OAST-серверов), -duc: без проверки обновлений; partial-результаты пишутся в jsonl сразу.
  NARGS=(-u "$TARGET" -u "$API_URL/health" -severity info,low,medium,high,critical
         -tags exposure,misconfig,token,xss,sqli,lfi,redirect,cors,headers,config -etags dos,intrusive,fuzz
         -rl 30 -c 5 -bs 5 -timeout 5 -retries 0 -ni -duc -jsonl -o "$OUT/nuclei.jsonl" -silent)
  run_nuclei() { # $@ — команда; возврат 124/137 = превышен лимит
    timeout -k 10 "$NUCLEI_MAX_SEC" "$@"; local rc=$?
    if [ $rc -eq 124 ] || [ $rc -eq 137 ]; then note "nuclei: ПРЕВЫШЕН лимит ${NUCLEI_MAX_SEC} с — процесс остановлен, учтены только частичные результаты";
    elif [ $rc -ne 0 ]; then note "nuclei: завершился с кодом $rc"; fi; }
  # NUCLEI_T=<каталог шаблонов> — узкий набор вместо фильтра по тегам (Nuclei с тегами разбирает все ~14 тыс. шаблонов, ~450+ МБ RAM).
  if [ -n "${NUCLEI_T:-}" ]; then
    NARGS=(-u "$TARGET" -u "$API_URL/health" -t "$NUCLEI_T" -severity info,low,medium,high,critical -etags dos,intrusive,fuzz
           -rl 30 -c 5 -bs 5 -timeout 5 -retries 0 -ni -duc -jsonl -o "$OUT/nuclei.jsonl" -silent); fi
  export GOMEMLIMIT="${GOMEMLIMIT:-256MiB}"
  if command -v nuclei >/dev/null; then
    if [ -d "${NUCLEI_TEMPLATES:-$HOME/nuclei-templates}" ] && [ "${NUCLEI_UPDATE:-0}" != 1 ]; then note "nuclei: используются локальные шаблоны (NUCLEI_UPDATE=1 — обновить)";
    else timeout -k 5 "$NUCLEI_UPDATE_SEC" nuclei -update-templates -silent >/dev/null 2>&1 || note "nuclei: обновление шаблонов не завершилось за ${NUCLEI_UPDATE_SEC} с — пропущено"; fi
    run_nuclei nuclei "${NARGS[@]}"
  elif command -v docker >/dev/null; then run_nuclei docker run --rm "${DOCKER_NET[@]}" -v "$OUT:/out" projectdiscovery/nuclei:latest "${NARGS[@]/$OUT/\/out}"
  else note "nuclei: не установлен и нет docker — пропущено"; fi
  [ -f "$OUT/nuclei.jsonl" ] && note "nuclei: записей $(wc -l < "$OUT/nuclei.jsonl"); severity: $(python3 -c "
import json,collections;print(dict(collections.Counter(json.loads(l)['info']['severity'] for l in open('$OUT/nuclei.jsonl') if l.strip())))")"
fi

# --- sqlmap -----------------------------------------------------------------------------------
if has sqlmap; then
  log "sqlmap"
  SQLMAP=(sqlmap); command -v sqlmap >/dev/null || SQLMAP=(python3 -m sqlmap)
  if ! "${SQLMAP[@]}" --version >/dev/null 2>&1; then note "sqlmap: не установлен (pip install sqlmap) — пропущено"; else
    COMMON=(--batch --level "$SQLMAP_LEVEL" --risk "$SQLMAP_RISK" --dbms PostgreSQL --technique "$SQLMAP_TECHNIQUE" --ignore-code 401,404 --delay "${SQLMAP_DELAY:-0.25}" --timeout 15 --retries 1 --threads "${SQLMAP_THREADS:-1}"
            --output-dir "$OUT/sqlmap" --flush-session --disable-coloring -H "Origin: $ORIGIN")
    run_sqlmap() { local name="$1"; shift
      if [ -n "${SQLMAP_ONLY:-}" ] && [[ ",$SQLMAP_ONLY," != *",$name,"* ]]; then return; fi
      echo "-- $name"; timeout -k 5 "$SQLMAP_MAX_SEC" "${SQLMAP[@]}" "${COMMON[@]}" "$@" > "$OUT/sqlmap-$name.log" 2>&1
      local rc=$?; if [ $rc -eq 124 ] || [ $rc -eq 137 ]; then note "sqlmap $name: ПРЕВЫШЕН лимит ${SQLMAP_MAX_SEC} с — остановлен, результат неполный"; fi
      # «does not seem to be injectable» — это отрицательный результат; находка = только явная точка инъекции.
      if grep -qE "sqlmap identified the following injection point|Parameter: .+ \\((GET|POST|URI|\\(custom\\))" "$OUT/sqlmap-$name.log"; then note "sqlmap $name: НАЙДЕНА ИНЪЕКЦИЯ — см. sqlmap-$name.log";
      elif grep -qE "might be injectable|appears to be .* injectable" "$OUT/sqlmap-$name.log"; then note "sqlmap $name: подозрение эвристики, инъекция не подтверждена — проверить sqlmap-$name.log вручную";
      else note "sqlmap $name: инъекций не найдено (параметров без инъекции: $(grep -cE 'does not seem to be injectable' "$OUT/sqlmap-$name.log"))"; fi; }
    # каталог разбит на две цели, чтобы каждая укладывалась в SQLMAP_MAX_SEC
    run_sqlmap catalog-a -u "$API_URL/products?q=kovrik&category=kovriki&minPrice=150000&maxPrice=850000&sort=popular&page=1" -p q,category,minPrice
    run_sqlmap catalog-b -u "$API_URL/products?q=kovrik&category=kovriki&minPrice=150000&maxPrice=850000&sort=popular&page=1" -p maxPrice,sort,page
    run_sqlmap product -u "$API_URL/products/1*"
    run_sqlmap quote -u "$API_URL/cart/quote" --method POST -H 'Content-Type: application/json' --data '{"items":[{"productId":1,"quantity":1}]}'
    run_sqlmap media -u "$API_URL/media/00000000-0000-4000-8000-000000000000.webp*"
    run_sqlmap webhook -u "$API_URL/payments/webhook/stub*" --method POST -H 'Content-Type: application/json' --data '{"externalId":"stub_1","status":"PAID","amount":1000}'
    # пользовательские маршруты: временный покупатель регистрируется на стенде (токен в отчёты не пишется)
    USER_TOKEN=$(curl -s -X POST "$API_URL/auth/register" -H 'Content-Type: application/json' -H "Origin: $ORIGIN" \
      --data "$(printf '{"name":"Scan User","phone":"+99899%07d","password":"Scan-pass-%s","passwordConfirm":"Scan-pass-%s"}' $((RANDOM*30+RANDOM%30)) "$$" "$$")" \
      | sed -nE 's/.*"accessToken":"([^"]+)".*/\1/p')
    if [ -n "$USER_TOKEN" ]; then
      run_sqlmap orders-my -u "$API_URL/orders/my?page=1&limit=10" -p page,limit -H "Authorization: Bearer $USER_TOKEN"
      run_sqlmap stub-complete -u "$API_URL/payments/stub/stub_00000000-0000-4000-8000-000000000000*/complete" --method POST -H "Authorization: Bearer $USER_TOKEN"
    else note "sqlmap: не удалось зарегистрировать временного покупателя — пользовательские маршруты пропущены"; fi
    if [ -n "$ADMIN_TOKEN" ]; then
      run_sqlmap admin-products -u "$API_URL/admin/products?q=SAM&page=1" -p q,page -H "Authorization: Bearer $ADMIN_TOKEN"
      run_sqlmap admin-orders -u "$API_URL/admin/orders?status=NEW&page=1" -p status,page -H "Authorization: Bearer $ADMIN_TOKEN"
      run_sqlmap admin-audit -u "$API_URL/admin/audit?page=1&limit=20" -p page,limit -H "Authorization: Bearer $ADMIN_TOKEN"
      run_sqlmap admin-product -u "$API_URL/admin/products/1*" -H "Authorization: Bearer $ADMIN_TOKEN"
    fi
    note "Вход/регистрация через sqlmap не сканируются: лимит 20 попыток/15 мин и блокировка телефона (покрыто e2e-тестами SQLi-пейлоадов)."
  fi
fi

# токен вырезается из ВСЕХ файлов отчёта, включая служебные файлы sqlmap (target.txt, log, session)
for T in "$ADMIN_TOKEN" "${USER_TOKEN:-}"; do [ -n "$T" ] || continue; grep -rlF "$T" "$OUT" 2>/dev/null | while read -r f; do
  case "$f" in *.sqlite) rm -f "$f" ;; *) sed -i "s|$T|<redacted>|g" "$f" ;; esac; done; done
grep -rlF "eyJ" "$OUT" >/dev/null 2>&1 && note "ВНИМАНИЕ: в отчётах найден JWT-подобный фрагмент — проверьте перед публикацией"
echo -e "\nОтчёты: $OUT\n"; cat "$SUMMARY"
