import { expect, test } from '@playwright/test';
import { register, sum } from './helpers';

test('главная: тексты и порядок блоков из макета, админка не в меню', async ({ page }) => {
  await page.goto('/');
  const order = ['Аксессуары для вашего авто', 'Категории', 'Новинки', 'Доставка по всему Узбекистану', 'Смотреть все товары',
    'ПОПУЛЯРНЫЕ ТОВАРЫ', 'Больше стиля. Меньше затрат.', 'Ваш автомобиль. Ваш характер.', 'Доставка и оплата', 'Поможем с выбором'];
  const ys: number[] = [];
  for (const t of order) {
    const el = page.getByText(t, { exact: true }).first();
    await expect(el).toBeVisible();
    ys.push((await el.boundingBox())!.y);
  }
  expect([...ys].sort((a, b) => a - b)).toEqual(ys);
  await expect(page.locator('a[href^="/admin"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Открыть меню' }).click();
  await expect(page.getByRole('navigation', { name: 'Меню' })).toContainText('Категории');
  await expect(page.getByRole('navigation', { name: 'Меню' })).toContainText('Доставка');
});

test('каталог: категория, поиск, сортировка', async ({ page }) => {
  await page.goto('/catalog');
  await expect(page.getByText(/Вы посмотрели все \d+ товар/)).toBeVisible();
  await page.getByRole('button', { name: 'Рули', exact: true }).click();
  await expect(page).toHaveURL(/category=ruli/);
  await expect(page.locator('.pcard')).toHaveCount(2);
  await page.getByRole('button', { name: 'Сбросить' }).click();
  await expect(page).not.toHaveURL(/category=/);
  await expect(page.locator('.pcard')).not.toHaveCount(2);
  await page.getByPlaceholder('Найти аксессуар').fill('Чехлы');
  await expect(page.locator('.pcard')).toHaveCount(1);
  await expect(page.locator('.pcard__name')).toHaveText('Чехлы Premium');
  await page.getByPlaceholder('Найти аксессуар').fill('');
  await page.getByRole('button', { name: /Цена ↓|Цена$/ }).last().click();
  await expect(page).toHaveURL(/sort=price_desc/);
  const prices = await page.locator('.pcard__price').allTextContents();
  const nums = prices.map((p) => sum(p.split('сум')[0]));
  expect([...nums].sort((a, b) => b - a)).toEqual(nums);
});

test('корзина: итог считает сервер, подмена цены в localStorage не работает', async ({ page }) => {
  await page.goto('/cart');
  await expect(page.getByText('Пока ничего нет')).toBeVisible();
  await page.evaluate(() => localStorage.setItem('sam777.cart', JSON.stringify([{ productId: 1, quantity: 2, price: 1 }, { productId: 4, quantity: 1, finalPrice: 1 }])));
  await page.reload();
  await expect(page.getByText('Ваш заказ')).toBeVisible();
  await expect(page.getByText('Товары · 3 шт.')).toBeVisible();
  await expect(page.locator('.summary__total b')).not.toHaveText('—'); // ждём серверный расчёт
  await expect(page.locator('.cline__price')).toHaveCount(2);
  const lines = await page.locator('.cline__price').allTextContents();
  expect(lines.every((l) => sum(l) >= 150_000)).toBe(true);
  const total = sum(await page.locator('.summary__total b').textContent() ?? '');
  const items = sum(await page.locator('.summary__row').first().locator('span').last().textContent() ?? '');
  expect(total).toBe(items + 30_000);
  await page.getByRole('button', { name: 'Увеличить' }).first().click();
  await expect(page.getByText('Товары · 4 шт.')).toBeVisible();
});

