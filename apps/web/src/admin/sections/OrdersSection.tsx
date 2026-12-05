import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { formatNumber, formatPhone, formatSum, ORDER_STATUS_LABEL, ORDER_STATUSES, ORDER_TRANSITIONS, pad2, PAYMENT_METHOD_LABEL, type OrderDto, type OrderStatus } from '@sam777/shared';
import { api, errorText } from '../../shared/api/client';
import { ALL_ADMIN, useAdminOrders } from '../queries';
import { Notice } from '../components/Notice';

const shortDate = (iso: string) => { const d = new Date(iso); return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}`; };

export function OrdersSection({ compact = false }: { compact?: boolean }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<OrderStatus | ''>('');
  const [limit, setLimit] = useState(compact ? 6 : 20);
  const [open, setOpen] = useState<OrderDto | null>(null);
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});
  const orders = useAdminOrders(status, limit);
  const change = useMutation({
    mutationFn: (v: { id: string; status: OrderStatus }) => api<OrderDto>(`/admin/orders/${v.id}/status`, { method: 'PATCH', body: { status: v.status } }),
    onSuccess: (o) => { setMsg({ ok: `Заказ #${o.number}: ${ORDER_STATUS_LABEL[o.status]}` }); if (open?.id === o.id) setOpen(o); void qc.invalidateQueries({ queryKey: ALL_ADMIN }); },
    onError: (e) => setMsg({ error: errorText(e) }),
  });
  const onChange = (o: OrderDto, s: OrderStatus) => {
    if (s === o.status) return;
    if (s === 'CANCELLED' && !window.confirm(`Отменить заказ #${o.number}? Товары вернутся на склад.`)) return;
    change.mutate({ id: o.id, status: s });
  };
  const items = orders.data?.items ?? [];
  const total = orders.data?.total ?? 0;

  return (
    <section className="adm-card" id="orders" style={compact ? undefined : { marginTop: 'var(--sp-8)' }}>
      <div className="adm-sec-head">
        <h1>Последние заказы</h1>
        <select className="adm-select adm-pill-select" value={status} onChange={(e) => setStatus(e.target.value as OrderStatus | '')} aria-label="Фильтр по статусу">
          <option value="">Все статусы</option>
          {ORDER_STATUSES.map((s) => <option key={s} value={s}>{ORDER_STATUS_LABEL[s]}</option>)}
        </select>
      </div>
      <Notice error={msg.error} ok={msg.ok} />
      <table className="adm-table">
        <thead><tr><th>Заказ / дата</th><th>Сумма, сум</th><th>Статус</th><th>Действие</th></tr></thead>
        <tbody>
          {items.map((o) => {
            const allowed = [o.status, ...ORDER_TRANSITIONS[o.status]];
            return (
              <tr key={o.id}>
                <td>#{o.number} / {shortDate(o.createdAt)}</td>
                <td>{formatNumber(o.total)}</td>
                <td>
                  <select className={`adm-select adm-pill-select adm-pill-select--${o.status}`} value={o.status} disabled={allowed.length === 1 || change.isPending}
                    onChange={(e) => onChange(o, e.target.value as OrderStatus)} aria-label={`Статус заказа ${o.number}`}>
                    {allowed.map((s) => <option key={s} value={s}>{ORDER_STATUS_LABEL[s]}</option>)}
                  </select>
                </td>
                <td><button type="button" className="adm-link" onClick={() => setOpen(o)}>Открыть</button></td>
              </tr>
            );
          })}
          {orders.isSuccess && items.length === 0 && <tr><td colSpan={4} className="adm-muted">Заказов нет</td></tr>}
        </tbody>
      </table>
      <p className="adm-muted adm-foot-note">Показано {items.length} из {total} · Выберите статус для изменения</p>
      {!compact && items.length < total && <button type="button" className="adm-btn adm-btn--ghost" style={{ marginTop: 12 }} onClick={() => setLimit((l) => Math.min(100, l + 20))}>Показать ещё</button>}
      {open && <OrderModal o={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

function OrderModal({ o, onClose }: { o: OrderDto; onClose: () => void }) {
  return (
    <div className="adm-modal" role="dialog" aria-modal="true" aria-label={`Заказ ${o.number}`} onClick={onClose} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="adm-modal__box" onClick={(e) => e.stopPropagation()}>
        <div className="adm-modal__head"><h2>Заказ #{o.number}</h2><button type="button" className="adm-link" onClick={onClose} autoFocus>Закрыть</button></div>
        <div className="adm-kv"><span>Дата</span><span>{new Date(o.createdAt).toLocaleString('ru-RU')}</span></div>
        <div className="adm-kv"><span>Статус</span><span>{ORDER_STATUS_LABEL[o.status]}</span></div>
        <div className="adm-kv"><span>Покупатель</span><span>{o.customerName}</span></div>
        <div className="adm-kv"><span>Телефон</span><span>{formatPhone(o.phone)}</span></div>
        <div className="adm-kv"><span>Адрес</span><span>{o.city}, {o.address}</span></div>
        {o.comment && <div className="adm-kv"><span>Комментарий</span><span>{o.comment}</span></div>}
        <div className="adm-kv"><span>Оплата</span><span>{PAYMENT_METHOD_LABEL[o.paymentMethod]} · {o.paymentStatus}</span></div>
        <p className="adm-card__title" style={{ marginTop: 16 }}>Состав</p>
        {o.items.map((i) => <div className="adm-kv" key={i.productId}><span>{i.sku} · {i.name} × {i.quantity}</span><span>{formatSum(i.lineTotal)}</span></div>)}
        <div className="adm-kv"><span>Доставка</span><span>{formatSum(o.deliveryFee)}</span></div>
        <div className="adm-kv"><span>Итого</span><b>{formatSum(o.total)}</b></div>
      </div>
    </div>
  );
}
