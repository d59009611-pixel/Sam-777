# Безопасность SAM 777

Ориентир — OWASP ASVS 4.0.3 уровень 2 и OWASP Top 10 2021 / API Security Top 10 2023.
Результаты проверок — в [PENTEST_REPORT.md](PENTEST_REPORT.md), отклонения — в [ASSUMPTIONS.md](ASSUMPTIONS.md) §6,
что проверено и что нет (Docker, nginx, ZAP, Trivy, HTTPS, CI, платёжный провайдер, нагрузка, устройства) — README.md, «Статус проверки».

## 1. Архитектура и границы доверия

```
Интернет ──HTTPS──► nginx (единственный опубликованный порт, 127.0.0.1:8080 по умолчанию)
                     ├─ /         статика магазина (строгий CSP)
                     ├─ /admin/   статика админки (noindex, no-store)
                     └─ /api/     → api:3000 (сеть frontend)
api ──(сеть backend, internal: без выхода наружу)──► PostgreSQL 17 (роль sam777_app, только DML)
                                                 └► Redis 8 (пароль, опасные команды переименованы)
migrate (одноразовый) ── роль sam777_owner: миграции + seed
```

* Браузер не доверенный: **цены, скидки, итоги, статусы и остатки считает только сервер**.
* nginx перезаписывает `X-Forwarded-For` своим `$remote_addr`, `Host` фиксирован (`sam777-api`); API доверяет
  ровно одному прокси (`trust proxy = 1`).
* Контейнеры: non-root, `read_only`, `cap_drop: ALL`, `no-new-privileges`, tini; у БД и Redis нет портов наружу.

## 2. Модель угроз (STRIDE) → защита → проверка

