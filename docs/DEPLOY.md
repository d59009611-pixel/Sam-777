# Запуск на сервере (Ubuntu 22.04 / 24.04)

> ⚠️ **Docker-часть не запускалась**: в среде разработки Docker недоступен. Те же конфиги nginx, сборка, миграции,
> seed, создание админа, HTTPS-редирект, healthcheck и бэкап проверены **без Docker** (nginx 1.26 + PostgreSQL 17 +
> Redis 8 напрямую, см. README → «Статус проверки»). При первом развёртывании пройдите [CHECKLIST.md](../CHECKLIST.md).

Пути в инструкции: проект — `/opt/sam777`, бэкапы — `/var/backups/sam777`, домен — `shop.example.uz`
(замените на свой). Все команды — от пользователя с `sudo`.

## 0. Что нужно

* VPS: 2 vCPU, 2–4 ГБ RAM, 20+ ГБ диска; сервер и бэкапы лучше в Узбекистане (docs/BACKUP_AND_PERSONAL_DATA.md §2).
* Домен с A-записью (и AAAA, если есть IPv6) на IP сервера. Открытые порты 80 и 443.

## 1. Подготовка сервера

```bash
sudo apt update && sudo apt -y upgrade
sudo timedatectl set-timezone Asia/Tashkent          # время cron и логов
sudo apt -y install ufw unattended-upgrades openssl curl unzip
sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw enable
```

Вход по SSH — только по ключу (`PasswordAuthentication no` в `/etc/ssh/sshd_config`).

## 2. Docker

```bash
curl -fsSL https://get.docker.com | sudo sh        # официальный репозиторий Docker
docker --version             # нужен 24+
docker compose version       # нужен v2.24+ (тег !override в docker-compose.https.yml)
```

> Docker публикует порты в обход ufw. В проекте наружу публикуется только `web` (80/443); БД и Redis портов не
> публикуют.

## 3. Код

```bash
sudo mkdir -p /opt/sam777 && sudo chown "$USER" /opt/sam777
unzip SAM777-avtotuning.zip -d /tmp/sam && cp -a /tmp/sam/sam777/. /opt/sam777/ && cd /opt/sam777
```

## 4. `.env` и секреты

```bash
cd /opt/sam777 && cp .env.example .env && chmod 600 .env
r() { openssl rand -hex "$1"; }
sed -i -e "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(r 24)/" \
       -e "s/^DB_OWNER_PASSWORD=.*/DB_OWNER_PASSWORD=$(r 24)/" \
       -e "s/^DB_APP_PASSWORD=.*/DB_APP_PASSWORD=$(r 24)/" \
       -e "s/^REDIS_PASSWORD=.*/REDIS_PASSWORD=$(r 24)/" \
       -e "s/^JWT_ACCESS_SECRET=.*/JWT_ACCESS_SECRET=$(r 48)/" \
       -e "s/^PAYMENT_WEBHOOK_SECRET=.*/PAYMENT_WEBHOOK_SECRET=$(r 32)/" .env
grep -c change-me .env      # должно быть 0
```

Затем отредактируйте `.env` (`nano .env`):

| Переменная | Значение в production |
|---|---|
| `DOMAIN` | `shop.example.uz` |
| `PUBLIC_URL` | `https://shop.example.uz` (из него же берётся CORS и проверка Origin) |
| `COOKIE_SECURE` | `true` |
| `SWAGGER_ENABLED` | `false` |
| `PAYMENT_TEST_MODE` | `false` (онлайн-оплата скрыта, пока не подключён боевой провайдер, §11) |
| `PAYMENT_STUB_UI` | `false` |
| `SEED_DEMO` / `SEED_DEMO_ALLOW_PRODUCTION` | `false` / `no` |
| `SEED_CATALOG` | `true` — 6 товаров из макета; `false` — только категории |
| `VITE_SHOP_PHONE` | телефон магазина для кнопки «Связаться» |
| `LOG_LEVEL` | `info` |

Добавьте строку, чтобы все команды `docker compose` (и скрипты бэкапа) работали в HTTPS-режиме:

```bash
echo 'COMPOSE_FILE=docker-compose.yml:docker-compose.https.yml' >> .env
```

Секреты хранятся только в `.env` на сервере (права 600) и в менеджере паролей владельца. Смена
`JWT_ACCESS_SECRET` разлогинивает всех; смена паролей БД требует `ALTER ROLE` в PostgreSQL.