test('оформление заказа: требует входа, создаёт заказ, очищает корзину', async ({ page }) => {
  await page.goto('/catalog');
  await page.locator('.pcard').filter({ hasText: 'Набор для салона' }).getByRole('button', { name: /В корзину/ }).click();
  await page.goto('/cart');
  await page.getByRole('button', { name: /Оформить заказ/ }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fcheckout/);
  await page.getByRole('link', { name: 'Зарегистрироваться' }).click();
  await expect(page).toHaveURL(/\/register\?next=/);
  await register(page, { navigate: false });
  await expect(page).toHaveURL(/\/checkout/);
  await page.getByPlaceholder('Ташкент').fill('Самарканд');
  await page.getByPlaceholder('Улица, дом, ориентир').fill('ул. Регистан, 1');
  await page.getByRole('button', { name: /Подтвердить заказ/ }).click();
  await expect(page.getByRole('heading', { name: /Заказ №\d{4,}/ })).toBeVisible();
  await expect(page.getByText('Новый')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('sam777.cart'))).toBe('[]');
  await page.goto('/profile');
  await expect(page.getByText(/№\d{4,}/).first()).toBeVisible();
});

test('регистрация: ошибки телефона и паролей из макета', async ({ page }) => {
  await page.goto('/register');
  const phone = page.getByPlaceholder('+998 __ ___ __ __');
  await phone.fill('90123'); await phone.blur();
  await expect(page.getByText('Введите номер в формате +998 XX XXX XX XX')).toBeVisible();
  await phone.fill('901234567');
  await expect(page.getByText('Номер указан верно')).toBeVisible();
  await page.getByPlaceholder('Придумайте пароль').fill('Secret-pass1');
  const c = page.getByPlaceholder('Введите пароль ещё раз');
  await c.fill('Secret-pass2'); await c.blur();
  await expect(page.getByText('Пароли не совпадают. Попробуйте ещё раз.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Зарегистрироваться/ })).toBeDisabled();
  await expect(page.getByText('Кнопка недоступна, пока ошибки не исправлены.')).toBeVisible();
});

test('вход: единая ошибка без раскрытия, существует ли номер', async ({ page }) => {
  await page.goto('/login');
  await page.getByPlaceholder('+998 __ ___ __ __').fill('991112233');
  await page.getByPlaceholder('Введите пароль').fill('wrong-password-1');
  await page.getByRole('button', { name: /Войти/ }).click();
  await expect(page.getByRole('alert')).toHaveText('Неверный номер телефона или пароль');
});

test('шапки из PDF: светлая с поиском и тёмное меню', async ({ page }) => {
  await page.goto('/favorites');
  const bar = page.locator('.search-bar');
  await expect(bar.getByPlaceholder('Поиск')).toBeVisible();
  // луна и глобус неактивны, как в макете: не кнопки и скрыты от скринридеров
  await expect(bar.locator('.search-bar__icon--off')).toHaveCount(2);
  await expect(bar.locator('button.search-bar__icon--off')).toHaveCount(0);
  await bar.getByRole('button', { name: 'Открыть меню' }).last().click();
  const menu = page.locator('#main-menu.menu-dark');
  await expect(menu.getByRole('link')).toHaveText(['Доставка', 'Новинка', 'Категория']);
  await bar.getByPlaceholder('Поиск').fill('Руль');
  await bar.getByPlaceholder('Поиск').press('Enter');
  await expect(page).toHaveURL(/\/catalog\?q=%D0%A0%D1%83%D0%BB%D1%8C$/);
  await expect(page.getByPlaceholder('Найти аксессуар')).toHaveValue('Руль');
  // каталог: шапка с эмблемой, колесо открывает тёмное меню (PDF стр. 16/17 → 18)
  await page.getByRole('button', { name: 'Открыть меню' }).click();
  await expect(page.locator('#main-menu.menu-dark').getByRole('link')).toHaveText(['Доставка', 'Новинка', 'Категория']);
  await page.locator('#main-menu').getByRole('link', { name: 'Категория' }).click();
  await expect(page.locator('#main-menu')).toHaveCount(0);
});
