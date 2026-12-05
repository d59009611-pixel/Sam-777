# SAM 777 · AVTOTUNING — интернет-магазин автоаксессуаров

Магазин (мобильная вёрстка 400 px с адаптацией до десктопа) и админ-панель (1440 px) по макетам Figma/PDF.
Валюта — сум (UZS), язык — русский. Узбекистан.

| Часть | Стек |
|---|---|
| `apps/web` | React 19, Vite 6, React Router 7, TanStack Query 5, Zod; два бандла: магазин `/` и админка `/admin/` |
| `apps/api` | NestJS 11 (Express 5), Prisma 6.19 + PostgreSQL 17, Redis (7.4 в Docker, тесты — на 8), argon2id, sharp, pino |
| `packages/shared` | общие Zod-схемы, расчёт цен/итогов, статусы заказов, форматирование |
| `docker/`, `docker-compose.yml` | nginx (единственный опубликованный порт), api, migrate, db, redis |

## Запуск одной командой (Docker)

Нужны Docker 24+ с `docker compose` v2 (для HTTPS — v2.24+) и `openssl`.

```bash
ADMIN_PHONE=+998XXXXXXXXX ./scripts/up.sh                 # или: npm run up
SEED_DEMO=true ADMIN_PHONE=+998XXXXXXXXX ./scripts/up.sh  # то же + демо-покупатель и 24 заказа (только для показа)
```

Скрипт при первом запуске создаёт `.env` из `.env.example` со **случайными** секретами (БД, Redis, JWT, вебхук),
собирает образы, применяет миграции и seed каталога (пользователей seed не создаёт), ждёт готовности и, если задан
`ADMIN_PHONE`, создаёт администратора со случайным паролем — пароль печатается один раз и нигде не сохраняется.

* Магазин: http://localhost:8080/ · Админка: http://localhost:8080/admin/ · Health: http://localhost:8080/api/health
* Остановить: `./scripts/down.sh` (данные в volume сохраняются)

Порт публикуется только на `127.0.0.1` (`HTTP_BIND`, `HTTP_PORT`). **Боевой сервер** (домен, Let's Encrypt,
`docker-compose.https.yml`, админ, бэкап по cron, обновление и откат) — [docs/DEPLOY.md](docs/DEPLOY.md),
проверка перед запуском — [CHECKLIST.md](CHECKLIST.md).

> ⚠️ Docker-сборка, compose и `up.sh` **не запускались** — в среде разработки Docker недоступен. Те же конфиги nginx,
> сборка, миграции, seed и админ проверены без Docker (см. ниже).

## Статус проверки (01.12.2026)

Стенд без Docker: nginx 1.26.3 с конфигами `docker/nginx/*` → API (production-сборка) → PostgreSQL 17 + Redis 8.
Сырые отчёты сканеров — `reports/security/20261201-final/`.

### Проверено

