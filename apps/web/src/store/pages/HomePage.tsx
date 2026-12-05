import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { pad2 } from '@sam777/shared';
import { Header } from '../components/Header';
import { Footer } from '../components/Footer';
import { ProductCard, ProductRow } from '../components/ProductCard';
import { useProducts } from '../queries';
import { IconArrowUpRight } from '../../shared/ui/icons';
import hero1 from '../../assets/hero-1.jpg';
import hero2 from '../../assets/hero-2.jpg';
import heroCar from '../../assets/auth-car.jpg';
import catKovriki from '../../assets/cat-kovriki.jpg';
import catRul from '../../assets/cat-rul.jpg';
import catChehly from '../../assets/cat-chehly.jpg';
import catSalon from '../../assets/cat-salon.jpg';

const SLIDES = [{ src: hero1 }, { src: hero2 }, { src: heroCar }, { src: hero1, mirror: true }];
const CATS = [
  { name: 'Коврики', slug: 'kovriki', img: catKovriki },
  { name: 'Руль', slug: 'ruli', img: catRul },
  { name: 'Чехлы', slug: 'chehly', img: catChehly },
  { name: 'Салон', slug: 'salon', img: catSalon },
];
const SHOP_PHONE = (import.meta.env.VITE_SHOP_PHONE as string | undefined)?.replace(/[^\d+]/g, '');

function HeroSlider() {
  const track = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  const go = (i: number) => { const el = track.current; if (el) el.scrollTo({ left: el.clientWidth * i, behavior: 'smooth' }); };
  return (
    <div className="hero__slider">
      <div className="hero__track" ref={track} tabIndex={0} role="region" aria-label="Фотографии товаров, листайте влево-вправо" onScroll={(e) => setIdx(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}>
        {SLIDES.map((s, i) => (
          <div key={i} className={`hero__slide${s.mirror ? ' hero__slide--mirror' : ''}`}><img src={s.src} alt="" fetchPriority={i === 0 ? 'high' : 'low'} /></div>
        ))}
      </div>
      <Link to="/catalog" className="btn btn--accent hero__cta">В каталог <IconArrowUpRight width={18} height={18} /></Link>
      <button type="button" className="hero__counter" onClick={() => go((idx + 1) % SLIDES.length)} >
        <span aria-hidden="true">{pad2(idx + 1)} — {pad2(SLIDES.length)}</span>
        <span className="sr-only">Следующий слайд, сейчас {idx + 1} из {SLIDES.length}</span>
      </button>
    </div>
  );
}

export function HomePage() {
  const nav = useNavigate();
  const [car, setCar] = useState('');
  const fresh = useProducts({ badge: 'NEW', limit: 2, sort: 'new' });
  const popular = useProducts({ sort: 'popular', limit: 4 });
  const pick = (e: FormEvent) => { e.preventDefault(); const q = car.trim().slice(0, 100); nav(q ? `/catalog?q=${encodeURIComponent(q)}` : '/catalog'); };

  return (
    <>
      <div className="page">
        <Header variant="brand" />
        <section className="hero">
          <p className="overline">AVTOTUNING / SAM 777</p>
          <h1>Аксессуары для вашего авто</h1>
          <p className="lead">Качество. Стиль. Надёжность.</p>
          <HeroSlider />
          <form className="car-pick" onSubmit={pick} role="search">
            <input value={car} onChange={(e) => setCar(e.target.value)} placeholder="Марка | Модель" aria-label="Марка и модель автомобиля" maxLength={100} />
            <button type="submit">Подобрать <IconArrowUpRight /></button>
          </form>
        </section>

        <section className="section" id="categories">
          <div className="section-head"><h2>Категории</h2><span className="section-head__count">{pad2(CATS.length)}</span></div>
          <div className="cat-grid">
            {CATS.map((c) => (
              <Link key={c.slug} to={`/catalog?category=${c.slug}`} className="cat-tile">
                <img src={c.img} alt="" loading="lazy" />
                <span className="cat-tile__name">{c.name}<IconArrowUpRight /></span>
              </Link>
            ))}
          </div>
        </section>

        <section className="section" id="new">
          <div className="section-head"><h2>Новинки</h2><span className="section-head__count">{pad2(fresh.data?.items.length ?? 2)}</span></div>
          <div className="new-list">
            {fresh.data?.items.map((p) => <ProductRow key={p.id} p={p} />)}
            {fresh.isLoading && <div className="skeleton" style={{ height: 76 }} />}
          </div>
        </section>

        <section className="ship">
          <h3>Доставка по всему Узбекистану</h3>
          <p>Быстрая доставка · Гарантия качества</p>
          <p>Возврат 14 дней</p>
        </section>
        <Link to="/catalog" className="btn btn--cream btn--block">Смотреть все товары</Link>

        <section className="section" id="popular">
          <p className="overline">Выбирают водители</p>
          <div className="section-head"><h2>ПОПУЛЯРНЫЕ ТОВАРЫ</h2><span className="section-head__count">/ {pad2(popular.data?.items.length ?? 4)}</span></div>
          <div className="pgrid">{popular.data?.items.map((p) => <ProductCard key={p.id} p={p} />)}</div>
          {popular.isError && <p className="empty-note">Не удалось загрузить товары. Обновите страницу.</p>}
        </section>

        <section className="promo" id="offers">
          <p className="overline overline--accent">СПЕЦПРЕДЛОЖЕНИЯ / SAM 777</p>
          <h2>Больше стиля. Меньше затрат.</h2>
          <p>Скидки и акции на аксессуары для вашего автомобиля.</p>
          <Link to="/catalog" className="btn btn--accent">Смотреть предложения <IconArrowUpRight width={18} height={18} /></Link>
        </section>

        <div className="split">
          <section className="section about" id="about">
            <p className="overline">SAM 777 / AVTOTUNING</p>
            <h2>Ваш автомобиль. Ваш характер.</h2>
            <p>Детали, которые меняют ощущение от поездки. В SAM 777 мы собрали аксессуары для стиля, комфорта и порядка в вашем автомобиле.</p>
            <div className="about__pair">
              <div><b>Качество</b><span>В каждой детали</span></div>
              <div><b>Стиль</b><span>В каждой поездке</span></div>
            </div>
          </section>

          <section className="section steps" id="delivery">
            <h2>Доставка и оплата</h2>
            <div className="steps__list">
              <div className="step"><b>01 / По всему Узбекистану</b><p>Подберём удобный способ доставки. Стоимость уточняется при оформлении.</p></div>
              <div className="step"><b>02 / Удобная оплата</b><p>Способы оплаты и итоговая сумма — при подтверждении вашего заказа.</p></div>
              <div className="step"><b>03 / Возврат 14 дней</b><p>Поможем с вопросами по товару и условиям возврата.</p></div>
            </div>
          </section>
        </div>

        <section className="promo" id="help">
          <p className="overline overline--accent">НА СВЯЗИ</p>
          <h2>Поможем с выбором</h2>
          <p>Напишите магазину, чтобы уточнить наличие и подобрать аксессуары под ваш автомобиль.</p>
          {SHOP_PHONE
            ? <a href={`tel:${SHOP_PHONE}`} className="btn btn--outline">Связаться с магазином</a>
            : <Link to="/catalog" className="btn btn--outline">Связаться с магазином</Link>}
        </section>

        <Footer />
      </div>
    </>
  );
}
