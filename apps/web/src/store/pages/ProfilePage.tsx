import { Link, useNavigate } from 'react-router-dom';
import { formatPhone, formatSum, ORDER_STATUS_LABEL } from '@sam777/shared';
import { authApi } from '../../shared/api/client';
import { useSession } from '../../shared/auth/useSession';
import { Header } from '../components/Header';
import { useMyOrders } from '../queries';

export default function ProfilePage() {
  const nav = useNavigate();
  const { user } = useSession();
  const orders = useMyOrders();
  return (
    <div className="page narrow">
      <Header variant="search" />
      <section className="section">
        <p className="overline">ЛИЧНЫЙ КАБИНЕТ / SAM 777</p>
        <h1 className="h1">{user?.name}</h1>
        <p className="lead">{user ? formatPhone(user.phone) : ''}</p>
      </section>
      <section className="section">
        <div className="section-head"><h2>Мои заказы</h2><span className="section-head__count">{orders.data?.total ?? ''}</span></div>
        {orders.isLoading && <div className="skeleton" style={{ height: 90 }} />}
        {orders.data?.items.length === 0 && <p className="lead">Заказов пока нет. <Link to="/catalog" className="link-accent">Перейти в каталог</Link></p>}
        {orders.data?.items.map((o) => (
          <Link key={o.id} to={`/order/${o.id}`} className="order-card">
            <div className="order-card__head"><span>№{o.number}</span><span className={`status status--${o.status}`}>{ORDER_STATUS_LABEL[o.status]}</span></div>
            <div className="kv" style={{ border: 0 }}><span>{new Date(o.createdAt).toLocaleDateString('ru-RU')}</span><span>{formatSum(o.total)}</span></div>
          </Link>
        ))}
      </section>
      <button type="button" className="btn btn--outline btn--block" onClick={async () => { await authApi.logout(); nav('/', { replace: true }); }}>Выйти</button>
    </div>
  );
}