| Что | Чем | Результат |
|---|---|---|
| Чистая установка с нуля | `npm ci` (в 2 шага: `--ignore-scripts` + `npm rebuild`), сборка shared/api/web, `migrate deploy`, seed на новой БД | собирается; найдено и исправлено: без `prisma generate` сборка падала |
| Production-seed | seed ×2 на пустой БД (`NODE_ENV=production`) | 7 категорий, 6 товаров, 0 пользователей, 0 заказов; идемпотентен; `SEED_DEMO=true` в production → ошибка |
| Создание админа | `create-admin.js` | пароль < 14 символов / из одного символа → отказ; вывод — только маска номера; повтор без `ADMIN_UPDATE=yes` → отказ |
| API: e2e и пентест-сценарии (RBAC на каждом админ-маршруте, IDOR, mass assignment, подмена цены/скидки/количества, отрицательные и дробные значения, переполнение, idempotency, подмена статуса, гонка 50 заказов на последний остаток, повтор refresh, брутфорс, enumeration по тексту и времени, CSRF, CORS, вредные файлы, path traversal, SSRF-поля, ReDoS, огромные тела, вебхуки: подпись, повтор, сумма, тестовый режим, ИКПУ, логи без секретов) | Jest e2e на PostgreSQL 17 + Redis 8 | **146 / 146** (13,6 с) |
| API unit (изображения, подписи Payme/Click/Uzum, режим платежей, кэш каталога, ZodPipe, отказы инфраструктуры, seed-политика, админ) | Jest | **34 / 34** |
| Общий пакет (цены, статусы, схемы ИКПУ) | Vitest | **12 / 12** |
| Фронт unit (маска телефона, корзина, токены, офлайн-ошибки, оферта/политика) | Vitest | **74 / 74** |
| Магазин 400 px и админка 1440 px через nginx (HTTP и HTTPS) под строгим CSP | Playwright, Chromium | **12 / 12** (HTTPS-стенд — 12 / 12) |
| Устройства | Chromium-эмуляция Pixel 7, Galaxy S8 360, iPhone SE, iPhone 14, iPad Mini, 1440 × 8 страниц | горизонтального скролла, перекрытий таб-баром и обрезанных кнопок нет |
| WebKit (iPhone 14) и Firefox | Playwright `E2E_DEVICES=all` в песочнице | **частично**: Chromium-устройства все; Firefox 5 / 7; WebKit — корзина, регистрация, вход, остальное — таймауты от нехватки ресурсов песочницы |
| Медленная сеть и офлайн | Chromium throttling | Slow 3G: текст главной 4,3 с, всё 18,5 с (800 КБ); Fast 3G 1,6 / 5,3 с; офлайн — баннер и понятные ошибки |
| Доступность | axe-core 4.14.1 (WCAG 2.1 AA + best practice), Tab-обход | 0 нарушений на 8 страницах магазина (с офертой) и 6 админки (было: нет landmarks, ссылки без имени, лента без клавиатуры, нет h1, нет фокуса) |
| nginx | curl через стенд | заголовки CSP/HSTS/COOP/COEP/CORP/Permissions/nosniff/XFO; `.env`, `.git` → 404; ACME 200; подделка X-Forwarded-For не обходит лимит (20 × 401 → 429) |
| HTTPS | nginx-https.conf с самоподписанным сертификатом | 301 на `https://$DOMAIN` (чужой Host игнорируется), TLS 1.2/1.3, TLS 1.0/1.1 отклоняются, h2, HSTS; куки `sam_rt` HttpOnly Secure SameSite=Strict |
| Отказы | остановка Redis / PostgreSQL под стендом | health 503 с `checks`, каталог работает без Redis, вход 503 «Сервис временно недоступен…», без стектрейсов; после подъёма 200; slowloris → 408 за 22 с |
| Graceful shutdown | SIGTERM под нагрузкой | 3 / 3 запроса в полёте получили 200, выход за 54 мс, висящих процессов нет |
| Нагрузка (10 006 товаров, без лимитов, напрямую в API, 10–20 соединений × 10 с) | autocannon 8 | ошибок 0. Поиск без кэша: 48 → **141 rps**, p50 417 → **139 мс** (pg_trgm + GIN); с кэшем каталог/поиск/товар 1536–1934 rps, p50 8–10 мс; вход 72 rps (argon2); заказ 166 rps |
| Rate limit под нагрузкой | 50 соединений через nginx | 240 × 200 (= burst + 20 r/s), остальное 429, 5xx 0 |
| Исчерпание пула БД | `connection_limit=1`, 200 соединений | 503 + `Retry-After`, ни одного 500, после нагрузки 200 |
| Nuclei | 3.11.1, 1 009 шаблонов, 216 с / 175 МБ | 2 × info (robots.txt) |
| sqlmap | 1.10.11, уровень 3 / риск 2, 12 целей, 31 параметр | инъекций нет |
| Semgrep | 1.187.0 + свои правила | 12, все разобраны (найдено и исправлено: `$host` в редиректе) |
| ZAP baseline | 2.17.1 jar + JRE 17 (без Docker), 20 с / 349 МБ | High 0, Medium 0, Low 0, Info 1 |
| Trivy fs | 0.76.2 | 1: deepmerge-ts (принятый риск); исправлено: effect → 3.22.1, образ web от USER 101 |
| gitleaks | 8.30.1: рабочее дерево, сборки, логи | 0 (тестовые пароли в allowlist); секретов в бандле, логах и ответах об ошибках нет |
| npm audit | `--omit=dev` | 4 high — принятые риски (ниже) |
| Бэкап и восстановление | `backup.sh` → `backup-verify.sh` на PostgreSQL 17 | OK за 1,5 с, все таблицы и миграции совпали; испорченная копия → ошибка |

### Не проверено — и как проверить