| # | Угроза | Защита | Где проверено |
|---|---|---|---|
| S1 | Подбор пароля / credential stuffing | argon2id (m=19456, t=2, p=1); блокировка телефона после 5 ошибок на 15 мин; 20 входов/15 мин и 10 регистраций/час с IP; глобально 300 запросов/мин; `Retry-After` | `auth.e2e-spec.ts` |
| S2 | Перебор существующих телефонов | единая ошибка «Неверный номер телефона или пароль», dummy-hash для выравнивания времени; регистрация — общий 409 под лимитом (принятый риск) | `auth.e2e-spec.ts`, Playwright «вход» |
| S3 | Подделка/кража JWT | HS256 c секретом ≥ 32 байт, проверка `alg`, `iss`, `aud`, `typ`, срок 15 мин; пользователь и роль **перечитываются из БД** в каждом запросе; access-токен только в памяти вкладки | `security.e2e-spec.ts` (alg none, чужой секрет, подмена payload/роли, истёкший, чужая aud) |
| S4 | Кража/повтор refresh-сессии | opaque 32 байта, в БД только sha256; cookie `sam_rt` HttpOnly + Secure + SameSite=Strict, path `/api/auth`; ротация при каждом обновлении; повторное использование → отзыв всей семьи | `auth.e2e-spec.ts` |
| T1 | CSRF | SameSite=Strict + double-submit `sam_csrf`/`X-CSRF-Token` на refresh/logout; проверка `Origin` по allowlist для всех мутаций; только `application/json` (multipart — лишь загрузка фото) | `auth.e2e-spec.ts`, `security.e2e-spec.ts` |
| T2 | Подмена цены/итога/статуса, mass assignment | Zod `.strict()` на каждом входе (лишние поля → 400); цены и итоги из БД (`calcFinalPrice`/`calcTotals`); количество 1..99, ≤ 50 строк, без дублей | `orders.e2e-spec.ts`, `admin.e2e-spec.ts`, Playwright «корзина» |
| T3 | Prototype pollution | middleware отклоняет `__proto__` / `constructor` / `prototype`; body ≤ 100 КБ; query parser `simple` | `security.e2e-spec.ts` |
| T4 | SQL-инъекция | только Prisma (параметризованные запросы); `$queryRaw` только tagged; LIKE-шаблоны экранируются (`escapeLike`); Semgrep-правило `sam777-no-raw-unsafe` | `security.e2e-spec.ts`, sqlmap |
| T5 | XSS | React без `dangerouslySetInnerHTML` (правило `sam777-no-dangerous-html`); CSP `script-src 'self'` без inline, `default-src 'none'` для API; `assetsInlineLimit: 0` | `security.e2e-spec.ts`, Nuclei, Playwright под CSP |
| T6 | Вредоносная загрузка файла | multer в памяти, ≤ 10 МБ; проверка MIME и magic bytes JPEG/PNG; перекодирование sharp → WebP (EXIF удаляется, `limitInputPixels` 40 Мп); имя `randomUUID().webp`; хранение вне webroot; отдача по строгому regex с `nosniff` и `CSP: sandbox` | `admin.e2e-spec.ts` (php, svg, html, полиглот, gif, PNG-бомба, > 10 МБ, traversal), `image.service.spec.ts` |
| T7 | Гонки на складе / двойной заказ | транзакция, `SELECT … FOR UPDATE` по товарам в порядке id, `CHECK (stock >= 0)` в БД; `Idempotency-Key` (уникален по пользователю + хэш тела) | `orders.e2e-spec.ts` (15 параллельных заказов на остаток 3 → ровно 3; параллельные повторы ключа) |
| T8 | Подделка платёжного вебхука | HMAC-SHA256 по `ts.raw`, окно 300 с, сравнение за постоянное время; идемпотентность по `(provider, eventId)`; сверка суммы; переход только из `PENDING` | `payments.e2e-spec.ts`, `stub.provider.spec.ts` |
| R1 | Отрицание действий администратора | `AuditLog` для всех изменений; у роли приложения нет UPDATE/DELETE/TRUNCATE на `AuditLog` (append-only на уровне БД) | `security.e2e-spec.ts`, `admin.e2e-spec.ts` |
| I1 | IDOR (чужие заказы, платежи) | выборки всегда с `userId` владельца; чужой ресурс → 404 | `security.e2e-spec.ts`, `payments.e2e-spec.ts` |
| I2 | Утечка ПДн и секретов в логах | pino `redact` (пароли, токены, cookie, Authorization), маскирование телефонов, URL без query; ошибки без стек-трейсов наружу | `logger.spec.ts` |
| I3 | Утечка через заголовки/кэш | Helmet; HSTS (preload); `Cache-Control: no-store` для API; `X-Powered-By` выключен; CORS — точный allowlist с credentials | `security.e2e-spec.ts`, Nuclei |
| I4 | Секреты в репозитории | `.env` в `.gitignore`, `up.sh` генерирует случайные секреты; API в production не стартует с `change-me…`; gitleaks в CI | CI, ручная проверка |
| D1 | Отказ в обслуживании | лимиты Redis по IP/пользователю (заказы 10/мин); nginx `limit_req 20r/s`, `client_max_body_size 11m`; пагинация ≤ 50; ограничение пикселей изображений; регулярные выражения без вложенных квантификаторов | `security.e2e-spec.ts`, `auth.e2e-spec.ts` |
| E1 | Повышение привилегий | глобальные guards: лимит → JWT (**deny by default**, исключения только `@Public`) → роли (`@Roles('ADMIN')`); роль из БД, а не из токена | `security.e2e-spec.ts` (матрица 18 админ-эндпоинтов; сканирование метаданных `@Public`) |
| E2 | Открытый редирект после входа | `safeNext()` — только относительные пути, без `//`, `/\`, `/admin` | `register.test.tsx` |
| E3 | Компрометация БД-учётки приложения | роль `sam777_app`: только DML, без DDL, без доступа к `_prisma_migrations`; миграции — отдельной ролью | `security.e2e-spec.ts` |
| T9 | Отметка заказа оплаченным в обход провайдера | `PAYMENT_TEST_MODE` (в production по умолчанию `false`): заглушка `stub`, её вебхук и `/pay/:id` недоступны; ONLINE скрыт и отклоняется сервером, пока не подключён провайдер; вебхук принимается только от выбранного `PAYMENT_PROVIDER`; ключи провайдеров только из env | `payments.e2e-spec.ts`, `providers.spec.ts` |
| E4 | Демо-учётки и слабый админ в production | seed не создаёт пользователей; админ — только `create-admin` (≥ 14 символов, ≥ 6 разных, без номера, без логирования); демо-данные в production только с `SEED_DEMO_ALLOW_PRODUCTION=yes` | `bootstrap.e2e-spec.ts`, `seed-policy.spec.ts` |
| D2 | Отказ Redis/БД, исчерпание пула, медленные клиенты, огромные массивы | 503 + `Retry-After` без деталей; health с `checks`; лимиты входа/заказа fail-closed; таймауты HTTP-сервера; ZodPipe: массивы ≤ 200, вложенность ≤ 10; микрокэш каталога, trigram-индексы поиска | `infra-errors.spec.ts`, `zod.spec.ts`, `abuse.e2e-spec.ts`, стенд |
| S5 | Host header injection в редиректе HTTPS | `Location` строится из `DOMAIN` (env), а не из `Host` | Semgrep, curl на стенде |

## 3. Принятые риски

* Перебор номеров через регистрацию (см. S2) — до появления SMS-подтверждения.
* Пароль покупателя от 8 символов (макет) — компенсирующие меры в S1.
* Access-токен формально действителен до 15 минут после выхода, но пользователь и роль проверяются в БД в
  каждом запросе, поэтому удаление пользователя и снятие роли действуют сразу.
* Платёжные адаптеры Payme/Click/Uzum — заготовки (ссылка на оплату и проверка подписи/авторизации есть, методы
  уведомлений → 501); до доработки онлайн-оплата в production выключена (`PAYMENT_TEST_MODE=false`). При доработке —
  подпись и IP-allowlist по документации провайдера, сверка суммы, идемпотентность.
* Возвратов денег в магазине нет — отмена оплаченного заказа возвращает только товар на склад.
* Prisma CLI (3 × high в `npm audit`: `prisma` → `@prisma/config` → `deepmerge-ts`; `effect` обновлён до 3.22.1) —
  только при `prisma migrate` с доверенной конфигурацией, в работающем API не используется; исправлено в Prisma 7.
* Zod 3 (1 × high, огромные массивы) — ZodPipe отклоняет массивы > 200 элементов и вложенность > 10 до валидации,
  тело > 100 КБ → 413; в ответе не больше 20 ошибок.
* При атаке на пул БД или лимиты каждый отказ пишется в лог отдельной строкой — логи растут быстро (ротация 10 МБ × 5).
* Docker-стенд, Trivy по образам, боевой HTTPS и CI не запускались (нет Docker, домена, репозитория). nginx, HTTPS с
  самоподписанным сертификатом и ZAP проверены без Docker — README «Статус проверки», PENTEST_REPORT.md.

## 4. Чек-лист перед запуском в продакшен

Полный список с командами — [CHECKLIST.md](CHECKLIST.md), порядок развёртывания — [docs/DEPLOY.md](docs/DEPLOY.md).
Самое важное для безопасности:

- [ ] HTTPS: `docker-compose.https.yml` + `docker/nginx/nginx-https.conf`, Let's Encrypt (webroot, `certbot-deploy-hook.sh`),
      `DOMAIN` задан, редирект с HTTP; TLS 1.2/1.3; HSTS с `includeSubDomains; preload` — только если все поддомены на HTTPS
- [ ] `.env`: случайные секреты, права `600`, не в git; `PUBLIC_URL=https://домен`, `COOKIE_SECURE=true`,
      `SWAGGER_ENABLED=false`, `SEED_DEMO=false`
