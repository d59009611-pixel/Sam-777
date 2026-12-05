import { Link } from 'react-router-dom';
import { pad2 } from '@sam777/shared';
import { Header } from '../components/Header';
import { ProductCard } from '../components/ProductCard';
import { useFavorites } from '../../shared/lib/cart';
import { useProducts } from '../queries';
import { IconArrowUpRight } from '../../shared/ui/icons';

export default function FavoritesPage() {
  const ids = useFavorites();
  const list = useProducts({ ids: ids.slice(0, 50), limit: 50 }, ids.length > 0);
  return (
    <div className="page">
      <Header variant="search" />
      <p className="overline crumbs">ГЛАВНАЯ / ИЗБРАННОЕ</p>
      <div className="cart-title"><h1 className="h1">Избранное</h1><span className="count-badge">{pad2(ids.length)}</span></div>
      {ids.length === 0 ? (
        <section className="empty narrow">
          <h1>Пока ничего нет</h1>
          <p className="lead">Нажмите на сердечко у товара, чтобы сохранить его здесь.</p>
          <Link to="/catalog" className="btn btn--accent">Перейти в каталог <IconArrowUpRight width={18} height={18} /></Link>
        </section>
      ) : (
        <div className="section pgrid">{list.data?.items.map((p) => <ProductCard key={p.id} p={p} />)}</div>
      )}
    </div>
  );
}
