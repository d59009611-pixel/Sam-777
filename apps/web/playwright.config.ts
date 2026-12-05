import { defineConfig, devices, type Project } from '@playwright/test';

/**
 * Устройства и браузеры — по флагу E2E_DEVICES (не входят в обычный прогон):
 *   E2E_DEVICES=chromium  — эмуляция Android в Chromium (Pixel 7 412 px, Galaxy S8 360 px — уже макета 400 px)
 *   E2E_DEVICES=all       — плюс iPhone 14 (WebKit) и Firefox; нужны `npx playwright install webkit firefox`
 * Эмуляция ≠ реальный телефон: проверка на устройствах — отдельно (README, «Статус проверки»).
 */
const DEV = process.env.E2E_DEVICES ?? '';
const deviceProjects: Project[] = [];
if (DEV === 'chromium' || DEV === 'all') {
  deviceProjects.push(
    { name: 'android-pixel-7', use: { ...devices['Pixel 7'] }, testMatch: /shop\.spec/ },
    { name: 'android-360', use: { ...devices['Galaxy S8'] }, testMatch: /shop\.spec/ },
  );
}
if (DEV === 'all') {
  deviceProjects.push(
    { name: 'iphone-14-webkit', use: { ...devices['iPhone 14'] }, testMatch: /shop\.spec/ },
    { name: 'firefox-mobile-400', use: { ...devices['Desktop Firefox'], viewport: { width: 400, height: 860 } }, testMatch: /shop\.spec/ },
    { name: 'admin-1440-webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } }, testMatch: /admin\.spec/ },
  );
}

/** E2E против запущенного стека: dev (vite :5173) или docker (nginx :8080) — через E2E_BASE_URL. */
export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    trace: process.env.CI ? 'retain-on-failure' : 'off',
    screenshot: 'only-on-failure',
    // Локальная проверка HTTPS-конфига nginx с самоподписанным сертификатом
    ignoreHTTPSErrors: process.env.E2E_IGNORE_HTTPS_ERRORS === '1',
  },
  projects: [
    { name: 'mobile-400', use: { ...devices['Desktop Chrome'], viewport: { width: 400, height: 860 } }, testMatch: /shop\.spec/ },
    { name: 'admin-1440', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }, testMatch: /admin\.spec/ },
    ...deviceProjects,
  ],
});
