import { useEffect, useState } from 'react';

/** Плашка «нет интернета»: на мобильной сети соединение часто пропадает — пользователь должен понимать, почему ничего не грузится. */
export function OfflineBanner() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true); const off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  if (online) return null;
  return <div className="offline-banner" role="status" aria-live="polite">Нет подключения к интернету. Проверьте сеть — страница обновится, когда связь появится.</div>;
}
