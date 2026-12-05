import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { formatNumber, pad2, pluralRu, PRICE_MAX, PRICE_MIN, SORTS, type Sort } from '@sam777/shared';
import { Header } from '../components/Header';
import { MiniFooter } from '../components/Footer';
import { BackChip } from '../components/BackChip';
import { ProductCard } from '../components/ProductCard';
import { useCategories, useInfiniteProducts } from '../queries';
import { useDebounced } from '../../shared/lib/useDebounced';
import { IconArrowDown, IconArrowUp, IconSearch } from '../../shared/ui/icons';

const STEP = 10_000;
const clampPrice = (n: number) => Math.min(PRICE_MAX, Math.max(PRICE_MIN, Math.round(n / STEP) * STEP));
const num = (v: string | null, d: number) => { const n = Number(v); return v && Number.isFinite(n) ? clampPrice(n) : d; };
const goods = (n: number) => pluralRu(n, ['товар', 'товара', 'товаров']);

export function CatalogPage() {
  const [sp, setSp] = useSearchParams();
  const category = /^[a-z0-9-]{1,60}$/.test(sp.get('category') ?? '') ? sp.get('category')! : '';
  const sort: Sort = (SORTS as readonly string[]).includes(sp.get('sort') ?? '') ? (sp.get('sort') as Sort) : 'popular';
  const [q, setQ] = useState(sp.get('q') ?? '');
  const [min, setMin] = useState(num(sp.get('minPrice'), PRICE_MIN));
  const [max, setMax] = useState(num(sp.get('maxPrice'), PRICE_MAX));
  const dq = useDebounced(q.trim().slice(0, 100), 350);
  const dMin = useDebounced(min, 300);
  const dMax = useDebounced(max, 300);

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) { if (v) next.set(k, v); else next.delete(k); }
    setSp(next, { replace: true });
  };
  useEffect(() => {
    update({ q: dq || null, minPrice: dMin > PRICE_MIN ? String(dMin) : null, maxPrice: dMax < PRICE_MAX ? String(dMax) : null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dq, dMin, dMax]);

  const filter = useMemo(() => ({
    q: dq || undefined, category: category || undefined, sort,
    minPrice: dMin > PRICE_MIN ? dMin : undefined, maxPrice: dMax < PRICE_MAX ? dMax : undefined, limit: 20,
  }), [dq, category, sort, dMin, dMax]);
  const cats = useCategories();
  const list = useInfiniteProducts(filter);
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const total = list.data?.pages[0]?.total ?? 0;

  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting && list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage(); }, { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [list]);

  const reset = () => { setQ(''); setMin(PRICE_MIN); setMax(PRICE_MAX); setSp(new URLSearchParams(), { replace: true }); };
  const pct = (v: number) => ((v - PRICE_MIN) / (PRICE_MAX - PRICE_MIN)) * 100;
  const sortBtn = (s: Sort, label: React.ReactNode) => (
    <button type="button" aria-pressed={sort === s} onClick={() => update({ sort: s === 'popular' ? null : s })}>{label}</button>
  );

  return (
    <div className="page">
      <Header variant="center" />
      <BackChip />
      <div className="title-row">
        <h1 className="h1">Каталог</h1>
        <span className="section-head__count">{pad2(total)} {goods(total)}</span>
      </div>
      <div className="search">
        <IconSearch width={18} height={18} />
        <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти аксессуар" aria-label="Поиск" maxLength={100} />
      </div>

      <div className="filter-head"><span>Категории</span><button type="button" onClick={reset}>Сбросить</button></div>
      <div className="chips">
        <button type="button" className="chip" aria-pressed={!category} onClick={() => update({ category: null })}>Все</button>
        {cats.data?.map((c) => (
          <button key={c.id} type="button" className="chip" aria-pressed={category === c.slug} onClick={() => update({ category: c.slug })}>{c.name}</button>
        ))}
      </div>

      <div className="filter-head"><span>Цена, сум</span></div>
      <div className="price-inputs">
        <label className="price-field"><span>от</span>
          <input className="input" inputMode="numeric" aria-label="Цена от" value={formatNumber(min)}
            onChange={(e) => setMin(Math.min(Number(e.target.value.replace(/\D/g, '').slice(0, 7)) || 0, max))} onBlur={() => setMin((v) => Math.min(clampPrice(v), max))} />
        </label>
        <label className="price-field"><span>до</span>
          <input className="input" inputMode="numeric" aria-label="Цена до" value={formatNumber(max)}
            onChange={(e) => setMax(Number(e.target.value.replace(/\D/g, '').slice(0, 7)) || 0)} onBlur={() => setMax((v) => Math.max(clampPrice(v), min))} />
        </label>
      </div>
      <div className="range">
        <div className="range__rail" />
        <div className="range__fill" style={{ left: `${pct(min)}%`, right: `${100 - pct(max)}%` }} />
        <input type="range" min={PRICE_MIN} max={PRICE_MAX} step={STEP} value={min} aria-label="Минимальная цена" onChange={(e) => setMin(Math.min(Number(e.target.value), max - STEP))} />
        <input type="range" min={PRICE_MIN} max={PRICE_MAX} step={STEP} value={max} aria-label="Максимальная цена" onChange={(e) => setMax(Math.max(Number(e.target.value), min + STEP))} />
      </div>

      <div className="filter-head"><span>Сначала:</span></div>
      <div className="sortbar" role="group" aria-label="Сортировка">
        {sortBtn('popular', 'Популярные')}
        {sortBtn('price_asc', <>Цена <IconArrowUp /></>)}
        {sortBtn('price_desc', <>Цена <IconArrowDown /></>)}
      </div>

      <div className="section">
        {list.isLoading ? <div className="pgrid">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 260 }} />)}</div>
          : list.isError ? <p className="empty-note">Не удалось загрузить каталог. Обновите страницу.</p>
          : items.length === 0 ? <p className="empty-note">Ничего не найдено. Измените условия поиска.</p>
          : <div className="pgrid">{items.map((p) => <ProductCard key={p.id} p={p} />)}</div>}
        <div ref={sentinel} />
        {list.isFetchingNextPage && <div className="spinner" aria-label="Загрузка" />}
        {!list.hasNextPage && items.length > 0 && <p className="end-note">Вы посмотрели все {total} {goods(total)}</p>}
      </div>
      <MiniFooter lang={false} />
    </div>
  );
}
