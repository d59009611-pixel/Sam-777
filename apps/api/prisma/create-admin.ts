/*
 * Создание своего администратора:
 *   ADMIN_PHONE=+998XXXXXXXXX ADMIN_PASSWORD_FILE=/run/secrets/admin_pw npm run admin:create -w @sam777/api
 *   docker compose run --rm -e ADMIN_PHONE=+998... -e ADMIN_PASSWORD migrate node dist/prisma/create-admin.js
 * Пароль: ADMIN_PASSWORD (env) или ADMIN_PASSWORD_FILE (файл). Не короче 14 символов. Не логируется.
 * ADMIN_UPDATE=yes — сделать существующего пользователя администратором и сменить пароль.
 */
import { PrismaClient } from '@prisma/client';
import { readFileSync } from 'fs';
import { AdminBootstrapError, createAdmin } from '../src/bootstrap/create-admin';

async function main() {
  const file = process.env.ADMIN_PASSWORD_FILE;
  const password = file ? readFileSync(file, 'utf8').replace(/\r?\n$/, '') : process.env.ADMIN_PASSWORD;
  const prisma = new PrismaClient();
  try {
    const msg = await createAdmin(prisma, { phone: process.env.ADMIN_PHONE, password, name: process.env.ADMIN_NAME, update: process.env.ADMIN_UPDATE === 'yes' });
    console.log(msg);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  // Только текст ошибки валидации; ни пароля, ни стектрейса
  console.error(e instanceof AdminBootstrapError ? e.message : 'Не удалось создать администратора: ' + ((e as Error)?.constructor?.name ?? 'ошибка'));
  process.exit(1);
});
