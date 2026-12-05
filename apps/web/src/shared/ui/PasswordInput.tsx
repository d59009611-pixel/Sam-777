import { useState, type InputHTMLAttributes } from 'react';
import { IconEye, IconEyeOff } from './icons';

export function PasswordInput({ invalid, ...props }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="input-wrap">
      <input {...props} type={show ? 'text' : 'password'} className={`input${invalid ? ' input--error' : ''}`} maxLength={128} />
      {invalid ? (
        <span className="input-wrap__icon input-wrap__icon--error" aria-hidden>!</span>
      ) : (
        <button type="button" className="input-wrap__icon" onClick={() => setShow((s) => !s)} aria-label={show ? 'Скрыть пароль' : 'Показать пароль'}>
          {show ? <IconEyeOff /> : <IconEye />}
        </button>
      )}
    </div>
  );
}
