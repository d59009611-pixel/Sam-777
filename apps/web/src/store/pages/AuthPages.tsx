import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { MSG, passwordSchema, personNameSchema } from '@sam777/shared';
import { authApi, errorText, fieldErrors } from '../../shared/api/client';
import { formatPhoneInput } from '../../shared/lib/phone';
import { PhoneInput } from '../../shared/ui/PhoneInput';
import { PasswordInput } from '../../shared/ui/PasswordInput';
import { IconArrowUpRight } from '../../shared/ui/icons';
import { BackChip } from '../components/BackChip';
import car from '../../assets/auth-car.jpg';

/** Только относительные пути внутри магазина — защита от open redirect. */
export function safeNext(v: string | null): string {
  if (!v || !v.startsWith('/') || v.startsWith('//') || v.startsWith('/\\') || v.startsWith('/admin')) return '/profile';
  return v;
}

function AuthHero() {
  return <div className="auth-hero"><img src={car} alt="" /><BackChip /></div>;
}

export function LoginPage() {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);
  const [busy, setBusy] = useState(false);
  const ph = formatPhoneInput(phone);
  const can = ph.complete && password.length > 0 && !busy;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!can) return;
    setBusy(true); setError(null);
    try { await authApi.login(ph.e164, password); nav(safeNext(sp.get('next')), { replace: true }); }
    catch (err) { setError(errorText(err)); setPassword(''); }
    finally { setBusy(false); }
  };

  return (
    <div className="page narrow">
      <AuthHero />
      <section className="section">
        <p className="overline">ЛИЧНЫЙ КАБИНЕТ / SAM 777</p>
        <h1 className="h1">С возвращением</h1>
        <p className="lead">Войдите, чтобы сохранить любимые товары и быстрее оформлять заказы.</p>
        <form className="form" onSubmit={submit} noValidate>
          <label className="field"><span className="field__label">Номер телефона</span>
            <PhoneInput value={phone} onChange={setPhone} name="phone" required />
          </label>
          <label className="field"><span className="field__label">Пароль</span>
            <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Введите пароль" autoComplete="current-password" name="password" required />
          </label>
          <button type="button" className="forgot" onClick={() => setForgot(true)}>Забыли пароль?</button>
          {forgot && <p className="alert" role="status">Для восстановления пароля обратитесь в магазин SAM 777 — сотрудник проверит ваш номер и поможет.</p>}
          {error && <p className="alert alert--error" role="alert">{error}</p>}
          <div className="form__actions">
            <button type="submit" className={`btn btn--block ${can ? 'btn--accent' : 'btn--disabled'}`} disabled={!can}>Войти <IconArrowUpRight width={18} height={18} /></button>
            <p className="form__alt">Нет аккаунта?<Link to={`/register${sp.get('next') ? `?next=${encodeURIComponent(sp.get('next')!)}` : ''}`}>Зарегистрироваться</Link></p>
          </div>
        </form>
      </section>
    </div>
  );
}

export function RegisterPage() {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [server, setServer] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const touch = (k: string) => setTouched((t) => ({ ...t, [k]: true }));

  const ph = formatPhoneInput(phone);
  const nameErr = touched.name ? (personNameSchema.safeParse(name).error?.issues[0]?.message ?? server.name) : undefined;
  const phoneErr = (touched.phone && !ph.complete) ? MSG.phone : server.phone;
  const pwdRes = passwordSchema.safeParse(password);
  const pwdErr = touched.password && !pwdRes.success ? pwdRes.error.issues[0].message : server.password;
  const confirmErr = touched.confirm && confirm !== password ? MSG.passwordMismatch : undefined;
  const valid = personNameSchema.safeParse(name).success && ph.complete && pwdRes.success && confirm === password && confirm.length > 0;
  const hasVisibleErrors = Boolean(nameErr || phoneErr || pwdErr || confirmErr);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched({ name: true, phone: true, password: true, confirm: true });
    if (!valid || busy) return;
    setBusy(true); setError(null); setServer({});
    try {
      await authApi.register({ name: name.trim(), phone: ph.e164, password, passwordConfirm: confirm });
      nav(safeNext(sp.get('next')), { replace: true });
    } catch (err) { setServer(fieldErrors(err)); setError(errorText(err)); }
    finally { setBusy(false); }
  };

  return (
    <div className="page narrow">
      <AuthHero />
      <section className="section">
        <p className="overline">ЛИЧНЫЙ КАБИНЕТ / SAM 777</p>
        <h1 className="h1">Создать аккаунт</h1>
        <p className="lead">Ваш автомобиль. Ваш стиль. Ваш SAM 777.</p>
        <form className="form" onSubmit={submit} noValidate>
          <label className="field"><span className="field__label">Имя и фамилия</span>
            <input className={`input${nameErr ? ' input--error' : ''}`} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => touch('name')}
              placeholder="Как к вам обращаться" autoComplete="name" maxLength={80} name="name" aria-invalid={!!nameErr} />
            {nameErr && <span className="hint hint--error">{nameErr}</span>}
          </label>
          <label className="field"><span className="field__label">Номер телефона</span>
            <PhoneInput value={phone} onChange={(v) => { setPhone(v); setServer((s) => ({ ...s, phone: '' })); }} onBlur={() => touch('phone')}
              state={phoneErr ? 'error' : ph.complete ? 'ok' : null} name="phone" aria-invalid={!!phoneErr} />
            {phoneErr ? <span className="hint hint--error">{phoneErr}</span> : ph.complete && <span className="hint hint--ok">{MSG.phoneOk}</span>}
          </label>
          <label className="field"><span className="field__label">Пароль</span>
            <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} onBlur={() => touch('password')} invalid={!!pwdErr}
              placeholder="Придумайте пароль" autoComplete="new-password" name="password" aria-invalid={!!pwdErr} />
            <span className={`hint${pwdErr ? ' hint--error' : ''}`}>{pwdErr || MSG.passwordShort}</span>
          </label>
          <label className="field"><span className="field__label">Повтор пароля</span>
            <PasswordInput value={confirm} onChange={(e) => { setConfirm(e.target.value); if (e.target.value.length >= password.length) touch('confirm'); }} onBlur={() => touch('confirm')}
              invalid={!!confirmErr} placeholder="Введите пароль ещё раз" autoComplete="new-password" name="passwordConfirm" aria-invalid={!!confirmErr} />
            {confirmErr && <span className="hint hint--error">{confirmErr}</span>}
          </label>
          {error && !Object.values(server).some(Boolean) && <p className="alert alert--error" role="alert">{error}</p>}
          <div className="form__actions">
            <button type="submit" className={`btn btn--block ${valid && !busy ? 'btn--accent' : 'btn--disabled'}`} disabled={!valid || busy}>
              Зарегистрироваться <IconArrowUpRight width={18} height={18} />
            </button>
            {hasVisibleErrors && <p className="hint" role="status">Кнопка недоступна, пока ошибки не исправлены.</p>}
            <p className="hint">Нажимая кнопку, вы соглашаетесь с <Link to="/offer" className="link-accent">публичной офертой</Link> и <Link to="/privacy" className="link-accent">политикой конфиденциальности</Link>.</p>
            <p className="form__alt">Уже есть аккаунт?<Link to={`/login${sp.get('next') ? `?next=${encodeURIComponent(sp.get('next')!)}` : ''}`}>Войти</Link></p>
          </div>
        </form>
      </section>
    </div>
  );
}
