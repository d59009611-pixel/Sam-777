import type { AuthResponse, PublicUser } from '@sam777/shared';

/**
 * HTTP-клиент. Access-токен хранится только в памяти (не в localStorage — защита от кражи через XSS),
 * refresh — в httpOnly cookie. Обновление сессии single-flight внутри вкладки и сериализовано между вкладками
 * через Web Locks, чтобы ротация refresh-токена не принималась сервером за повторное использование.
 */
export class ApiError extends Error {
  constructor(public status: number, public body: { message?: string | string[]; errors?: { path: string; message: string }[] } | null) {
    super(Array.isArray(body?.message) ? body!.message.join(', ') : body?.message || `Ошибка ${status}`);
  }
}

type Listener = (user: PublicUser | null) => void;
let accessToken: string | null = null;
let currentUser: PublicUser | null = null;
let refreshing: Promise<boolean> | null = null;
const listeners = new Set<Listener>();

export const session = {
  get user() { return currentUser; },
  get token() { return accessToken; },
  set(r: AuthResponse | null) {
    accessToken = r?.accessToken ?? null;
    currentUser = r?.user ?? null;
    listeners.forEach((l) => l(currentUser));
  },
  subscribe(l: Listener) { listeners.add(l); return () => { listeners.delete(l); }; },
};

export function readCookie(name: string): string | null {
  const m = document.cookie.split('; ').find((c) => c.startsWith(`${name}=`));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : null;
}

async function parse(res: Response) {
  const text = await res.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch { return null; }
}

async function refreshOnce(): Promise<boolean> {
  const csrf = readCookie('sam_csrf');
  if (!csrf) { session.set(null); return false; }
  const res = await fetch('/api/auth/refresh', {
    method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: '{}',
  });
  if (!res.ok) { session.set(null); return false; }
  session.set((await res.json()) as AuthResponse);
  return true;
}

/** Обновить сессию по refresh-cookie. Безопасно вызывать параллельно. */
export function refreshSession(): Promise<boolean> {
  if (!refreshing) {
    const run = (): Promise<boolean> => refreshOnce().catch(() => false);
    const locks = (navigator as unknown as { locks?: { request: (n: string, cb: () => Promise<boolean>) => Promise<boolean> } }).locks;
    const p: Promise<boolean> = (locks ? locks.request('sam777-refresh', run) : run()).finally(() => { refreshing = null; });
    refreshing = p;
    return p;
  }
  return refreshing;
}

export interface RequestOptions { method?: string; body?: unknown; headers?: Record<string, string>; signal?: AbortSignal; retry?: boolean }

export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, headers = {}, signal, retry = true } = opts;
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const make = () => fetch(`/api${path}`, {
    method, signal, credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      ...(body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
  });
  let res = await make();
  if (res.status === 401 && retry && accessToken) {
    if (await refreshSession()) res = await make();
  }
  if (!res.ok) throw new ApiError(res.status, await parse(res));
  if (res.status === 204) return undefined as T;
  return (await parse(res)) as T;
}

export const authApi = {
  async login(phone: string, password: string) {
    const r = await api<AuthResponse>('/auth/login', { method: 'POST', body: { phone, password }, retry: false });
    session.set(r); return r;
  },
  async register(body: { name: string; phone: string; password: string; passwordConfirm: string }) {
    const r = await api<AuthResponse>('/auth/register', { method: 'POST', body, retry: false });
    session.set(r); return r;
  },
  async logout() {
    const csrf = readCookie('sam_csrf') || '';
    try { await api<void>('/auth/logout', { method: 'POST', body: {}, headers: { 'X-CSRF-Token': csrf }, retry: false }); }
    finally { session.set(null); }
  },
};

/** Человекочитаемое сообщение об ошибке (без технических деталей). */
export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 429) return e.message || 'Слишком много попыток. Попробуйте позже.';
    if (e.status >= 500) return 'Сервис временно недоступен. Попробуйте позже.';
    if (e.body?.errors?.length) return e.body.errors[0].message;
    return e.message;
  }
  if (e instanceof DOMException && e.name === 'AbortError') return 'Запрос прерван. Попробуйте ещё раз.';
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'Нет подключения к интернету. Проверьте сеть и попробуйте снова.';
  return 'Нет соединения с сервером. Проверьте интернет и попробуйте снова.';
}

/** Ошибки валидации сервера по полям: { phone: '...', password: '...' }. */
export function fieldErrors(e: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (e instanceof ApiError) for (const er of e.body?.errors ?? []) if (!out[er.path]) out[er.path] = er.message;
  return out;
}
