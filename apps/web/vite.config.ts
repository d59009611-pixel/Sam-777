/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const apiTarget = process.env.VITE_API_PROXY || 'http://127.0.0.1:3000';

/** Заголовки из docker/nginx/security-headers.conf (единый источник); в docker-сборке файла может не быть. */
function nginxSecurityHeaders(): Record<string, string> {
  const file = r('../../docker/nginx/security-headers.conf');
  if (!existsSync(file)) return {};
  const out: Record<string, string> = {};
  for (const m of readFileSync(file, 'utf8').matchAll(/^add_header\s+(\S+)\s+"([^"]*)"/gm)) {
    if (m[1] !== 'Strict-Transport-Security') out[m[1]] = m[2];
  }
  return out;
}

/** Админка — отдельное SPA (/admin/*): в dev/preview отдаём admin/index.html, как это делает nginx. */
function adminSpaFallback(): Plugin {
  const rewrite = (req: { url?: string }, _res: unknown, next: () => void) => {
    const path = (req.url || '').split('?')[0];
    if (/^\/admin(\/[^.]*)?$/.test(path) && !path.startsWith('/admin/assets')) req.url = '/admin/index.html';
    next();
  };
  return {
    name: 'admin-spa-fallback',
    configureServer(s) { s.middlewares.use(rewrite); },
    configurePreviewServer(s) { s.middlewares.use(rewrite); },
  };
}

export default defineConfig({
  plugins: [react(), adminSpaFallback()],
  resolve: { alias: { '@sam777/shared': r('../../packages/shared/src/index.ts') } },
  server: { port: 5173, strictPort: true, proxy: { '/api': { target: apiTarget } } },
  // preview отдаёт те же заголовки безопасности, что nginx (кроме HSTS — тут http), чтобы e2e шли под строгим CSP
  preview: { port: 4173, strictPort: true, headers: nginxSecurityHeaders(), proxy: { '/api': { target: apiTarget } } },
  build: {
    sourcemap: false,
    assetsInlineLimit: 0, // без data: URI — строгий CSP img-src 'self'
    rollupOptions: { input: { main: r('index.html'), admin: r('admin/index.html') } },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
});
