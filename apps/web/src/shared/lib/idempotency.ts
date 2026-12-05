/** Ключ идемпотентности одной попытки оформления: переживает перезагрузку/повторный клик, сбрасывается после успеха. */
const KEY = 'sam777.checkout.idem';
export function getCheckoutKey(): string {
  let k = sessionStorage.getItem(KEY);
  if (!k || !/^[A-Za-z0-9-]{16,64}$/.test(k)) { k = crypto.randomUUID(); sessionStorage.setItem(KEY, k); }
  return k;
}
export function resetCheckoutKey() { sessionStorage.removeItem(KEY); }
