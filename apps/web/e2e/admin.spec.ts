import { expect, test } from '@playwright/test';
import { ADMIN_PASSWORD, ADMIN_PHONE, register } from './helpers';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

async function adminLogin(page: import('@playwright/test').Page) {
  await page.goto('/admin/');
  await page.getByPlaceholder('+998 __ ___ __ __').fill(ADMIN_PHONE);
  await page.getByPlaceholder('Введите пароль').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
}

test('покупатель не попадает в админку', async ({ page }) => {
  await register(page);
  await page.goto('/admin/');
  await expect(page.getByRole('heading', { name: 'Нет доступа' })).toBeVisible();
  await expect(page.getByText('Управление товарами')).toHaveCount(0);
});

test('админ: обзор на реальных данных, без «Пример данных»', async ({ page }) => {
  await adminLogin(page);
  for (const t of ['Выручка, сум', 'Заказы', 'Товары в каталоге', 'Мало на складе', 'Выручка по дням, млн сум', 'Требуют внимания',
    'Управление товарами', 'Редактор товара', 'Категории', 'Последние заказы', 'Складские остатки', 'Быстрая корректировка', 'SAM 777 / ADMIN PANEL']) {
    await expect(page.getByText(t, { exact: true }).first()).toBeVisible();
  }
  await expect(page.getByText('Пример данных')).toHaveCount(0);
  await expect(page.locator('.adm-bar')).toHaveCount(7);
});

test('админ: товар — создать с фото, изменить, удалить', async ({ page }) => {
  await adminLogin(page);
  await page.getByRole('link', { name: /Товары/ }).click();
  await page.getByRole('button', { name: '+ Добавить товар' }).click();
  const ed = page.locator('#editor');
  await expect(ed.getByText('Новый товар')).toBeVisible();
  const name = `E2E коврик ${Date.now() % 100000}`;
  await ed.getByLabel('Название').fill(name);
  await ed.getByLabel('Цена, сум').fill('199000');
  await ed.getByLabel('Скидка, %').fill('10');
  await ed.getByLabel('Остаток, шт.').fill('7');
  await ed.locator('input[type=file]').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: PNG });
  await ed.getByRole('button', { name: 'Создать товар' }).click();
  await expect(page.getByText(/Товар SAM-\d{3,} создан/)).toBeVisible();
  const row = page.locator('tr', { hasText: name });
  await expect(row).toContainText('199 000');
  await expect(row).toContainText('10%');
  await expect(row.locator('img')).toHaveAttribute('src', /\/api\/media\/[0-9a-f-]{36}\.webp$/);
  await ed.getByLabel('Остаток, шт.').fill('3');
  await ed.getByRole('button', { name: 'Сохранить изменения' }).click();
  await expect(page.getByText('Изменения сохранены')).toBeVisible();
  await expect(row).toContainText('3 шт.');
  page.once('dialog', (d) => d.accept());
  await row.getByRole('button', { name: 'Удалить' }).click();
  await expect(page.locator('tr', { hasText: name })).toHaveCount(0);
});

test('админ: склад — приход и быстрая корректировка', async ({ page }) => {
  await adminLogin(page);
  await page.getByRole('link', { name: /Склад/ }).click();
  const row = page.locator('#stock tr', { hasText: 'SAM-006' });
  const before = Number((await row.locator('td').nth(1).textContent())!.replace(/\D/g, ''));
  await page.getByRole('button', { name: '+ Приход товара' }).click();
  await page.getByLabel('Товар', { exact: true }).selectOption({ label: 'SAM-006 / Набор для салона' });
  await page.getByLabel('Количество').fill('5');
  await page.getByRole('button', { name: 'Оприходовать' }).click();
  await expect(page.getByText(`Приход оформлен. Остаток: ${before + 5} шт.`)).toBeVisible();
  await page.getByLabel('Товар для корректировки').selectOption({ label: 'SAM-006 / Набор для салона' });
  await page.getByLabel('Новый остаток').fill(String(before));
  await page.getByRole('button', { name: 'Обновить остаток' }).click();
  await expect(page.getByText(`Остаток обновлён: ${before} шт.`)).toBeVisible();
});

test('админ: смена статуса заказа по машине состояний', async ({ page }) => {
  await adminLogin(page);
  await page.getByRole('link', { name: /Заказы/ }).click();
  await page.getByLabel('Фильтр по статусу').selectOption('NEW');
  const sel = page.locator('#orders tbody select').first();
  await expect(sel).toBeVisible();
  const options = await sel.locator('option').allTextContents();
  expect(options).toEqual(['Новый', 'В сборке', 'Отменён']);
  await sel.selectOption('ASSEMBLING');
  await expect(page.getByText(/Заказ #\d+: В сборке/)).toBeVisible();
  await page.getByRole('button', { name: 'Открыть' }).first().click();
  await expect(page.getByRole('dialog')).toContainText('Состав');
});