## 5. HTTPS (Let's Encrypt)

nginx в HTTPS-режиме не стартует без сертификата, поэтому первый выпуск — в режиме `standalone` (до запуска
сайта, порт 80 свободен), продление — через webroot работающего nginx без остановки.

```bash
sudo snap install --classic certbot && sudo ln -sf /snap/bin/certbot /usr/bin/certbot
cd /opt/sam777 && mkdir -p certbot-webroot
sudo certbot certonly --standalone -d shop.example.uz -m admin@example.uz --agree-tos -n \
     --deploy-hook /opt/sam777/scripts/certbot-deploy-hook.sh
ls -l certs/                 # fullchain.pem (644), privkey.pem (600), владелец 101 — nginx в контейнере
# после запуска сайта (§6) переключить продление на webroot:
sudo certbot reconfigure --cert-name shop.example.uz --webroot -w /opt/sam777/certbot-webroot
sudo certbot renew --dry-run
```

`certbot-deploy-hook.sh` после каждого продления копирует сертификат в `certs/` и делает `nginx -s reload`.
Таймер продления certbot ставит сам (`systemctl list-timers | grep certbot`).

Что даёт `docker-compose.https.yml`: порт 80 — только ACME (`/.well-known/acme-challenge/`), `/healthz` и 301 на
`https://$DOMAIN` (Host из запроса не используется); 443 — TLS 1.2/1.3, ECDHE, HTTP/2, HSTS.

## 6. Сборка и запуск

```bash
cd /opt/sam777
docker compose build
docker compose up -d          # db, redis → migrate (миграции + seed каталога) → api → web
docker compose ps             # web и api — healthy, migrate — exited (0)
docker compose logs migrate | tail -5     # «seed done»
```

Миграции применяются автоматически сервисом `migrate` при каждом `up` (`prisma migrate deploy` от роли
`sam777_owner`); приложение работает от роли `sam777_app` (только DML). Вручную:
`docker compose run --rm migrate`.

## 7. Администратор

Пользователи seed'ом не создаются; демо-админа `+998900000777` в production нет.

```bash
read -rs -p 'Пароль (>= 14 символов): ' ADMIN_PASSWORD && export ADMIN_PASSWORD; echo
docker compose run --rm -e ADMIN_PHONE=+998XXXXXXXXX -e ADMIN_PASSWORD migrate node dist/prisma/create-admin.js
unset ADMIN_PASSWORD
```

* Пароль ≥ 14 символов, буквы и цифры, ≥ 6 разных символов, не содержит номер. В вывод попадает только маска номера.
* Сменить пароль: то же с `-e ADMIN_UPDATE=yes` (все сессии этого пользователя отзываются).
* Вместо переменной можно передать файл: `-e ADMIN_PASSWORD_FILE=/run/secrets/...` (смонтировать в контейнер).

## 8. Проверка после запуска

```bash
curl -fsS https://shop.example.uz/api/health   # {"status":"ok","checks":{"db":"ok","redis":"ok"}}
curl -sI http://shop.example.uz/ | head -3      # 301 → https://shop.example.uz/
curl -sI https://shop.example.uz/ | grep -iE 'strict-transport|content-security|x-frame|x-content-type'
curl -s -o /dev/null -w '%{http_code}\n' https://shop.example.uz/.env   # 404
```

`/api/health` отвечает 503 `{"status":"degraded"}`, если недоступна БД или Redis (таймаут проверки 2 с) —
подключите внешний мониторинг (UptimeRobot, Healthchecks, Zabbix) на этот адрес с алертом в Telegram/почту.
`/healthz` — проверка самого nginx. Полный список проверок перед запуском — [CHECKLIST.md](../CHECKLIST.md).

## 9. Бэкап по cron

```bash
sudo sh -c 'openssl rand -base64 48 > /root/.sam777-backup-key && chmod 600 /root/.sam777-backup-key'
sudo mkdir -p /var/backups/sam777 && sudo chmod 700 /var/backups/sam777
sudo cp scripts/cron/sam777-backup /etc/cron.d/ && sudo chmod 644 /etc/cron.d/sam777-backup
# первый прогон вручную:
cd /opt/sam777 && sudo BACKUP_DIR=/var/backups/sam777 BACKUP_PASSPHRASE_FILE=/root/.sam777-backup-key ./scripts/backup.sh
sudo BACKUP_DIR=/var/backups/sam777 BACKUP_PASSPHRASE_FILE=/root/.sam777-backup-key ./scripts/backup-verify.sh   # «OK»
```

