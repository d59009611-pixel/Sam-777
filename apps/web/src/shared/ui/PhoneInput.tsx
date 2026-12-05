import type { InputHTMLAttributes } from 'react';
import { formatPhoneInput } from '../lib/phone';
import { IconCheck } from './icons';

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  value: string; onChange: (display: string) => void; state?: 'ok' | 'error' | null;
}
export function PhoneInput({ value, onChange, state, ...rest }: Props) {
  return (
    <div className="input-wrap">
      <input
        {...rest} inputMode="tel" autoComplete="tel" maxLength={20}
        className={`input${state === 'ok' ? ' input--ok' : state === 'error' ? ' input--error' : ''}`}
        value={value} placeholder="+998 __ ___ __ __"
        onFocus={(e) => { if (!value) onChange('+998 '); rest.onFocus?.(e); }}
        onChange={(e) => onChange(formatPhoneInput(e.target.value).display)}
      />
      {state === 'ok' && <span className="input-wrap__icon input-wrap__icon--ok"><IconCheck /></span>}
      {state === 'error' && <span className="input-wrap__icon input-wrap__icon--error" aria-hidden>!</span>}
    </div>
  );
}
