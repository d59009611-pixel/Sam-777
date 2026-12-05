import { expect, type Page } from '@playwright/test';

export const ADMIN_PHONE = (process.env.E2E_ADMIN_PHONE ?? '+998900000777').replace(/^\+998/, '');
export const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? 'Sam777-Admin-2026!';
export const randomPhone = () => `99${String(Math.floor(1e6 + Math.random() * 8.9e6)).slice(0, 7)}`;
export const sum = (s: string) => Number(s.replace(/\D/g, ''));

/** navigate=false — заполнить уже открытую форму (например, /register?next=/checkout). */
export async function register(page: Page, { navigate = true, phone = randomPhone(), password = 'Shop-pass-2026' } = {}) {
  if (navigate) await page.goto('/register');
  await page.getByPlaceholder('Как к вам обращаться').fill('Тест Покупатель');
  await page.getByPlaceholder('+998 __ ___ __ __').fill(phone);
  await page.getByPlaceholder('Придумайте пароль').fill(password);
  await page.getByPlaceholder('Введите пароль ещё раз').fill(password);
  await page.getByRole('button', { name: /Зарегистрироваться/ }).click();
  await expect(page).not.toHaveURL(/\/register/);
  return { phone, password };
}
