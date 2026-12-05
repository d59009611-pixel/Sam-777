import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '../../shared/api/client';
import { ALL_ADMIN, useAdminCategories } from '../queries';
import { Notice } from '../components/Notice';

export function CategoriesSection({ standalone = false }: { standalone?: boolean }) {
  const qc = useQueryClient();
  const cats = useAdminCategories();
  const [name, setName] = useState('');
  const [edit, setEdit] = useState<{ id: number; name: string } | null>(null);
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});
  const done = (ok: string) => { setMsg({ ok }); void qc.invalidateQueries({ queryKey: ALL_ADMIN }); };
  const fail = (e: unknown) => setMsg({ error: errorText(e) });

  const create = useMutation({ mutationFn: (n: string) => api('/admin/categories', { method: 'POST', body: { name: n } }), onSuccess: () => { setName(''); done('Категория добавлена'); }, onError: fail });
  const rename = useMutation({ mutationFn: (c: { id: number; name: string }) => api(`/admin/categories/${c.id}`, { method: 'PATCH', body: { name: c.name } }), onSuccess: () => { setEdit(null); done('Категория переименована'); }, onError: fail });
  const remove = useMutation({ mutationFn: (id: number) => api(`/admin/categories/${id}`, { method: 'DELETE' }), onSuccess: () => done('Категория удалена'), onError: fail });

  const submit = (e: FormEvent) => { e.preventDefault(); if (name.trim()) create.mutate(name.trim()); };
  return (
    <section className="adm-card" id="categories" style={standalone ? { marginTop: 'var(--sp-8)' } : undefined}>
      <div className="adm-sec-head"><h1>Категории</h1></div>
      <Notice error={msg.error} ok={msg.ok} />
      <table className="adm-table">
        <thead><tr><th>Название</th><th>Товары</th><th>Действия</th></tr></thead>
        <tbody>
          {cats.data?.map((c) => (
            <tr key={c.id}>
              <td>{edit?.id === c.id ? (
                <form onSubmit={(e) => { e.preventDefault(); rename.mutate(edit); }} style={{ display: 'flex', gap: 8 }}>
                  <input className="adm-input" value={edit.name} onChange={(e) => setEdit({ id: c.id, name: e.target.value })} maxLength={60} autoFocus aria-label="Новое название" />
                  <button type="submit" className="adm-link">OK</button>
                  <button type="button" className="adm-link" onClick={() => setEdit(null)}>✕</button>
                </form>
              ) : c.name}</td>
              <td>{c.productCount}</td>
              <td>
                <button type="button" className="adm-link" onClick={() => { setMsg({}); setEdit({ id: c.id, name: c.name }); }}>Изм.</button>
                <span className="adm-muted"> / </span>
                <button type="button" className="adm-link" style={{ marginLeft: 0 }} onClick={() => { if (window.confirm(`Удалить категорию «${c.name}»?`)) remove.mutate(c.id); }}>Уд.</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="adm-muted" style={{ marginTop: 'var(--sp-5)' }}>Новая категория</p>
      <form className="adm-inline" onSubmit={submit} style={{ marginTop: 'var(--sp-2)' }}>
        <input className="adm-input" placeholder="Название категории" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label="Название категории" />
        <button type="submit" className="adm-btn" disabled={!name.trim() || create.isPending}>+ Добавить</button>
      </form>
    </section>
  );
}
