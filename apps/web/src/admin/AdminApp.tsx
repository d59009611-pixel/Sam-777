import { useState, type FormEvent } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { authApi, errorText } from '../shared/api/client';
import { useSession } from '../shared/auth/useSession';
import { formatPhoneInput } from '../shared/lib/phone';
import { PhoneInput } from '../shared/ui/PhoneInput';
import { PasswordInput } from '../shared/ui/PasswordInput';
import { IconArrowLeft } from '../shared/ui/icons';
import { DashboardSection } from './sections/DashboardSection';
import { ProductsSection } from './sections/ProductsSection';
import { CategoriesSection } from './sections/CategoriesSection';
import { OrdersSection } from './sections/OrdersSection';
import { StockSection } from './sections/StockSection';
import { AdminFooter } from './components/AdminFooter';

const SHOP_URL = '/';

function AdminLogin() {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ph = formatPhoneInput(phone);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await authApi.login(ph.e164, password); } catch (err) { setError(errorText(err)); setPassword(''); } finally { setBusy(false); }
  };
  return (
    <main className="adm-center">
      <form className="adm-login" onSubmit={submit} noValidate>
        <p className="overline">SAM 777 / ADMIN PANEL</p>
        <h1>Панель управления</h1>
        <p className="adm-muted">Служебный раздел. Только для пользователей с ролью администратора.</p>
        <label className="field"><span className="field__label">Номер телефона</span><PhoneInput value={phone} onChange={setPhone} name="phone" /></label>
        <label className="field"><span className="field__label">Пароль</span>
          <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Введите пароль" autoComplete="current-password" name="password" />
        </label>
        {error && <p className="alert alert--error" role="alert">{error}</p>}
        <button type="submit" className={`btn btn--block ${ph.complete && password && !busy ? 'btn--accent' : 'btn--disabled'}`} disabled={!ph.complete || !password || busy}>Войти</button>
        <a href={SHOP_URL} className="adm-muted">← В магазин</a>
      </form>
    </main>
  );
}

function Forbidden() {
  return (
    <div className="adm-center">
      <div className="adm-login">
        <p className="overline">SAM 777 / ADMIN PANEL</p>
        <h1>Нет доступа</h1>
        <p className="adm-muted">Раздел доступен только пользователям с ролью администратора.</p>
        <button type="button" className="btn btn--outline btn--block" onClick={() => void authApi.logout()}>Войти под другим аккаунтом</button>
        <a href={SHOP_URL} className="adm-muted">← В магазин</a>
      </div>
    </div>
  );
}

const NAV = [
  { to: '/', n: '01', label: 'Обзор', end: true },
  { to: '/products', n: '02', label: 'Товары' },
  { to: '/categories', n: '03', label: 'Категории' },
  { to: '/orders', n: '04', label: 'Заказы' },
  { to: '/stock', n: '05', label: 'Склад' },
];

function Sidebar() {
  const qc = useQueryClient();
  return (
    <aside className="adm-side">
      <div className="adm-side__brand"><span className="adm-side__mark" aria-hidden>▽</span><span><b>SAM 777</b><small>AVTOTUNING</small></span></div>
      <p className="adm-side__sub">ADMIN / УПРАВЛЕНИЕ</p>
      <nav className="adm-nav" aria-label="Разделы">
        {NAV.map((i) => <NavLink key={i.to} to={i.to} end={i.end}><span>{i.n}</span>{i.label}</NavLink>)}
      </nav>
      <div className="adm-side__access"><b>Доступ: администратор</b><span>Не в меню магазина</span></div>
      <a className="adm-side__shop" href={SHOP_URL}><IconArrowLeft width={14} height={14} /> В магазин</a>
      <div className="adm-side__bottom">
        SAM 777<br />Панель управления
        <br /><button type="button" className="adm-side__logout" onClick={async () => { await authApi.logout(); qc.clear(); }}>Выйти</button>
      </div>
    </aside>
  );
}

export function AdminApp() {
  const { user, ready } = useSession();
  if (!ready) return <div className="adm-center"><div className="spinner" aria-label="Загрузка" /></div>;
  if (!user) return <AdminLogin />;
  if (user.role !== 'ADMIN') return <Forbidden />;
  return (
    <div className="adm">
      <Sidebar />
      <main className="adm-main">
        <Routes>
          <Route path="/" element={<><DashboardSection /><ProductsSection compact /><div className="adm-row adm-row--1-2"><CategoriesSection /><OrdersSection compact /></div><StockSection /></>} />
          <Route path="/products" element={<ProductsSection />} />
          <Route path="/categories" element={<CategoriesSection standalone />} />
          <Route path="/orders" element={<OrdersSection />} />
          <Route path="/stock" element={<StockSection />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <AdminFooter />
      </main>
    </div>
  );
}
