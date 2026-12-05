/**
 * Создание / сброс администратора (вызывается из prisma/create-admin.ts, тестируется e2e).
 * Пароль и телефон не логируются: в выводе только маска номера.
 */
import type { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { maskPhone, passwordSchema, phoneSchema } from '@sam777/shared';

export const ADMIN_MIN_PASSWORD = 14;
const ARGON = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export class AdminBootstrapError extends Error {}

export interface CreateAdminInput {
  phone: string | undefined;
  password: string | undefined;
  name?: string;
  /** Разрешить сменить пароль/роль существующего пользователя (ADMIN_UPDATE=yes) */
  update?: boolean;
}

export async function createAdmin(prisma: PrismaClient, input: CreateAdminInput): Promise<string> {
  if (!input.phone || !input.password) throw new AdminBootstrapError('Задайте ADMIN_PHONE и ADMIN_PASSWORD (или ADMIN_PASSWORD_FILE)');
  const phone = phoneSchema.safeParse(input.phone.trim());
  if (!phone.success) throw new AdminBootstrapError('ADMIN_PHONE: номер в формате +998XXXXXXXXX');
  const pw = input.password;
  if (pw.length < ADMIN_MIN_PASSWORD) throw new AdminBootstrapError(`ADMIN_PASSWORD: не короче ${ADMIN_MIN_PASSWORD} символов`);
  if (!passwordSchema.safeParse(pw).success || new Set(pw).size < 6) throw new AdminBootstrapError('ADMIN_PASSWORD: слишком простой или недопустимый пароль');
  if (pw.toLowerCase().includes(phone.data.slice(4))) throw new AdminBootstrapError('ADMIN_PASSWORD не должен содержать номер телефона');
  const masked = maskPhone(phone.data);
  const name = (input.name || 'Администратор').trim().slice(0, 80);

  const existing = await prisma.user.findUnique({ where: { phone: phone.data } });
  if (!existing) {
    await prisma.user.create({ data: { phone: phone.data, name, role: 'ADMIN', passwordHash: await argon2.hash(pw, ARGON) } });
    return `Администратор ${masked} создан`;
  }
  if (!input.update) throw new AdminBootstrapError(`Пользователь ${masked} уже существует. Чтобы сделать его администратором и сменить пароль, задайте ADMIN_UPDATE=yes`);
  await prisma.$transaction([
    prisma.user.update({ where: { id: existing.id }, data: { role: 'ADMIN', passwordHash: await argon2.hash(pw, ARGON) } }),
    // Смена пароля завершает все сессии пользователя
    prisma.refreshToken.updateMany({ where: { userId: existing.id, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
  return `Пользователь ${masked}: роль ADMIN, пароль обновлён, все сессии завершены`;
}
