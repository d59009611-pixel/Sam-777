import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { formatSum, ORDER_STATUS_LABEL, PAYMENT_METHOD_LABEL, type OrderDto } from '@sam777/shared';
import { api, errorText } from '../../shared/api/client';
import { Header } from '../components/Header';
import { useOrder } from '../queries';
import { IconArrowUpRight } from '../../shared/ui/icons';
import NotFoundPage from './NotFoundPage';

export default function OrderPage() {
  const id = useParams().id ?? '';
  const [sp] = useSearchParams();
  const qc = useQueryClient();
  const { data: o, isLoading, isError } = useOrder(id);
  const cancel = useMutation({
    mutationFn: () => api<OrderDto>(`/orders/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: {} }),
    onSuccess: (d) => { qc.setQueryData(['order', id], d); void qc.invalidateQueries({ queryKey: ['my-orders'] }); },
  });
  if (isError) return <NotFoundPage />;
  return (
    <div className="page narrow">
      <Header variant="search" />
      {isLoading || !o ? <div className="skeleton" style={{ height: 300 }} /> : (
        <section className="section">
          <p className="overline overline--accent">{sp.get('new') ? 'ЗАКАЗ ОФОРМЛЕН' : 'ВАШ ЗАКАЗ'}</p>
          <h1 className="h1">Заказ №{o.number}</h1>
          {sp.get('new') && <p className="lead">Спасибо! Мы свяжемся с вами для подтверждения заказа.</p>}
          <div className="order-card" style={{ marginTop: 24 }}>
            <div className="order-card__head"><span>Статус</span><span className={`status status--${o.status}`}>{ORDER_STATUS_LABEL[o.status]}</span></div>
            {o.items.map((i) => <div className="kv" key={i.productId}><span>{i.name} × {i.quantity}</span><span>{formatSum(i.lineTotal)}</span></div>)}
            <div className="kv"><span>Доставка</span><span>{formatSum(o.deliveryFee)}</span></div>
            <div className="kv"><span>Итого</span><b>{formatSum(o.total)}</b></div>
            <div className="kv"><span>Оплата</span><span>{PAYMENT_METHOD_LABEL[o.paymentMethod]}</span></div>
            <div className="kv"><span>Адрес</span><span>{o.city}, {o.address}</span></div>
          </div>
          {o.payment?.redirectUrl?.startsWith('/pay/') && o.status === 'NEW' && (
            <Link to={o.payment.redirectUrl} className="btn btn--accent btn--block" style={{ marginTop: 16 }}>Перейти к оплате <IconArrowUpRight width={18} height={18} /></Link>
          )}
          {o.status === 'NEW' && (
            <button type="button" className="btn btn--outline btn--block" style={{ marginTop: 12 }} disabled={cancel.isPending}
              onClick={() => { if (window.confirm('Отменить заказ?')) cancel.mutate(); }}>Отменить заказ</button>
          )}
          {cancel.isError && <p className="alert alert--error">{errorText(cancel.error)}</p>}
          <Link to="/profile" className="btn btn--ghost btn--block" style={{ marginTop: 12 }}>Мои заказы</Link>
        </section>
      )}
    </div>
  );
}
