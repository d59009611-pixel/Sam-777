import { FormEvent, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import wheel from '../../assets/wheel.png';
import logo from '../../assets/logo.png';
import { IconGlobe, IconMenu, IconMoon, IconSearch } from '../../shared/ui/icons';

export type HeaderVariant = 'brand' | 'center' | 'search';

/**
 * brand  — колесо + SAM 777 / AVTOTUNING (главная, корзина); открытое меню — кремовая пилюля (макет «Menu open»).
 * center — эмблема, SAM 777 по центру, колесо справа (каталог; PDF стр. 16/17); открытое меню — тёмное (PDF стр. 18).
 * search — светлая шапка с поиском (PDF стр. 5/9) для страниц без отдельного макета; «меню» открывает тёмное меню.
 */
export function Header({ variant = 'brand' }: { variant?: HeaderVariant }) {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const navigate = useNavigate();
  useEffect(() => setOpen(false), [loc.pathname, loc.hash, loc.search]);
  const toggle = () => setOpen((o) => !o);
  const wheelBtn = (
    <button type="button" className="wheel-btn" onClick={toggle} aria-expanded={open} aria-controls="main-menu" aria-label={open ? 'Закрыть меню' : 'Открыть меню'}>
      <img src={wheel} alt="" width={40} height={40} />
    </button>
  );
  const darkLinks = (
    <>
      <Link to="/#delivery">Доставка</Link>
      <Link to="/#new">Новинка</Link>
      <Link to="/catalog">Категория</Link>
    </>
  );

  if (variant === 'search') {
    const onSearch = (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const q = String(new FormData(e.currentTarget).get('q') ?? '').trim().slice(0, 100);
      navigate(q ? `/catalog?q=${encodeURIComponent(q)}` : '/catalog');
    };
    return (
      <header className="hdr hdr--search">
        <div className="search-bar">
          {wheelBtn}
          <form role="search" className="search-bar__form" onSubmit={onSearch}>
            <input className="search-bar__input" type="search" name="q" placeholder="Поиск" aria-label="Поиск по каталогу" maxLength={100} autoComplete="off" enterKeyHint="search" />
            <button type="submit" className="search-bar__icon" aria-label="Найти"><IconSearch /></button>
          </form>
          <span className="search-bar__icon search-bar__icon--off" aria-hidden="true"><IconMoon /></span>
          <span className="search-bar__icon search-bar__icon--off" aria-hidden="true"><IconGlobe /></span>
          <button type="button" className="search-bar__icon" onClick={toggle} aria-expanded={open} aria-controls="main-menu" aria-label={open ? 'Закрыть меню' : 'Открыть меню'}><IconMenu /></button>
        </div>
        {open && <nav id="main-menu" className="menu-dark menu-dark--drop" aria-label="Меню">{darkLinks}</nav>}
      </header>
    );
  }
  if (open && variant === 'center') {
    return (
      <header className="hdr">
        <nav id="main-menu" className="menu-dark" aria-label="Меню">{wheelBtn}{darkLinks}</nav>
      </header>
    );
  }
  if (open) {
    return (
      <header className="hdr">
        <nav id="main-menu" className="menu-pill" aria-label="Меню">
          <Link to="/catalog">Категории</Link>
          <Link to="/#new">Новинки</Link>
          <Link to="/#delivery">Доставка</Link>
        </nav>
        {wheelBtn}
      </header>
    );
  }
  if (variant === 'center') {
    return (
      <header className="hdr hdr--center">
        <Link to="/" aria-label="На главную"><img className="emblem" src={logo} alt="SAM 777" width={40} height={40} /></Link>
        <Link to="/" className="brand brand--center"><b>SAM 777</b><small>AVTOTUNING</small></Link>
        {wheelBtn}
      </header>
    );
  }
  return (
    <header className="hdr">
      {wheelBtn}
      <Link to="/" className="brand"><b>SAM 777</b><small>AVTOTUNING</small></Link>
    </header>
  );
}
