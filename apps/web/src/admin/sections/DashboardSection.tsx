import { formatNumber, pad2, pluralRu } from '@sam777/shared';
import { useDashboard } from '../queries';

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
export function formatRange(from: string, to: string): string {
  const a = new Date(`${from}T00:00:00Z`), b = new Date(`${to}T00:00:00Z`);
  const dd = (d: Date) => pad2(d.getUTCDate());
  if (a.getUTCMonth() === b.getUTCMonth()) return `${dd(a)}–${dd(b)} ${MONTHS[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
  return `${dd(a)} ${MONTHS[a.getUTCMonth()]} – ${dd(b)} ${MONTHS[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
}
const mln = (n: number) => (n / 1_000_000).toFixed(2);

export function DashboardSection() {
  const { data: d, isError } = useDashboard();
  const max = Math.max(1, ...(d?.daily.map((x) => x.revenue) ?? [1]));
  const unpublished = d ? d.productsCount - d.publishedCount : 0;
  return (
    <section id="overview">
      <div className="adm-head">
        <div>
          <p className="overline overline--accent">SAM 777 / ОПЕРАЦИОННЫЙ ОБЗОР</p>
          <h1>Dashboard</h1>
          <p className="adm-muted">Последние 7 дней · Данные из базы</p>
        </div>
        <div className="adm-head__right">
          <span className="adm-chip">Только администраторы</span>
          <span className="adm-muted">{d ? formatRange(d.range.from, d.range.to) : ''}</span>
        </div>
      </div>
      {isError && <p className="adm-alert adm-alert--error">Не удалось загрузить показатели.</p>}
      <div className="adm-kpis">
        <div className="adm-card"><p className="adm-kpi__label">Выручка, сум</p><p className="adm-kpi__value">{d ? formatNumber(d.revenue) : '—'}</p><p className="adm-muted">7 дней</p></div>
        <div className="adm-card"><p className="adm-kpi__label">Заказы</p><p className="adm-kpi__value">{d?.ordersCount ?? '—'}</p><p className="adm-muted">За выбранный период</p></div>
        <div className="adm-card"><p className="adm-kpi__label">Товары в каталоге</p><p className="adm-kpi__value">{d?.productsCount ?? '—'}</p>
          <p className="adm-muted">{!d ? '' : unpublished === 0 ? 'Все опубликованы' : `Опубликовано ${d.publishedCount} из ${d.productsCount}`}</p></div>
        <div className="adm-card"><p className="adm-kpi__label">Мало на складе</p>
          <p className="adm-kpi__value">{d ? `${d.lowStockCount} ${pluralRu(d.lowStockCount, ['товар', 'товара', 'товаров'])}` : '—'}</p>
          <p className="adm-muted">Остаток ниже 5 шт.</p></div>
      </div>
      <div className="adm-row adm-row--2-1">
        <div className="adm-card">
          <p className="adm-card__title">Выручка по дням, млн сум</p>
          <div className="adm-chart" role="img" aria-label="Выручка по дням">
            {d?.daily.map((x, i) => (
              <div key={x.date} className={`adm-bar${i === d.daily.length - 1 ? ' adm-bar--last' : ''}`} title={`${x.date}: ${formatNumber(x.revenue)} сум`}>
                <span>{mln(x.revenue)}</span>
                <i style={{ height: `${Math.round((x.revenue / max) * 100)}px` }} />
                <span>{x.weekday}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="adm-card adm-attn">
          <p className="adm-card__title" style={{ color: 'var(--c-muted)' }}>Требуют внимания</p>
          <p>{d ? `${pad2(d.newOrdersCount)} ${pluralRu(d.newOrdersCount, ['новый заказ', 'новых заказа', 'новых заказов'])}` : '—'}</p>
          {d?.lowStock.map((p) => <span key={p.id}>{p.name}: осталось {p.stock} шт.</span>)}
          {d && d.lowStock.length === 0 && <span className="adm-muted">Остатки в норме.</span>}
          <span className="adm-muted">Проверьте заказы и пополните склад.</span>
        </div>
      </div>
    </section>
  );
}
