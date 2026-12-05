import { useEffect, useSyncExternalStore } from 'react';
import { refreshSession, session } from '../api/client';

let bootstrapped: Promise<boolean> | null = null;
let ready = false;
const readyListeners = new Set<() => void>();

/** Восстановить сессию при загрузке страницы (один раз). */
export function bootstrapSession() {
  if (!bootstrapped) {
    bootstrapped = refreshSession().finally(() => { ready = true; readyListeners.forEach((l) => l()); });
  }
  return bootstrapped;
}

export function useSession() {
  const user = useSyncExternalStore(session.subscribe, () => session.user, () => null);
  const isReady = useSyncExternalStore((l) => { readyListeners.add(l); return () => { readyListeners.delete(l); }; }, () => ready, () => false);
  useEffect(() => { void bootstrapSession(); }, []);
  return { user, ready: isReady };
}