| Пункт | Почему | Как проверить |
|---|---|---|
| Docker: сборка образов, compose, `up.sh`, healthcheck контейнеров, бэкап через `docker compose exec` | Docker недоступен в среде | `ADMIN_PHONE=… ./scripts/up.sh && docker compose ps` — всё healthy; CHECKLIST.md «Инфраструктура» |
| Let's Encrypt и боевой домен | нет домена и внешнего IP | docs/DEPLOY.md §5, `certbot renew --dry-run`, ssllabs.com |
| Trivy по образам | образы не собирались (нет Docker) | `trivy image sam777-api:local`, `sam777-web:local` или CI job |
| CI в GitHub, gitleaks по истории | репозитория на GitHub нет, в архиве нет истории git | запушить, дождаться зелёного `ci` |
| WebKit / Firefox полностью | в песочнице браузеры работают, но слишком медленно (таймауты) | CI (`E2E_DEVICES=all`) или локально `npx playwright install webkit firefox && E2E_DEVICES=all npm run test:e2e:web` |
| Реальные iPhone Safari и Android | нет устройств | CHECKLIST.md «Нагрузка и устройства» |
| Lighthouse | Lighthouse не устанавливался; доступность проверена axe | `npx lighthouse https://домен --view` |
| Боевая оплата, возвраты, фискальные чеки | нет ключей; адаптеры — заготовки | тест-кейсы провайдера в песочнице, CHECKLIST.md «Деньги и фискализация» |
| sqlmap по входу/регистрации и `stub-complete` | лимиты попыток; заглушка выключена на стенде (404) | покрыто e2e; при необходимости — sqlmap с повышенным лимитом на тестовом стенде |
| Расписание cron | cron-демон в песочнице не запускался (проверены файл и команды вручную) | на следующий день после установки — свежая копия в `/var/backups/sam777` |
| Нагрузка на боевом железе | замеры — в песочнице (~1 ГБ RAM) | CHECKLIST.md «Нагрузка» |

### Принятые риски

* **Prisma CLI** (`prisma` → `@prisma/config` → `deepmerge-ts`, 3 × high в npm audit): DoS при разборе конфигурации
  CLI. Выполняется только при `prisma migrate` с доверенной конфигурацией, в работающем API не используется. Исправлено
  только в Prisma 7 — переход отдельной задачей.
* **Zod 3** (1 × high, память на огромных массивах): исправлено только в Zod 4. Закрыто на входе: тело > 100 КБ → 413,
  массивы > 200 элементов и вложенность > 10 отклоняются до валидации, в ответе ≤ 20 ошибок (unit + e2e: 45 000
  элементов → 400 менее чем за 1 с).
* Перебор номеров через регистрацию (без SMS не скрыть) — под лимитом попыток с IP.
* Пароль покупателя от 8 символов (по макету) — компенсируется argon2id, блокировкой и лимитами.
* При исчерпании пула БД каждый отказ пишется в лог отдельной строкой (warn), nginx логирует каждый отказ
  `limit_req` — при атаке логи растут быстро (ротация 10 МБ × 5).

### Что сделать перед приёмом денег

1. Доделать адаптер выбранного провайдера (Payme / Click / Uzum — сейчас заготовки, методы уведомлений → 501),
   пройти его тест-кейсы в песочнице, затем `PAYMENT_TEST_MODE=false`, `PAYMENT_STUB_UI=false`, боевые ключи в `.env`.
2. Определить процедуру возвратов (в магазине возврата денег нет) и фискализацию чеков: заполнить ИКПУ и код
   упаковки у **всех** товаров, подключить кассу/ОФД.
3. Юрист заполняет `apps/web/src/content/legal/offer.md` и `privacy.md` (метки «ЗАПОЛНИТЬ ЮРИСТОМ»), пересборка веба.
4. Развернуть по docs/DEPLOY.md и пройти весь CHECKLIST.md (Docker, HTTPS, ZAP и Trivy по боевому домену, CI,
   реальные устройства, мониторинг, бэкап с копией вне сервера и проверкой восстановления).

## Разработка без Docker

Нужны Node 20.11+, PostgreSQL 15+ и Redis 7+.

