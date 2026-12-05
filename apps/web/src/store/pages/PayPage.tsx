import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { api, errorText } from '../../shared/api/client';
import { Header } from '../components/Header';

/** Тестовая страница платёжной заглушки (StubPaymentProvider). В продакшене заменяется редиректом на Payme/Click/Uzum. */
export default function PayPage() {
  const ext = useParams().externalId ?? '';
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const order = (sp.get('order') ?? '').replace(/\D/g, '').slice(0, 10);
  const pay = useMutation({ mutationFn: () => api(`/payments/stub/${encodeURIComponent(ext)}/complete`, { method: 'POST', body: {} }) });
  return (
    <div className="page narrow">
      <Header variant="search" />
      <section className="section">
        <p className="overline overline--accent">ОПЛАТА / ТЕСТОВЫЙ РЕЖИМ</p>
        <h1 className="h1">Заказ №{order}</h1>
        <p className="lead">Платёжный провайдер ещё не подключён. Это тестовая оплата: деньги не списываются.</p>
        {pay.isSuccess ? (
          <>
            <p className="alert alert--ok" role="status">Оплата прошла успешно.</p>
            <button type="button" className="btn btn--accent btn--block" onClick={() => nav('/profile')}>Мои заказы</button>
          </>
        ) : (
          <button type="button" className="btn btn--accent btn--block" style={{ marginTop: 24 }} disabled={pay.isPending} onClick={() => pay.mutate()}>Оплатить</button>
        )}
        {pay.isError && <p className="alert alert--error" role="alert">{errorText(pay.error)}</p>}
      </section>
    </div>
  );
}
