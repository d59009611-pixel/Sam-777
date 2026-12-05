import { NavLink } from 'react-router-dom';
import { useCartCount } from '../../shared/lib/cart';
import { IconCart, IconGrid, IconHeart, IconHome, IconUser } from '../../shared/ui/icons';

export function TabBar() {
  const count = useCartCount();
  return (
    <nav className="tabbar" aria-label="Навигация">
      <NavLink to="/" end aria-label="Главная"><IconHome /></NavLink>
      <NavLink to="/catalog" aria-label="Каталог"><IconGrid /></NavLink>
      <NavLink to="/cart" aria-label="Корзина">
        <IconCart />
        {count > 0 && <span className="tabbar__badge">{count > 99 ? '99+' : count}</span>}
      </NavLink>
      <NavLink to="/favorites" aria-label="Избранное"><IconHeart /></NavLink>
      <NavLink to="/profile" aria-label="Профиль"><IconUser /></NavLink>
    </nav>
  );
}
