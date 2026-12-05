import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/** Прокрутка наверх при смене страницы и к якорю (#new, #delivery…). */
export function ScrollManager() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) { window.scrollTo(0, 0); return; }
    const id = decodeURIComponent(hash.slice(1));
    let tries = 0;
    const tick = () => {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else if (tries++ < 20) setTimeout(tick, 100);
    };
    tick();
  }, [pathname, hash]);
  return null;
}
