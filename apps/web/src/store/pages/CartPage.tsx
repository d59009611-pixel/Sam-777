import { Link, useNavigate } from 'react-router-dom';
import { formatSum, pad2 } from '@sam777/shared';
import { Header } from '../components/Header';
import { ProductRow } from '../components/ProductCard';
import { cart, useCart } from '../../shared/lib/cart';
import { useProducts, useQuote } from '../queries';
import { IconArrowLeft, IconArrowUpRight, IconMinus, IconPlus, IconTrash } from '../../shared/ui/icons';
import emptyImg from '../../assets/empty-cart.png';

function EmptyCart() {
  const popular = useProducts({ sort: 'popular', limit: 1 });
  return (
    <div className="page narrow">
      <Header variant="brand" />
      <section className="empty">
        <p className="overline">КОРЗИНА / 00 ТОВАРОВ</p>
        <img className="empty__img" src={emptyImg} alt="" />
        <h1>Пока ничего нет</h1>
        <p className="lead">Но у нас есть всё, чтобы ваш автомобиль стал ещё ближе к идеалу.</p>
        <Link to="/catalog" className="btn btn--accent">Перейти в каталог <IconArrowUpRight width={18} height={18} /></Link>
        <p className="hint">Начните с деталей, которые меняют всё.</p>
      </section>
      <section className="section">
        <div className="section-head"><h2>Присмотритесь</h2></div>
        {popular.data?.items.map((p) => <ProductRow key={p.id} p={p} withCart />)}
      </section>
    </div>
  );
}

export function CartPage() {
  const nav = useNavigate();
  const lines = useCart();
  const quote = useQuote(lines);
  if (lines.length === 0) return <EmptyCart />;
  const q = quote.data;
  const count = lines.reduce((s, l) => s + l.quantity, 0);
  const blocked = !q || q.lines.some((l) => !l.available) || quote.isFetching;

  return (
    <div className="page">
      <Header variant="brand" />
      <p className="overline crumbs">ГЛАВНАЯ / ВАШ ВЫБОР</p>
      <div className="cart-title"><h1 className="h1">Корзина</h1><span className="count-badge">{pad2(count)}</span></div>
      <p className="lead">Хороший выбор. Остался один шаг.</p>
      <div className="cart-layout">
        <div>
          {quote.isLoading && <div className="skeleton" style={{ height: 120, marginTop: 16 }} />}
          {quote.isError && <p className="alert alert--error">Не удалось рассчитать корзину. Обновите страницу.</p>}
          {q?.lines.map((l) => (
            <div className="cline" key={l.productId}>
              {l.imageUrl ? <img className="cline__img" src={l.imageUrl} alt="" /> : <div className="cline__img" />}
              <div>
                <Link to={`/product/${l.productId}`} className="cline__name">{l.name}</Link>
                <p className="cline__specs">{l.specs}</p>
                <p className="cline__price">{formatSum(l.finalUnitPrice)}</p>
                {!l.available && <p className="cline__warn">{l.maxQuantity > 0 ? `Доступно только ${l.maxQuantity} шт.` : 'Нет в наличии — удалите из корзины'}</p>}
                <div className="stepper" role="group" aria-label="Количество">
                  <button type="button" aria-label="Уменьшить" onClick={() => cart.setQty(l.productId, l.quantity - 1)} disabled={l.quantity <= 1}><IconMinus /></button>
                  <span aria-live="polite">{l.quantity}</span>
                  <button type="button" aria-label="Увеличить" onClick={() => cart.setQty(l.productId, l.quantity + 1)} disabled={l.maxQuantity > 0 && l.quantity >= l.maxQuantity}><IconPlus /></button>
                </div>
              </div>
              <button type="button" className="cline__del" aria-label="Удалить" onClick={() => cart.remove(l.productId)}><IconTrash width={20} height={20} /></button>
            </div>
          ))}
        </div>
        <div>
          <section className="summary" aria-label="Ваш заказ">
            <h2>Ваш заказ</h2>
            <div className="summary__row"><span>Товары · {q?.itemsCount ?? count} шт.</span><span>{q ? formatSum(q.itemsTotal) : '—'}</span></div>
            <div className="summary__row"><span>Доставка</span><span>{q ? formatSum(q.deliveryFee) : '—'}</span></div>
            <p className="summary__note">Узбекистан · до пункта выдачи</p>
            <div className="summary__total"><span>Итого</span><b>{q ? formatSum(q.total) : '—'}</b></div>
            <button type="button" className={`btn btn--block ${blocked ? 'btn--disabled' : 'btn--accent'}`} disabled={blocked} onClick={() => nav('/checkout')}>
              Оформить заказ <IconArrowUpRight width={18} height={18} />
            </button>
            <p className="summary__foot">Стоимость для выбранного способа доставки</p>
          </section>
          <Link to="/catalog" className="btn btn--outline btn--block continue"><IconArrowLeft width={18} height={18} />Продолжить покупки</Link>
        </div>
      </div>
      <div className="cart-foot">
        <b>Доставка по всему Узбекистану</b>
        <div className="mini-footer" style={{ marginTop: 0 }}><span>SAM 777 / АКСЕССУАРЫ ДЛЯ ВАШЕГО АВТО</span></div>
      </div>
    </div>
  );
}
