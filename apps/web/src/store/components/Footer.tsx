import { Link } from 'react-router-dom';

export function Footer() {
  return (
    <footer className="footer" id="contacts">
      <div className="footer__brand">
        <span className="footer__mark" aria-hidden>▽</span>
        <span className="brand"><b>SAM 777</b><small>AVTOTUNING</small></span>
      </div>
      <p className="footer__tag">Аксессуары для вашего авто</p>
      <div className="footer__links">
        <Link to="/catalog">Каталог</Link>
        <Link to="/#about">О магазине</Link>
        <Link to="/#new">Новинки</Link>
        <Link to="/#delivery">Доставка и оплата</Link>
        <Link to="/#offers">Скидки и акции</Link>
        <Link to="/#help">Контакты</Link>
      </div>
      <div className="footer__bottom"><span>SAM 777 / Узбекистан</span><span className="accent">RU / UZS</span></div>
      <Link to="/offer" className="footer__legal">Публичная оферта</Link>
      <Link to="/privacy" className="footer__legal">Политика конфиденциальности</Link>
    </footer>
  );
}

export function MiniFooter({ lang = true }: { lang?: boolean }) {
  return <div className="mini-footer"><span>SAM 777 / Узбекистан</span><span className={lang ? '' : 'accent'}>{lang ? 'RU / UZS' : 'UZS'}</span></div>;
}
