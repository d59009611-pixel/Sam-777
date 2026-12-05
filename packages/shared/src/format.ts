/** 470000 -> "470 000" (неразрывные пробелы не используем, чтобы совпадать с макетом). */
export function formatNumber(n: number): string {
  return String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}
export function formatSum(n: number): string {
  return `${formatNumber(n)} сум`;
}
/** +998901234567 -> +998 90 123 45 67 */
export function formatPhone(p: string): string {
  const m = /^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(p);
  return m ? `+998 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : p;
}
/** Маскирование телефона для логов и интерфейса: +998 90 *** ** 67 */
export function maskPhone(p: string): string {
  const digits = String(p).replace(/\D/g, '');
  if (digits.length < 7) return '***';
  return `+${digits.slice(0, 3)} ${digits.slice(3, 5)} *** ** ${digits.slice(-2)}`;
}
/** Маскирует все телефоны +998... внутри произвольной строки (для логов). */
export function maskPhonesInText(s: string): string {
  return s.replace(/(?:\+|%2B)?998[\s\-()]*\d{2}[\s\-()]*\d{3}[\s\-()]*\d{2}[\s\-()]*\d{2}/g, (m) => maskPhone(m));
}
export function pluralRu(n: number, forms: [string, string, string]): string {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  if (b === 1) return forms[0];
  return forms[2];
}
export function pad2(n: number): string { return String(n).padStart(2, '0'); }