- [ ] Платежи: `PAYMENT_TEST_MODE=false`, `PAYMENT_STUB_UI=false`; боевой провайдер доделан и проверен в песочнице, либо
      только оплата при получении
- [ ] Админ создан `create-admin` (пароль ≥ 14 символов в менеджере паролей); демо-админа `+998900000777` нет
- [ ] Реальный IP клиента для лимитов (подделка `X-Forwarded-For` не обходит лимит; при CDN — `set_real_ip_from`)
- [ ] Наружу открыты только 80/443; БД и Redis портов не публикуют
- [ ] Бэкап по cron (`scripts/cron/sam777-backup`), копия вне сервера, еженедельная `backup-verify.sh`
- [ ] Оферта и политика конфиденциальности заполнены юристом (метки «ЗАПОЛНИТЬ ЮРИСТОМ» удалены)
- [ ] CI зелёный: gitleaks, тесты, `npm audit`, Semgrep, Trivy (в т. ч. образы); ZAP baseline по боевому домену
- [ ] Мониторинг `/api/health` с алертом; Dependabot включён

## 5. Зависимости и цепочка поставок

`package-lock.json` фиксирует версии; `npm ci` в CI и Docker. GitHub Actions закреплены по SHA. Dependabot:
npm, Docker, docker-compose, Actions с задержкой 7 дней (мажорные npm — 14 дней и вручную). Trivy сканирует
файловую систему и оба образа. Базовые образы: `node:20.19-alpine3.21`, `nginxinc/nginx-unprivileged:1.27-alpine`.

## 6. Реагирование на инциденты

1. **Обнаружение:** алерты по логам (всплеск 401/429, ошибки 5xx, сработавший отзыв семьи refresh-токенов,
   неожиданные записи `AuditLog`), сообщения пользователей.
2. **Сдерживание:** `docker compose stop web` (витрина офлайн) или блокировка IP на nginx; при утечке
   учётки администратора — снять роль в БД (действует мгновенно — роль читается из БД в каждом запросе).
3. **Смена секретов:** `JWT_ACCESS_SECRET` (разлогинит всех за ≤ 15 мин), удаление строк `RefreshToken`
   (немедленный выход всех), `PAYMENT_WEBHOOK_SECRET`, пароли БД и Redis → `docker compose up -d`.
4. **Расследование:** `AuditLog` (кто, что, когда, IP), логи nginx и API (без паролей и токенов, телефоны маскированы).
5. **Восстановление:** из зашифрованного бэкапа (`scripts/restore.sh`) после устранения причины.
6. **Уведомление:** при утечке ПДн — субъекты и уполномоченный орган в порядке, установленном законом
   «О персональных данных» (docs/BACKUP_AND_PERSONAL_DATA.md §3).
7. **Разбор:** причина, тест-регрессия, запись в PENTEST_REPORT.md.

## 7. Сообщить об уязвимости

Пишите владельцу магазина (контакты — на странице «Контакты»); не тестируйте боевой сайт без письменного
разрешения. `scripts/security-scan.sh` отказывается сканировать не-localhost без `ALLOW_REMOTE=1`.
