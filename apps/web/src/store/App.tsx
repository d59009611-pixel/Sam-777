import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useSession } from '../shared/auth/useSession';
import { ScrollManager } from './components/ScrollManager';
import { TabBar } from './components/TabBar';
import { OfflineBanner } from './components/OfflineBanner';
import { HomePage } from './pages/HomePage';
import { CatalogPage } from './pages/CatalogPage';
import { CartPage } from './pages/CartPage';
import { LoginPage, RegisterPage } from './pages/AuthPages';

const ProductPage = lazy(() => import('./pages/ProductPage'));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage'));
const OrderPage = lazy(() => import('./pages/OrderPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const FavoritesPage = lazy(() => import('./pages/FavoritesPage'));
const PayPage = lazy(() => import('./pages/PayPage'));
const LegalPage = lazy(() => import('./pages/LegalPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

/** Страницы, требующие входа: без сессии — на /login?next=… */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, ready } = useSession();
  const loc = useLocation();
  if (!ready) return <div className="page"><div className="spinner" aria-label="Загрузка" /></div>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <div className="app">
      <ScrollManager />
      <main id="main">
      <Suspense fallback={<div className="page"><div className="spinner" aria-label="Загрузка" /></div>}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/catalog" element={<CatalogPage />} />
          <Route path="/product/:id" element={<ProductPage />} />
          <Route path="/cart" element={<CartPage />} />
          <Route path="/checkout" element={<RequireAuth><CheckoutPage /></RequireAuth>} />
          <Route path="/order/:id" element={<RequireAuth><OrderPage /></RequireAuth>} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/profile" element={<RequireAuth><ProfilePage /></RequireAuth>} />
          <Route path="/favorites" element={<FavoritesPage />} />
          <Route path="/pay/:externalId" element={<RequireAuth><PayPage /></RequireAuth>} />
          <Route path="/privacy" element={<LegalPage doc="privacy" />} />
          <Route path="/offer" element={<LegalPage doc="offer" />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
      </main>
      <OfflineBanner />
      <TabBar />
    </div>
  );
}
