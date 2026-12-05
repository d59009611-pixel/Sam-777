# Проверить перед запуском (production)

`D` — домен магазина (`shop.example.uz`). Команды выполняются на сервере из `/opt/sam777` или с любой внешней машины.
Отметка «в разработке» — что уже проверено без Docker (README → «Статус проверки»); на сервере всё равно повторить.

## Инфраструктура

- [ ] **Docker и compose.** `docker --version` (24+), `docker compose version` (v2.24+), `docker compose ps` — `web` и
      `api` healthy, `migrate` exited (0). *В разработке Docker не запускался — проверить обязательно.*
- [ ] **nginx.** `docker compose exec web nginx -t`; `curl -s -o /dev/null -w '%{http_code}' https://D/.env` → 404,
      `…/.git/config` → 404, `https://D/admin/` → 200 с `X-Robots-Tag: noindex`.
- [ ] **Наружу открыты только 80/443.** С внешней машины: `nmap -Pn -p 1-10000 D` — только 22, 80, 443
      (5432 и 6379 закрыты).
- [ ] **`.env`.** `grep -c change-me .env` → 0; `stat -c %a .env` → 600; `SWAGGER_ENABLED=false`,
      `PAYMENT_STUB_UI=false`, `SEED_DEMO=false`; `curl -s -o /dev/null -w '%{http_code}' https://D/api/docs` → 404.
- [ ] **Демо-данных нет.** `docker compose exec db psql -U postgres -d sam777 -c 'select count(*) from "Order"'` → 0
      до первых заказов; в `"User"` только ваш админ (не `+998900000777`).
- [ ] **Админ создан** командой `create-admin.js` (docs/DEPLOY.md §7), вход в `/admin/` работает.

## HTTPS и куки

- [ ] **HTTPS и редирект.** `curl -sI http://D/x?y=1` → `301 https://D/x?y=1`; `curl -sI -H 'Host: evil.example' http://IP/` →
      редирект на `https://D/`, а не на evil.example.
- [ ] **TLS.** `testssl.sh D` или ssllabs.com/ssltest: TLS 1.2/1.3 только, оценка A/A+;
      `openssl s_client -connect D:443 -tls1_1` → отказ.
- [ ] **HSTS.** `curl -sI https://D/ | grep -i strict-transport` — `max-age=31536000; includeSubDomains; preload`. Если не все
      поддомены на HTTPS — убрать `includeSubDomains; preload` в `docker/nginx/security-headers.conf` до запуска.
- [ ] **Продление сертификата.** `sudo certbot renew --dry-run` — успех; `ls -l certs/` — владелец 101, `privkey.pem` 600.
- [ ] **Secure-куки за прокси.** Войти в магазин → DevTools → Application → Cookies: `sam_rt` — HttpOnly, Secure,
      SameSite=Strict, Path=/api/auth; `sam_csrf` — Secure, SameSite=Strict. Или
      `curl -si https://D/api/auth/login -H 'Content-Type: application/json' -H 'Origin: https://D' -d '{…}' | grep -i set-cookie`.
- [ ] **Реальный IP клиента для rate limit.** С внешней машины 25 раз неверный вход, каждый раз с другим
      `X-Forwarded-For: 1.2.3.N` → после 20 попыток 429 (подмена заголовка не помогает). В `docker compose logs api` —
      внешний IP клиента, а не адрес Docker-сети. Если перед сервером CDN/балансировщик — настроить
      `set_real_ip_from` + `real_ip_header` в nginx и повторить.

## CORS и CSP на боевом домене

- [ ] **CORS.** `curl -si https://D/api/categories -H 'Origin: https://evil.example' | grep -i access-control` — пусто;
      с `Origin: https://D` — разрешено. POST с чужим Origin → 403.
- [ ] **CSP.** `curl -sI https://D/ | grep -i content-security-policy`; открыть магазин и админку в Chrome — в консоли нет
      ошибок CSP (фото, шрифты, оплата). После подключения провайдера проверить его домены (редирект на оплату).

## Сканеры и CI

- [ ] **ZAP baseline по боевому домену.** `docker run --rm -t ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t https://D`
      или `ZAP_JAR=… npm run security:scan` (scripts/security-scan.sh). Ожидается High/Medium 0.
      *В разработке: ZAP 2.17.1 без Docker по локальному стенду — 0 High/Medium/Low.*
- [ ] **Trivy по образам.** `trivy image sam777-api:local`, `trivy image sam777-web:local` (HIGH/CRITICAL).
      *В разработке: только `trivy fs` по исходникам; образы не собирались.*
