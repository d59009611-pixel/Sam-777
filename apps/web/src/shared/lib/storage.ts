import { z } from 'zod';
import { MAX_CART_LINES, MAX_QTY_PER_LINE } from '@sam777/shared';

/** Маленький типобезопасный стор поверх localStorage с синхронизацией между вкладками. */
export function createStore<T>(key: string, schema: z.ZodType<T>, fallback: T) {
  let state: T = load();
  const listeners = new Set<() => void>();
  function load(): T {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const r = schema.safeParse(JSON.parse(raw));
      return r.success ? r.data : fallback; // испорченные/подменённые данные отбрасываем
    } catch { return fallback; }
  }
  const emit = () => listeners.forEach((l) => l());
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => { if (e.key === key) { state = load(); emit(); } });
  }
  return {
    get: () => state,
    set(next: T) {
      state = next;
      try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* приватный режим */ }
      emit();
    },
    subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
  };
}

export const cartLineSchema = z.object({ productId: z.number().int().positive(), quantity: z.number().int().min(1).max(MAX_QTY_PER_LINE) });
export const cartSchema = z.array(cartLineSchema).max(MAX_CART_LINES);
export type CartLine = z.infer<typeof cartLineSchema>;
