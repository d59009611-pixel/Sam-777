import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  formatNumber, MAX_UPLOAD_BYTES, pluralRu, PRODUCT_BADGES, PRODUCT_STATUS_LABEL, PRODUCT_STATUSES,
  type AdminProductDto, type CategoryDto, type ProductBadge, type ProductStatus,
} from '@sam777/shared';
import { api, errorText, fieldErrors } from '../../shared/api/client';
import { useDebounced } from '../../shared/lib/useDebounced';
import { ALL_ADMIN, useAdminCategories, useAdminProducts } from '../queries';
import { Notice } from '../components/Notice';

const BADGE_NAME: Record<ProductBadge, string> = { NONE: 'Без метки', HIT: 'ХИТ', NEW: 'NEW' };
const goods = (n: number) => `${n} ${pluralRu(n, ['товар', 'товара', 'товаров'])}`;

export function ProductsSection({ compact = false }: { compact?: boolean }) {
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState<number | ''>('');
  const [status, setStatus] = useState<ProductStatus | ''>('');
  const dq = useDebounced(q.trim().slice(0, 100), 300);
  const list = useAdminProducts({ q: dq || undefined, categoryId: categoryId || undefined, status: status || undefined, limit: 100 });
  const cats = useAdminCategories();
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});
  const items = list.data?.items ?? [];

  // по умолчанию в редакторе — товар с низким остатком (как в макете), иначе первый
  useEffect(() => {
    if (editing === null && items.length) setEditing((items.find((p) => p.stock < p.minStock) ?? items[0]).id);
  }, [items, editing]);
  const current = useMemo(() => (typeof editing === 'number' ? items.find((p) => p.id === editing) ?? null : null), [items, editing]);

  const remove = useMutation({
    mutationFn: (id: number) => api<void>(`/admin/products/${id}`, { method: 'DELETE' }),
    onSuccess: (_d, id) => { setMsg({ ok: 'Товар удалён' }); if (editing === id) setEditing(null); void qc.invalidateQueries({ queryKey: ALL_ADMIN }); },
    onError: (e) => setMsg({ error: errorText(e) }),
  });
  const askRemove = (p: AdminProductDto) => { if (window.confirm(`Удалить «${p.name}» (${p.sku})? Товар пропадёт из каталога.`)) remove.mutate(p.id); };

  return (
    <section id="products">
      <div className="adm-sec-head">
        <h1>Управление товарами</h1>
        <button type="button" className="adm-btn" onClick={() => { setEditing('new'); setMsg({}); document.getElementById('editor')?.scrollIntoView({ behavior: 'smooth' }); }}>+ Добавить товар</button>
      </div>
      <div className="adm-filters">
        <input className="adm-input" type="search" placeholder="Поиск по названию или артикулу" value={q} onChange={(e) => setQ(e.target.value)} maxLength={100} aria-label="Поиск товаров" />
        <select className="adm-select" value={categoryId} onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : '')} aria-label="Категория">
          <option value="">Все категории</option>
          {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className="adm-select" value={status} onChange={(e) => setStatus(e.target.value as ProductStatus | '')} aria-label="Статус">
          <option value="">Статус: все</option>
          {PRODUCT_STATUSES.map((s) => <option key={s} value={s}>{PRODUCT_STATUS_LABEL[s]}</option>)}
        </select>
        <span className="adm-muted">{goods(list.data?.total ?? 0)}</span>
      </div>
      <Notice error={msg.error} ok={msg.ok} />
      <div className="adm-card" style={{ padding: 'var(--sp-2) var(--sp-3)' }}>
        <table className="adm-table">
          <thead><tr><th>Товар</th><th>Категория</th><th>Цена, сум</th><th>Скидка</th><th>Остаток</th><th>Действия</th></tr></thead>
          <tbody>
            {items.slice(0, compact ? 8 : undefined).map((p) => (
              <tr key={p.id} className={editing === p.id ? 'is-selected' : ''}>
                <td><div className="adm-prod">{p.imageUrl ? <img className="adm-thumb" src={p.imageUrl} alt="" /> : <span className="adm-thumb" />}<span>{p.name}{p.status === 'DRAFT' && <span className="adm-muted"> · черновик</span>}</span></div></td>
                <td className="adm-muted">{p.categoryName}</td>
                <td>{formatNumber(p.price)}</td>
                <td>{p.discountPercent}%</td>
                <td className={p.stock < p.minStock ? 'adm-accent' : ''}>{p.stock} шт.</td>
                <td>
                  <button type="button" className="adm-link" onClick={() => { setEditing(p.id); setMsg({}); document.getElementById('editor')?.scrollIntoView({ behavior: 'smooth' }); }}>Изменить</button>
                  <button type="button" className="adm-link adm-link--danger" onClick={() => askRemove(p)}>Удалить</button>
                </td>
              </tr>
            ))}
            {list.isSuccess && items.length === 0 && <tr><td colSpan={6} className="adm-muted">Ничего не найдено</td></tr>}
          </tbody>
        </table>
      </div>
      {compact && (list.data?.total ?? 0) > 8 && <p className="adm-muted adm-foot-note">Показано 8 из {list.data?.total} · полный список в разделе «Товары»</p>}
      {cats.data && editing !== null && (editing === 'new' || current) && (
        <ProductEditor key={editing === 'new' ? 'new' : current!.id + current!.updatedAt} product={editing === 'new' ? null : current} categories={cats.data}
          onSaved={(p, text) => { setEditing(p.id); setMsg({ ok: text }); }} onCancel={() => setEditing(null)} onDelete={askRemove} />
      )}
    </section>
  );
}

