import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatSum, type ProductDto } from '@sam777/shared';
import { cart, toggleFavorite, useFavorites } from '../../shared/lib/cart';
import { IconArrowUpRight, IconHeart, IconPlus } from '../../shared/ui/icons';
import { useToast } from './Toast';

export const BADGE_LABEL = { HIT: 'ХИТ', NEW: 'NEW', NONE: '' } as const;

export function Price({ p }: { p: Pick<ProductDto, 'price' | 'finalPrice' | 'discountPercent'> }) {
  return <>{formatSum(p.finalPrice)}{p.discountPercent > 0 && <s className="pcard__old">{formatSum(p.price)}</s>}</>;
}

export function AddToCart({ p, className = 'btn btn--accent pcard__add' }: { p: ProductDto; className?: string }) {
  const toast = useToast();
  const [done, setDone] = useState(false);
  return (
    <button type="button" className={className} disabled={!p.inStock}
      onClick={() => { cart.add(p.id); setDone(true); toast('Товар добавлен в корзину'); setTimeout(() => setDone(false), 1200); }}>
      {p.inStock ? (done ? 'Добавлено' : 'В корзину') : 'Нет в наличии'} <IconPlus />
    </button>
  );
}

export function FavButton({ id }: { id: number }) {
  const fav = useFavorites().includes(id);
  return (
    <button type="button" className="pcard__fav" aria-pressed={fav} aria-label={fav ? 'Убрать из избранного' : 'В избранное'} onClick={() => toggleFavorite(id)}>
      <IconHeart filled={fav} />
    </button>
  );
}

export function ProductCard({ p }: { p: ProductDto }) {
  return (
    <article className="pcard">
      <Link to={`/product/${p.id}`} className="pcard__img" tabIndex={-1} aria-hidden="true">
        {p.imageUrl && <img src={p.imageUrl} alt="" loading="lazy" />}
        {p.badge !== 'NONE' && <span className="badge">{BADGE_LABEL[p.badge]}</span>}
      </Link>
      <FavButton id={p.id} />
      <div className="pcard__body">
        <Link to={`/product/${p.id}`} className="pcard__name">{p.name}</Link>
        <p className="pcard__specs">{p.specs}</p>
        <p className="pcard__price"><Price p={p} /></p>
        <AddToCart p={p} />
      </div>
    </article>
  );
}

export function ProductRow({ p, withCart = false }: { p: ProductDto; withCart?: boolean }) {
  return (
    <div className="prow">
      <Link to={`/product/${p.id}`} tabIndex={-1} aria-hidden="true">{p.imageUrl ? <img className="prow__img" src={p.imageUrl} alt="" loading="lazy" /> : <div className="prow__img" />}</Link>
      <div>
        <Link to={`/product/${p.id}`} className="prow__name">{p.name}</Link>
        <p className="prow__specs">{p.specs}</p>
        <p className="prow__price"><Price p={p} /></p>
        {withCart && <div style={{ marginTop: 8 }}><AddToCart p={p} /></div>}
      </div>
      {!withCart && <Link to={`/product/${p.id}`} className="prow__go" aria-label="Открыть"><IconArrowUpRight /></Link>}
    </div>
  );
}
