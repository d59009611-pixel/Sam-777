import { Link } from 'react-router-dom';
import { Header } from '../components/Header';
import { IconArrowUpRight } from '../../shared/ui/icons';

export default function NotFoundPage() {
  return (
    <div className="page narrow">
      <Header variant="search" />
      <section className="empty">
        <p className="overline">ОШИБКА / 404</p>
        <h1>Страница не найдена</h1>
        <p className="lead">Возможно, товар снят с продажи или ссылка устарела.</p>
        <Link to="/catalog" className="btn btn--accent">Перейти в каталог <IconArrowUpRight width={18} height={18} /></Link>
      </section>
    </div>
  );
}
