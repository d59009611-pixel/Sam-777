/** Маска ввода телефона +998 XX XXX XX XX. Возвращает отображаемое значение и нормализованное E.164. */
export function formatPhoneInput(raw: string): { display: string; e164: string; complete: boolean } {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('998')) digits = digits.slice(3);
  digits = digits.slice(0, 9);
  const parts = [digits.slice(0, 2), digits.slice(2, 5), digits.slice(5, 7), digits.slice(7, 9)].filter(Boolean);
  return { display: `+998${parts.length ? ' ' + parts.join(' ') : ' '}`, e164: `+998${digits}`, complete: digits.length === 9 };
}
