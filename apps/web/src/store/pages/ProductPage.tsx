import { useParams } from 'react-router-dom';
import { Header } from '../components/Header';
import { BackChip } from '../components/BackChip';
import { AddToCart, BADGE_LABEL, FavButton, Price } from '../components/ProductCard';
import { MiniFooter } from '../components/Footer';
import { useProduct } from '../queries';
import NotFoundPage from './NotFoundPage';

export default function ProductPage() {
  const id = Number(useParams().id);
  const { data: p, isLoading, isError } = useProduct(id);
  if (!Number.isInteger(id) || id <= 0 || isError) return <NotFoundPage />;
  return (
    <div className="page">
      <Header variant="search" />
      <BackChip />
      {isLoading || !p ? <div className="skeleton" style={{ height: 360, marginTop: 16 }} /> : (
        <div className="split">
          <div className="product-page__img pcard__img" style={{ position: 'relative' }}>
            {p.imageUrl && <img src={p.imageUrl} alt={p.name} />}
            {p.badge !== 'NONE' && <span className="badge">{BADGE_LABEL[p.badge]}</span>}
            <FavButton id={p.id} />
          </div>
          <section className="section">
            <p className="overline">{p.categoryName} / {p.sku}</p>
            <h1 className="h1">{p.name}</h1>
            <p className="lead">{p.specs}</p>
            <p className="pcard__price" style={{ fontSize: 'var(--fs-h3)', margin: '16px 0' }}><Price p={p} /></p>
            <AddToCart p={p} className="btn btn--accent btn--block" />
            {p.description && <p className="lead" style={{ marginTop: 24, whiteSpace: 'pre-line' }}>{p.description}</p>}
            <div style={{ marginTop: 24 }}>
              <div className="kv"><span>Артикул</span><span>{p.sku}</span></div>
              <div className="kv"><span>Категория</span><span>{p.categoryName}</span></div>
              <div className="kv"><span>Наличие</span><span>{p.inStock ? 'В наличии' : 'Нет в наличии'}</span></div>
              <div className="kv"><span>Доставка</span><span>Узбекистан · до пункта выдачи</span></div>
            </div>
          </section>
        </div>
      )}
      <MiniFooter />
    </div>
  );
}
