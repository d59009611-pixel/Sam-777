# START HERE — запустить SAM 777 у себя за 10 минут

Магазин и админка работают **без Docker**: нужны Node.js, PostgreSQL и Redis. Вариант с Docker описан ниже. Боевой
сервер настраивается по [docs/DEPLOY.md](docs/DEPLOY.md).

| Что | Версия | Проверено |
|---|---|---|
| Node.js | **20.11+** (LTS 20 или 22) | 20.20 |
| PostgreSQL | **15+**, с расширением `pg_trgm` (входит в стандартную поставку: `postgresql-contrib` или установщик EDB) | 17 |
| Redis | **7+** (Windows: [Memurai Developer](https://www.memurai.com/) или Redis в WSL) | 8.0 |
| Свободные порты | 3000 (API), 5173 (сайт), 5432, 6379 | |

Все команды выполняются из корня распакованной папки `sam777`. Пароли ниже — только для локального запуска.

> Проверено 01.12.2026: Linux-команды раздела 1 выполнены дословно на чистой копии архива (Node 20.20, PostgreSQL 17,
> Redis 8, пустой кластер) — магазин, фото, Swagger и вход в админку работают. PowerShell-варианты написаны, но
> на Windows не запускались; `.env` с переводами строк Windows (CRLF) Node читает корректно.

---

## 1. Без Docker

### Шаг 1. База данных и роли (один раз)

Две роли: `sam777_owner` — владелец схемы (миграции, seed), `sam777_app` — приложение (только чтение и запись данных).

**Linux:**
```bash
sudo -u postgres psql <<'SQL'
CREATE ROLE sam777_owner LOGIN PASSWORD 'owner_local_pw';
CREATE ROLE sam777_app   LOGIN PASSWORD 'app_local_pw';
CREATE DATABASE sam777 OWNER sam777_owner;
\c sam777
ALTER SCHEMA public OWNER TO sam777_owner;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO sam777_app;
SQL
```

**Windows (PowerShell)** — `psql` из `C:\Program Files\PostgreSQL\17\bin`, пароль пользователя postgres задавался при установке:
```powershell
$env:Path += ";C:\Program Files\PostgreSQL\17\bin"
@'
CREATE ROLE sam777_owner LOGIN PASSWORD 'owner_local_pw';
CREATE ROLE sam777_app   LOGIN PASSWORD 'app_local_pw';
CREATE DATABASE sam777 OWNER sam777_owner;
\c sam777
ALTER SCHEMA public OWNER TO sam777_owner;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO sam777_app;
'@ | psql -U postgres -h 127.0.0.1
```

### Шаг 2. Файлы `.env` для API

В `apps/api/` создаются два файла: `.env` (настройки API) и `.env.owner` (подключение владельца схемы — только для
миграций и seed). Секреты генерируются случайно.

**Linux:**
```bash
J=$(openssl rand -hex 32); W=$(openssl rand -hex 32)
cat > apps/api/.env <<ENV
NODE_ENV=development
PORT=3000
DATABASE_URL=postgresql://sam777_app:app_local_pw@127.0.0.1:5432/sam777
REDIS_URL=redis://127.0.0.1:6379/0
JWT_ACCESS_SECRET=$J
PAYMENT_WEBHOOK_SECRET=$W
COOKIE_SECURE=false
PUBLIC_URL=http://localhost:5173
CORS_ORIGINS=http://localhost:5173,http://localhost:4173
UPLOAD_DIR=./uploads
SWAGGER_ENABLED=true
LOG_LEVEL=info
ENV
echo 'DATABASE_URL=postgresql://sam777_owner:owner_local_pw@127.0.0.1:5432/sam777' > apps/api/.env.owner
```

**Windows (PowerShell):**
```powershell
function Rnd { -join ((1..32) | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) }) }
$J = Rnd; $W = Rnd
@"
NODE_ENV=development
PORT=3000
DATABASE_URL=postgresql://sam777_app:app_local_pw@127.0.0.1:5432/sam777
REDIS_URL=redis://127.0.0.1:6379/0
JWT_ACCESS_SECRET=$J
PAYMENT_WEBHOOK_SECRET=$W
COOKIE_SECURE=false
PUBLIC_URL=http://localhost:5173
CORS_ORIGINS=http://localhost:5173,http://localhost:4173
UPLOAD_DIR=./uploads
SWAGGER_ENABLED=true
LOG_LEVEL=info
"@ | Set-Content -Encoding ascii apps\api\.env
'DATABASE_URL=postgresql://sam777_owner:owner_local_pw@127.0.0.1:5432/sam777' | Set-Content -Encoding ascii apps\api\.env.owner
```

Если у Redis есть пароль: `REDIS_URL=redis://:ПАРОЛЬ@127.0.0.1:6379/0`.

### Шаг 3. Установка и сборка

Одинаково в Linux и PowerShell:
```bash
npm ci
npm run build
```
`npm ci` занимает 1–3 минуты, `npm run build` (общий пакет, API, сайт и админка) — около минуты.

### Шаг 4. Миграции, каталог, администратор

Команды выполняются из `apps/api`. Ключ `--env-file` встроен в Node 20.11+; второй файл (`.env.owner`) подменяет
`DATABASE_URL` на владельца схемы.

**Linux:**
```bash
cd apps/api
node --env-file=.env --env-file=.env.owner ../../node_modules/prisma/build/index.js migrate deploy
node --env-file=.env --env-file=.env.owner dist/prisma/seed.js        # категории и 6 товаров с фото
# SEED_DEMO=true node --env-file=.env --env-file=.env.owner dist/prisma/seed.js   # + демо-покупатель и 24 заказа
ADMIN_PHONE=+998901112233 ADMIN_PASSWORD='Avto-Local-2026-x' node --env-file=.env dist/prisma/create-admin.js
```

**Windows (PowerShell):**
```powershell
cd apps\api
node --env-file=.env --env-file=.env.owner ..\..\node_modules\prisma\build\index.js migrate deploy
node --env-file=.env --env-file=.env.owner dist\prisma\seed.js
# $env:SEED_DEMO='true'; node --env-file=.env --env-file=.env.owner dist\prisma\seed.js; Remove-Item Env:SEED_DEMO
$env:ADMIN_PHONE='+998901112233'; $env:ADMIN_PASSWORD='Avto-Local-2026-x'
node --env-file=.env dist\prisma\create-admin.js
Remove-Item Env:ADMIN_PHONE, Env:ADMIN_PASSWORD
```

Ожидаемый вывод: `All migrations have been successfully applied`, `seed done`, затем строка о создании администратора
с маской номера (`+998 90 *** ** 33`). Свой номер и пароль подставьте сами. Требования к паролю: не короче
14 символов, буквы и цифры, хотя бы 6 разных символов, номер телефона внутри пароля запрещён.

### Шаг 5. Запуск

Терминал 1 — API (из `apps/api`):
```bash
node --env-file=.env dist/src/main.js
```
Терминал 2 — сайт и админка (из корня `sam777`):
```bash
npm run dev:web
```

### Шаг 6. Адреса и вход

| Что | Адрес |
|---|---|
| Магазин | http://localhost:5173/ |
| Админка | http://localhost:5173/admin/ |
| Проверка API | http://localhost:3000/api/health → `{"status":"ok","checks":{"db":"ok","redis":"ok"}}` |
| Swagger (документация API) | http://localhost:3000/api/docs |

**Вход в админку:** откройте `/admin/`, введите номер **без +998** (префикс поле подставит само), например
`901112233`, и пароль из шага 4. Покупатель регистрируется на сайте сам (`/register`). Оплата в локальном режиме
тестовая: онлайн-оплата помечена «(тестовый режим)» и отмечается на странице `/pay/…`.

Остановить: `Ctrl+C` в обоих терминалах. Повторный запуск — только шаг 5.

---

## 2. Через Docker

> ⚠️ Docker-вариант написан, но в среде разработки **не запускался** (Docker был недоступен). Запуск без Docker
> (раздел 1) проверен на чистой копии архива.

Нужны Docker 24+ с `docker compose` v2 (Windows и macOS — Docker Desktop). Магазин: http://localhost:8080/,
админка: http://localhost:8080/admin/, проверка: http://localhost:8080/api/health.

**Linux / macOS** — скрипт сам создаёт `.env` со случайными секретами, собирает образы, применяет миграции, наполняет
каталог и создаёт админа (пароль печатается один раз):
```bash
ADMIN_PHONE=+998901112233 ./scripts/up.sh
./scripts/down.sh        # остановить (данные сохраняются)
```

**Windows (PowerShell)** — `up.sh` требует bash (можно запустить той же командой из Git Bash или WSL). Вручную:
```powershell
Copy-Item .env.example .env
$keys = 'POSTGRES_PASSWORD','DB_OWNER_PASSWORD','DB_APP_PASSWORD','REDIS_PASSWORD','JWT_ACCESS_SECRET','PAYMENT_WEBHOOK_SECRET'
(Get-Content .env) | ForEach-Object {
  $l = $_
  foreach ($k in $keys) { if ($l -like "$k=*") { $l = "$k=" + (-join ((1..32) | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) })) } }
  $l
} | Set-Content -Encoding ascii .env.new
Move-Item -Force .env.new .env
docker compose up -d --build
docker compose ps        # web и api — healthy, migrate — exited (0)
$env:ADMIN_PASSWORD = 'Avto-Local-2026-x'
docker compose run --rm -e ADMIN_PHONE=+998901112233 -e ADMIN_PASSWORD migrate node dist/prisma/create-admin.js
Remove-Item Env:ADMIN_PASSWORD
docker compose down      # остановить
```

Демо-заказы: `SEED_DEMO=true` и `SEED_DEMO_ALLOW_PRODUCTION=yes` в `.env`, затем `docker compose run --rm migrate`.

---

## 3. Типичные ошибки запуска

| Симптом | Причина и что делать |
|---|---|
| `npm ci`: `EBADENGINE` / `Unsupported engine` | Node старше 20.11. Установите Node 20 или 22 LTS (`node -v`). |
| `node: bad option: --env-file` | Node старше 20.6. Обновите Node. |
| `npm ci` падает на `argon2` / `node-gyp` | Готовый бинарник не подошёл, идёт сборка из исходников. Linux: `sudo apt install build-essential python3`; Windows: «Visual Studio Build Tools» (C++). Затем `npm rebuild argon2`. |
| PowerShell: `npm.ps1 cannot be loaded … running scripts is disabled` | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` (или вызывайте `npm.cmd`). |
| `P1001: Can't reach database server` | PostgreSQL не запущен или слушает другой порт. Linux: `sudo systemctl start postgresql`; Windows: служба `postgresql-x64-17`. |
| `P1000: Authentication failed` | Пароль в `DATABASE_URL` не совпадает с ролью из шага 1. |
| `permission denied for schema public` при миграции | Миграция запущена от `sam777_app`. Запускайте с `--env-file=.env.owner` (шаг 4). |
| `extension "pg_trgm" is not available` | Нет пакета contrib. Linux: `sudo apt install postgresql-contrib`; Windows: переустановить EDB со стандартными компонентами. |
| `Invalid environment: JWT_ACCESS_SECRET …` | Секрет короче 32 символов или API запущен не из `apps/api` (не найден `.env`). |
| `Cannot find module '…/dist/…'` | Не выполнена сборка: `npm run build` в корне. |
| `/api/health` → 503, `"redis":"down"`; вход — «Сервис временно недоступен» | Redis не запущен или нужен пароль в `REDIS_URL`. Проверка: `redis-cli ping` → `PONG`. |
| Вход или регистрация → 403 «Недопустимый источник запроса» | Сайт открыт не по тому адресу: используйте `http://localhost:5173` (не `127.0.0.1`) или добавьте адрес в `CORS_ORIGINS` и `PUBLIC_URL`. |
| После входа сразу выкидывает | `COOKIE_SECURE=true` при работе по http (особенно Safari) → поставьте `false` в `apps/api/.env`. |
| `Port 5173 is already in use` / `EADDRINUSE :3000` | Порт занят другим процессом — закройте его (порты фиксированы). |
| Нет фото товаров | Seed и API запущены из разных папок (`UPLOAD_DIR=./uploads` считается от текущей). Запускайте оба из `apps/api`; повторный seed восстановит фото. |
| «Слишком много попыток», вход заблокирован | 5 неудачных входов → блокировка на 15 минут. Локально можно сбросить: `redis-cli FLUSHDB`. |
| `create-admin` отказывает: номер уже есть | Смена пароля — та же команда с `ADMIN_UPDATE=yes`. |
| Docker: `yaml: unknown tag !override` | Compose старше v2.24 (нужно только для HTTPS-режима сервера). Обновите Docker. |
| Docker: `migrate` exited (1) | `docker compose logs migrate`; чаще всего пароли БД изменили после первого запуска (том создан со старыми). Локально: `docker compose down -v` и заново. |
| Docker: порт 8080 занят | `HTTP_PORT=8081` в `.env`, затем `docker compose up -d`. |
