import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '../../shared/api/client';
import { ALL_ADMIN, useStock } from '../queries';
import { Notice } from '../components/Notice';

export function StockSection() {
  const qc = useQueryClient();
  const stock = useStock();
  const rows = stock.data ?? [];
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});
  const [showReceipt, setShowReceipt] = useState(false);
  const [rc, setRc] = useState({ productId: '', quantity: '', note: '' });
  const [adj, setAdj] = useState({ productId: '', stock: '' });

  // по умолчанию — товар с низким остатком (как «SAM-004 / Держатель телефона» в макете)
  useEffect(() => {
    if (!adj.productId && rows.length) {
      const p = rows.find((r) => r.low) ?? rows[0];
      setAdj({ productId: String(p.id), stock: String(p.stock) });
    }
  }, [rows, adj.productId]);

  const ok = (text: string) => { setMsg({ ok: text }); void qc.invalidateQueries({ queryKey: ALL_ADMIN }); };
  const receipt = useMutation({
    mutationFn: () => api<{ stock: number }>('/admin/stock/receipt', { method: 'POST', body: { productId: Number(rc.productId), quantity: Number(rc.quantity), note: rc.note.trim() } }),
    onSuccess: (r) => { setRc({ productId: '', quantity: '', note: '' }); setShowReceipt(false); ok(`Приход оформлен. Остаток: ${r.stock} шт.`); },
    onError: (e) => setMsg({ error: errorText(e) }),
  });
  const adjust = useMutation({
    mutationFn: () => api<{ stock: number }>('/admin/stock/adjust', { method: 'POST', body: { productId: Number(adj.productId), stock: Number(adj.stock), reason: 'Быстрая корректировка' } }),
    onSuccess: (r) => ok(`Остаток обновлён: ${r.stock} шт.`),
    onError: (e) => setMsg({ error: errorText(e) }),
  });
  const validInt = (s: string, min: number) => /^\d{1,7}$/.test(s) && Number(s) >= min;

  return (
    <section className="adm-card" id="stock" style={{ marginTop: 'var(--sp-6)' }}>
      <div className="adm-sec-head">
        <h1>Складские остатки</h1>
        <button type="button" className="adm-btn" onClick={() => setShowReceipt((s) => !s)}>+ Приход товара</button>
      </div>
      <Notice error={msg.error} ok={msg.ok} />
      {showReceipt && (
        <form className="adm-receipt" onSubmit={(e: FormEvent) => { e.preventDefault(); receipt.mutate(); }}>
          <select className="adm-select" value={rc.productId} onChange={(e) => setRc({ ...rc, productId: e.target.value })} aria-label="Товар">
            <option value="">Выберите товар</option>
            {rows.map((r) => <option key={r.id} value={r.id}>{r.sku} / {r.name}</option>)}
          </select>
          <input className="adm-input" inputMode="numeric" placeholder="Кол-во, шт." value={rc.quantity} onChange={(e) => setRc({ ...rc, quantity: e.target.value.replace(/\D/g, '').slice(0, 6) })} aria-label="Количество" />
          <input className="adm-input" placeholder="Комментарий (накладная, поставщик)" value={rc.note} onChange={(e) => setRc({ ...rc, note: e.target.value })} maxLength={200} aria-label="Комментарий" />
          <button type="submit" className="adm-btn" disabled={!rc.productId || !validInt(rc.quantity, 1) || receipt.isPending}>Оприходовать</button>
          <button type="button" className="adm-btn adm-btn--plain" onClick={() => setShowReceipt(false)}>Отмена</button>
        </form>
      )}
      <table className="adm-table">
        <thead><tr><th>Товар / артикул</th><th>В наличии</th><th>Минимум</th><th>Состояние</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.name} / {r.sku}</td>
              <td className={r.low ? 'adm-accent' : ''}>{r.stock} шт.</td>
              <td className="adm-muted">{r.minStock} шт.</td>
              <td className={r.low ? 'adm-accent' : 'adm-muted'}>{r.low ? 'Пополнить склад' : 'В наличии'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <form className="adm-quick" onSubmit={(e) => { e.preventDefault(); adjust.mutate(); }}>
        <span>Быстрая корректировка</span>
        <select className="adm-select" value={adj.productId} aria-label="Товар для корректировки"
          onChange={(e) => { const r = rows.find((x) => String(x.id) === e.target.value); setAdj({ productId: e.target.value, stock: String(r?.stock ?? '') }); }}>
          {rows.map((r) => <option key={r.id} value={r.id}>{r.sku} / {r.name}</option>)}
        </select>
        <label className="price-field adm-stock-field"><span>Остаток:</span>
          <input className="adm-input" inputMode="numeric" value={adj.stock} onChange={(e) => setAdj({ ...adj, stock: e.target.value.replace(/\D/g, '').slice(0, 7) })} aria-label="Новый остаток" />
        </label>
        <button type="submit" className="adm-btn adm-btn--lg" disabled={!adj.productId || !validInt(adj.stock, 0) || adjust.isPending}>Обновить остаток</button>
      </form>
    </section>
  );
}