* Каждый день в 03:30 — копия БД (`pg_dump -Fc`) и фото, AES-256, sha256, хранение 14 дней.
* По воскресеньям в 05:00 — `backup-verify.sh`: восстанавливает последнюю копию во временную БД
  `sam777_restore_check`, сверяет число строк, миграции, права `sam777_app`, архив фото, возраст копии (≤ 26 ч)
  и удаляет временную БД. Ошибка → ненулевой код, письмо cron (MAILTO) и запись в `/var/log/sam777-backup.log`.
* **Копируйте `/var/backups/sam777` за пределы сервера** (rclone/rsync в другой ЦОД) и храните ключ
  `/root/.sam777-backup-key` отдельно от копий — без него восстановление невозможно.
* Восстановление рабочей БД: `docker compose stop api`, затем
  `I_UNDERSTAND=yes BACKUP_PASSPHRASE_FILE=/root/.sam777-backup-key ./scripts/restore.sh /var/backups/sam777/sam777-ДАТА.dump.enc`,
  `docker compose start api`. Фото: распаковать `*.uploads.tgz` в том `uploads` (подробно —
  docs/BACKUP_AND_PERSONAL_DATA.md §4). Если пропали только фото seed-товаров, их восстановит `docker compose run --rm migrate`.

## 10. Обновление и откат

```bash
cd /opt/sam777
sudo BACKUP_DIR=/var/backups/sam777 BACKUP_PASSPHRASE_FILE=/root/.sam777-backup-key ./scripts/backup.sh   # 1. копия
docker tag sam777-api:local sam777-api:prev && docker tag sam777-web:local sam777-web:prev              # 2. метка для отката
# 3. новый код: распаковать архив поверх (.env, certs/, certbot-webroot/ не трогать) или git pull
docker compose build && docker compose up -d                                                             # 4. миграции + перезапуск
curl -fsS https://shop.example.uz/api/health                                                             # 5. проверка
```

Откат кода (если новая версия не содержала миграций БД):

```bash
docker tag sam777-api:prev sam777-api:local && docker tag sam777-web:prev sam777-web:local
docker compose up -d --no-build
```

Миграции только вперёд: если обновление изменило схему БД, откат = старые образы **и** восстановление копии из
шага 1 (`restore.sh`, см. §9). API завершает текущие запросы при остановке (`stop_grace_period: 15s`).

## 11. Платежи

* По умолчанию `PAYMENT_TEST_MODE=false`: онлайн-оплата в оформлении заказа скрыта, сервер отклоняет её с
  понятным сообщением, работает оплата при получении. Заглушка `stub` в production не работает.
* `PAYMENT_PROVIDER=payme|click|uzum` и ключи (`PAYME_*`, `CLICK_*`, `UZUM_*`) — только в `.env`. Без ключей выбранного
  провайдера API не стартует.
* **Адаптеры Payme, Click, Uzum — заготовки**: ссылка на оплату и проверка подписи/авторизации сделаны, протоколы
  уведомлений (JSON-RPC Payme, Prepare Click, методы Uzum) отвечают 501. Перед приёмом денег их нужно доделать по
  документации провайдера и пройти его тест-кейсы в песочнице (`PAYMENT_TEST_MODE=true` только на тестовом стенде).
* Вебхук: `https://shop.example.uz/api/payments/webhook/<provider>`; принимается только от выбранного провайдера.

## 12. Эксплуатация

* Логи: `docker compose logs -f api web` (ротация 10 МБ × 5 на контейнер; телефоны маскированы, паролей и токенов нет).
* Пул соединений БД: `connection_limit=10` в `DATABASE_URL` api. При исчерпании пула API отвечает 503 с
  `Retry-After`, а не 500. Масштабирование — увеличить лимит и `max_connections` PostgreSQL согласованно.
* Rate limit: nginx (`limit_req` по реальному IP) + лимиты API в Redis. Если перед сервером стоит ещё один прокси/CDN,
  настройте `real_ip_header`/`set_real_ip_from` в nginx, иначе все клиенты получат один IP.
* Юридические тексты: `apps/web/src/content/legal/offer.md`, `privacy.md` → `docker compose build web && docker compose up -d web`.
