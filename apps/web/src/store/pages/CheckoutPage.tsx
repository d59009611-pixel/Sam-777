import { useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { formatPhone, formatSum, PAYMENT_METHOD_LABEL, PAYMENT_METHODS, type OrderDto, type PaymentMethod } from '@sam777/shared';
import { api, errorText, fieldErrors } from '../../shared/api/client';
import { useSession } from '../../shared/auth/useSession';
import { cart, useCart } from '../../shared/lib/cart';
import { getCheckoutKey, resetCheckoutKey } from '../../shared/lib/idempotency';
import { formatPhoneInput } from '../../shared/lib/phone';
import { PhoneInput } from '../../shared/ui/PhoneInput';
import { IconArrowUpRight } from '../../shared/ui/icons';
import { Header } from '../components/Header';
import { BackChip } from '../components/BackChip';
import { usePaymentConfig, useQuote } from '../queries';

export default function CheckoutPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { user } = useSession();
  const lines = useCart();
  const quote = useQuote(lines);
  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user ? formatPhone(user.phone) : '');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [comment, setComment] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const { data: payCfg } = usePaymentConfig();
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const placed = useRef(false); // после успеха корзина пуста, но уходим на страницу заказа, а не в /cart
  if (lines.length === 0 && !busy && !placed.current) return <Navigate to="/cart" replace />;
  const q = quote.data;
  const ph = formatPhoneInput(phone);
  const unavailable = q?.lines.some((l) => !l.available);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !q || unavailable) return;
    setBusy(true); setError(null); setErrs({});
    try {
      const order = await api<OrderDto>('/orders', {
        method: 'POST',
        headers: { 'Idempotency-Key': getCheckoutKey() },
        body: { items: lines, customerName: name.trim(), phone: ph.e164, city: city.trim(), address: address.trim(), comment: comment.trim(), paymentMethod: method },
      });
      placed.current = true;
      resetCheckoutKey();
      cart.clear();
      void qc.invalidateQueries({ queryKey: ['my-orders'] });
      if (order.payment?.redirectUrl?.startsWith('/pay/')) nav(order.payment.redirectUrl, { replace: true });
      else nav(`/order/${order.id}?new=1`, { replace: true });
    } catch (err) {
      setErrs(fieldErrors(err)); setError(errorText(err));
      void quote.refetch();
      setBusy(false);
    }
  };

  const field = (key: string, label: string, el: React.ReactNode) => (
    <label className="field"><span className="field__label">{label}</span>{el}{errs[key] && <span className="hint hint--error">{errs[key]}</span>}</label>
  );

  return (
    <div className="page">
      <Header variant="brand" />
      <BackChip to="/cart" />
      <p className="overline crumbs">КОРЗИНА / ОФОРМЛЕНИЕ</p>
      <h1 className="h1">Оформление заказа</h1>
      <form className="cart-layout" onSubmit={submit} noValidate>
        <div className="form">
          {field('customerName', 'Имя и фамилия', <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} required />)}
          {field('phone', 'Номер телефона', <PhoneInput value={phone} onChange={setPhone} state={phone && !ph.complete ? null : ph.complete ? 'ok' : null} />)}
          {field('city', 'Город', <input className="input" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Ташкент" autoComplete="address-level2" maxLength={60} required />)}
          {field('address', 'Пункт выдачи или адрес', <input className="input" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Улица, дом, ориентир" autoComplete="street-address" maxLength={200} required />)}
          {field('comment', 'Комментарий', <textarea className="input" rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Марка и модель автомобиля, удобное время" maxLength={500} />)}
          <fieldset className="field" style={{ border: 0, padding: 0 }}>
            <legend className="field__label">Способ оплаты</legend>
            <div className="pay-methods">
              {PAYMENT_METHODS.filter((m) => m !== 'ONLINE' || payCfg?.online !== false).map((m) => (
                <label key={m} className="radio"><input type="radio" name="pm" value={m} checked={method === m} onChange={() => setMethod(m)} />{PAYMENT_METHOD_LABEL[m]}{m === 'ONLINE' && payCfg?.testMode ? ' (тестовый режим)' : ''}</label>
              ))}
            </div>
          </fieldset>
        </div>
        <section className="summary" aria-label="Ваш заказ">
          <h2>Ваш заказ</h2>
          {q?.lines.map((l) => (
            <div className="summary__row" key={l.productId}><span>{l.name} × {l.quantity}</span><span>{l.available ? formatSum(l.lineTotal) : 'нет в наличии'}</span></div>
          ))}
          <div className="summary__row"><span>Товары · {q?.itemsCount ?? 0} шт.</span><span>{q ? formatSum(q.itemsTotal) : '—'}</span></div>
          <div className="summary__row"><span>Доставка</span><span>{q ? formatSum(q.deliveryFee) : '—'}</span></div>
          <p className="summary__note">Узбекистан · до пункта выдачи</p>
          <div className="summary__total"><span>Итого</span><b>{q ? formatSum(q.total) : '—'}</b></div>
          {unavailable && <p className="alert alert--error">Некоторых товаров нет в нужном количестве. <Link to="/cart" className="link-accent">Вернуться в корзину</Link></p>}
          {error && <p className="alert alert--error" role="alert">{error}</p>}
          <button type="submit" className={`btn btn--block ${busy || !q || unavailable ? 'btn--disabled' : 'btn--accent'}`} disabled={busy || !q || unavailable}>
            {busy ? 'Отправляем…' : 'Подтвердить заказ'} <IconArrowUpRight width={18} height={18} />
          </button>
          <p className="summary__foot">Итоговую сумму рассчитывает магазин. Мы свяжемся с вами для подтверждения. Подтверждая заказ, вы принимаете условия <Link to="/offer" className="link-accent">публичной оферты</Link>.</p>
        </section>
      </form>
    </div>
  );
}