interface FormState { name: string; sku: string; categoryId: string; status: ProductStatus; badge: ProductBadge; price: string; discount: string; stock: string; specs: string; description: string; ikpu: string; packageCode: string }
const toForm = (p: AdminProductDto | null, cats: CategoryDto[]): FormState => ({
  name: p?.name ?? '', sku: p?.sku ?? '', categoryId: String(p?.categoryId ?? cats[0]?.id ?? ''), status: p?.status ?? 'PUBLISHED', badge: p?.badge ?? 'NONE',
  price: p ? String(p.price) : '', discount: String(p?.discountPercent ?? 0), stock: String(p?.stock ?? 0), specs: p?.specs ?? '', description: p?.description ?? '',
  ikpu: p?.ikpu ?? '', packageCode: p?.packageCode ?? '',
});
const int = (s: string) => (s.trim() === '' ? NaN : Number(s.replace(/\s/g, '')));

function ProductEditor({ product, categories, onSaved, onCancel, onDelete }: {
  product: AdminProductDto | null; categories: CategoryDto[];
  onSaved: (p: AdminProductDto, msg: string) => void; onCancel: () => void; onDelete: (p: AdminProductDto) => void;
}) {
  const qc = useQueryClient();
  const [f, setF] = useState<FormState>(() => toForm(product, categories));
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof FormState) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const pickFile = (fl: File | undefined) => {
    setError(null);
    if (!fl) return;
    if (!['image/jpeg', 'image/png'].includes(fl.type)) { setError('Допустимы только JPG и PNG'); return; }
    if (fl.size > MAX_UPLOAD_BYTES) { setError('Файл больше 10 МБ'); return; }
    setFile(fl); setPreview(URL.createObjectURL(fl));
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setErrs({}); setError(null);
    const body = {
      name: f.name.trim(), categoryId: Number(f.categoryId), status: f.status, badge: f.badge,
      price: int(f.price), discountPercent: int(f.discount), specs: f.specs.trim(), description: f.description.trim(),
      ikpu: f.ikpu.replace(/\s/g, '') || null, packageCode: f.packageCode.replace(/\s/g, '') || null,
      ...(f.sku.trim() ? { sku: f.sku.trim().toUpperCase() } : {}),
    };
    try {
      let saved: AdminProductDto;
      if (!product) {
        saved = await api<AdminProductDto>('/admin/products', { method: 'POST', body: { ...body, stock: int(f.stock) } });
      } else {
        saved = await api<AdminProductDto>(`/admin/products/${product.id}`, { method: 'PATCH', body });
        const stock = int(f.stock);
        if (stock !== product.stock) await api('/admin/stock/adjust', { method: 'POST', body: { productId: product.id, stock, reason: 'Редактор товара' } });
      }
      if (file) {
        const fd = new FormData(); fd.append('file', file);
        saved = await api<AdminProductDto>(`/admin/products/${saved.id}/image`, { method: 'POST', body: fd });
      }
      await qc.invalidateQueries({ queryKey: ALL_ADMIN });
      onSaved(saved, product ? 'Изменения сохранены' : `Товар ${saved.sku} создан`);
    } catch (err) { setErrs(fieldErrors(err)); setError(errorText(err)); }
    finally { setBusy(false); }
  };

  const F = (k: string, label: string, cls: string, el: React.ReactNode) => (
    <label className={`adm-field ${cls}`}>{label}{el}{errs[k] && <span className="adm-field__err">{errs[k]}</span>}</label>
  );
  const img = preview ?? product?.imageUrl ?? null;

  return (
    <div className="adm-card adm-editor" id="editor">
      <div className="adm-sec-head">
        <div><h2>Редактор товара</h2><p className="adm-muted">{product ? `Редактирование / ${product.sku}` : 'Новый товар'}</p></div>
        {product && <button type="button" className="adm-btn adm-btn--plain" onClick={onCancel}>Новый товар</button>}
      </div>
      <form className="adm-editor__grid" onSubmit={save} noValidate>
        <div className="adm-photo">
          {img ? <img className="adm-photo__img" src={img} alt="" /> : <div className="adm-photo__img">Нет фото</div>}
          <label>Загрузить фото<input type="file" accept="image/jpeg,image/png" hidden onChange={(e) => pickFile(e.target.files?.[0])} /></label>
          <span className="adm-muted">JPG, PNG · до 10 МБ</span>
          <span className="adm-accent">Основное фото</span>
        </div>
        <div className="adm-form">
          {F('name', 'Название', 'f3', <input className="adm-input" value={f.name} onChange={set('name')} maxLength={120} required />)}
          {F('sku', 'Артикул', 'f3', <input className="adm-input" value={f.sku} onChange={set('sku')} placeholder="Автоматически: SAM-007" maxLength={10} />)}
          {F('categoryId', 'Категория', 'f3', <select className="adm-select" value={f.categoryId} onChange={set('categoryId')}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>)}
          {F('status', 'Статус', 'f3', <select className="adm-select" value={f.status} onChange={set('status')}>{PRODUCT_STATUSES.map((s) => <option key={s} value={s}>{PRODUCT_STATUS_LABEL[s]}</option>)}</select>)}
          {F('price', 'Цена, сум', 'f2', <input className="adm-input" inputMode="numeric" value={f.price} onChange={set('price')} maxLength={12} />)}
          {F('discountPercent', 'Скидка, %', 'f2', <input className="adm-input" inputMode="numeric" value={f.discount} onChange={set('discount')} maxLength={2} />)}
          {F('stock', 'Остаток, шт.', 'f2', <input className="adm-input" inputMode="numeric" value={f.stock} onChange={set('stock')} maxLength={7} />)}
          {F('specs', 'Характеристики', 'f3', <input className="adm-input" value={f.specs} onChange={set('specs')} placeholder="Экокожа · Комплект" maxLength={120} />)}
          {F('badge', 'Метка', 'f3', <select className="adm-select" value={f.badge} onChange={set('badge')}>{PRODUCT_BADGES.map((b) => <option key={b} value={b}>{BADGE_NAME[b]}</option>)}</select>)}
          {F('ikpu', 'ИКПУ (17 цифр)', 'f3', <input className="adm-input" inputMode="numeric" value={f.ikpu} onChange={set('ikpu')} placeholder="tasnif.soliq.uz" maxLength={20} />)}
          {F('packageCode', 'Код упаковки', 'f3', <input className="adm-input" inputMode="numeric" value={f.packageCode} onChange={set('packageCode')} placeholder="tasnif.soliq.uz" maxLength={20} />)}
          {F('description', 'Описание', 'f6', <textarea className="adm-input" rows={3} value={f.description} onChange={set('description')} maxLength={2000} />)}
          {error && <div className="f6"><Notice error={error} /></div>}
          <div className="adm-actions">
            <button type="submit" className="adm-btn adm-btn--lg" disabled={busy}>{busy ? 'Сохраняем…' : product ? 'Сохранить изменения' : 'Создать товар'}</button>
            <button type="button" className="adm-btn adm-btn--plain" onClick={() => { setF(toForm(product, categories)); setFile(null); setPreview(null); setErrs({}); setError(null); if (!product) onCancel(); }}>Отмена</button>
            {product && <button type="button" className="adm-btn adm-btn--danger" onClick={() => onDelete(product)}>Удалить товар</button>}
          </div>
        </div>
      </form>
    </div>
  );
}