- [ ] **CI в GitHub.** Загрузить репозиторий, убедиться, что `.github/workflows/ci.yml` зелёный: gitleaks, typecheck,
      unit, e2e API, Playwright `E2E_DEVICES=all` (Chromium, WebKit, Firefox), npm audit, Semgrep, Trivy.
      *Не запускался: репозитория на GitHub нет.* После первого коммита — `gitleaks detect` по всей истории.

## Деньги и фискализация

- [ ] **Боевой платёжный провайдер.** Адаптер Payme/Click/Uzum доделан по спецификации (сейчас заготовка: ссылка на
      оплату и проверка подписи есть, методы уведомлений отвечают 501). Пройдены тест-кейсы провайдера в песочнице
      (`PAYMENT_TEST_MODE=true` только на тестовом стенде); на боевом — `PAYMENT_TEST_MODE=false`,
      `PAYMENT_PROVIDER=…`, ключи в `.env`. `curl https://D/api/payments/config` → `{"online":true,"testMode":false}`.
      Пробная оплата реальной картой на минимальную сумму → заказ «Оплачен».
- [ ] **Вебхук.** URL `https://D/api/payments/webhook/<provider>` зарегистрирован у провайдера; повторная доставка
      не меняет заказ повторно; неверная подпись → 401/403.
- [ ] **Возвраты.** В магазине функции возврата нет: отмена оплаченного заказа возвращает товар на склад, но не
      деньги. Утвердить процедуру (возврат в кабинете провайдера + отмена заказа в админке) или доработать API
      провайдера (Payme `CancelTransaction`, Click/Uzum reversal) до приёма денег.
- [ ] **Фискальные чеки.** У всех товаров заполнены ИКПУ (17 цифр) и код упаковки:
      `docker compose exec db psql -U postgres -d sam777 -c 'select sku,name from "Product" where ikpu is null or "packageCode" is null'`
      → 0 строк. Подключена онлайн-касса/ОФД (чеки через провайдера или фискальный модуль) — интеграции в коде нет;
      ИКПУ и код упаковки сохраняются в позициях заказа для передачи в чек.
- [ ] **Оферта и политика.** `apps/web/src/content/legal/offer.md` и `privacy.md` заполнены юристом, метки
      «ЗАПОЛНИТЬ ЮРИСТОМ» удалены (`grep -c 'ЗАПОЛНИТЬ ЮРИСТОМ' apps/web/src/content/legal/*.md` → 0), веб пересобран;
      на `https://D/offer` нет плашки «Черновик».

## Нагрузка и устройства

- [ ] **Нагрузка на боевом сервере.** `npx autocannon -c 20 -d 30 https://D/api/products` и поиск
      `…/products?q=коврик` — без 5xx, p99 < 1 с; учесть, что nginx ограничивает 20 r/s с одного IP (нагружать с
      нескольких адресов или временно повысить лимит). *В разработке: см. README → «Нагрузка».*
- [ ] **iPhone Safari** (реальный iPhone): каталог, поиск, карточка, корзина, регистрация, вход, оформление, оферта;
      нет горизонтального скролла, таб-бар не перекрывает кнопки, поля не зумятся.
- [ ] **Firefox** (десктоп и Android): те же сценарии + админка (десктоп).
- [ ] **Реальные Android-телефоны** (Chrome, узкий экран 360 px и обычный 412 px): те же сценарии; медленная
      мобильная сеть (3G) — главная и каталог открываются, при отключении сети виден баннер «Нет подключения».

## Эксплуатация

- [ ] **Мониторинг и алерты.** Внешний монитор на `https://D/api/health` (раз в 1 мин; 503 или таймаут → алерт в
      Telegram/почту), на срок сертификата (< 14 дней) и свободное место на диске (< 15%). Проверить, что алерт
      приходит: `docker compose stop redis` → алерт → `docker compose start redis`.
- [ ] **Бэкап.** `/etc/cron.d/sam777-backup` установлен; на следующий день в `/var/backups/sam777` есть свежая копия;
      `backup-verify.sh` вручную → OK; копия уходит за пределы сервера; ключ `/root/.sam777-backup-key` сохранён отдельно.
- [ ] **Восстановление** на отдельном сервере/БД по docs/DEPLOY.md §9 — хотя бы один раз до запуска.
- [ ] **Обновление и откат** отрепетированы (docs/DEPLOY.md §10).
- [ ] **Часовой пояс** `timedatectl` → Asia/Tashkent; время заказов в админке совпадает с местным.