```bash
npm ci
# роли и БД (один раз, от суперпользователя PostgreSQL): см. docker/postgres/01-roles.sh
#   sam777_owner — владелец схемы (миграции), sam777_app — только DML (приложение)
# переменные окружения API: DATABASE_URL (роль sam777_app), REDIS_URL, JWT_ACCESS_SECRET, PAYMENT_WEBHOOK_SECRET,
#   PUBLIC_URL, CORS_ORIGINS, UPLOAD_DIR — полный список и проверки: apps/api/src/config/env.ts
npm run build:shared
npm run prisma:generate -w @sam777/api
DATABASE_URL=postgresql://sam777_owner:…@localhost:5432/sam777 npx -w @sam777/api prisma migrate deploy
npm run build -w @sam777/api
DATABASE_URL=…sam777_owner… npm run seed -w @sam777/api            # каталог; SEED_DEMO=true — демо-заказы
DATABASE_URL=…sam777_owner… ADMIN_PHONE=+998… ADMIN_PASSWORD=… npm run admin:create -w @sam777/api
npm run dev:api        # http://127.0.0.1:3000/api  (Swagger: /api/docs при SWAGGER_ENABLED=true)
npm run dev:web        # http://localhost:5173  (proxy /api → :3000; добавьте origin в CORS_ORIGINS)
```

В `NODE_ENV=production` API не стартует с секретами-заглушками (`change-me…`) и короткими ключами.

## Тесты и проверки

```bash
npm run typecheck                 # shared + api + web
npm test                          # unit: shared (Vitest), api (Jest), web (Vitest)
npm run test:e2e:api              # e2e + pentest-сценарии API на реальных PostgreSQL/Redis (нужна БД sam777_test)
npm run build && npm run test:e2e:web   # Playwright: магазин 400 px и админка 1440 px на production-сборке
E2E_DEVICES=chromium npm run test:e2e:web   # + эмуляция Android 412/360 px; E2E_DEVICES=all — ещё iPhone (WebKit) и Firefox
npm run security:scan             # Semgrep, ZAP, Nuclei, sqlmap по ЛОКАЛЬНОМУ стенду (лимиты времени внутри)
```

CI (`.github/workflows/ci.yml`): gitleaks → typecheck/unit/e2e/build/Playwright → `npm audit` → Semgrep → Trivy.

## Администратор

* Создаётся только командой `create-admin` (seed пользователей не создаёт, демо-админа в production нет):
  `docker compose run --rm -e ADMIN_PHONE=+998… -e ADMIN_PASSWORD migrate node dist/prisma/create-admin.js`
  (без Docker — `npm run admin:create -w @sam777/api`). Пароль ≥ 14 символов, ≥ 6 разных символов, без номера телефона;
  можно передать файлом (`ADMIN_PASSWORD_FILE`). В вывод попадает только маска номера.
* Сменить пароль: та же команда с `-e ADMIN_UPDATE=yes` — все сессии этого пользователя отзываются.
* Восстановления доступа через интерфейс нет (нет в макете, «Забыли пароль?» → обратиться в магазин).
* Админка не связана с меню магазина, доступ — только роль `ADMIN` (проверяется сервером в каждом запросе).

## Бэкапы

`./scripts/backup.sh` (pg_dump + фото, AES-256, sha256, ротация), `./scripts/restore.sh`, `./scripts/backup-verify.sh`
(восстановление последней копии во временную БД и сверка) и cron-файл `scripts/cron/sam777-backup` (ежедневно 03:30,
проверка по воскресеньям) — установка в docs/DEPLOY.md §9, подробности в
[docs/BACKUP_AND_PERSONAL_DATA.md](docs/BACKUP_AND_PERSONAL_DATA.md).

## Документы

* [START_HERE.md](START_HERE.md) — запустить у себя за 10 минут (без Docker и с Docker, Linux и Windows), типичные ошибки
* [docs/DEPLOY.md](docs/DEPLOY.md) — пошаговый запуск на сервере Ubuntu: Docker, `.env`, HTTPS, админ, cron, обновление и откат
* [CHECKLIST.md](CHECKLIST.md) — что проверить перед запуском, с командами
* [SECURITY.md](SECURITY.md) — модель угроз, меры защиты, чек-лист, реагирование на инциденты
* [PENTEST_REPORT.md](PENTEST_REPORT.md) — что проверено, найдено и исправлено, что не проверено
* [ASSUMPTIONS.md](ASSUMPTIONS.md) — допущения и разночтения макета
* [docs/BACKUP_AND_PERSONAL_DATA.md](docs/BACKUP_AND_PERSONAL_DATA.md) — бэкапы и персональные данные (закон РУз)
* `apps/web/src/content/legal/` — тексты оферты и политики конфиденциальности (заполнить юристом)
* `reports/` — отчёты сканеров (Nuclei, ZAP, sqlmap, Semgrep, Trivy, npm audit) и нагрузочных тестов, см. reports/README.md
* `design/` — исходные макеты (PDF, архивы PNG) и фото из макета в высоком разрешении, см. design/README.md
