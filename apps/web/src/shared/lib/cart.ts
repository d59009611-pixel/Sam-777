import { useSyncExternalStore } from 'react';
import { MAX_CART_LINES, MAX_QTY_PER_LINE } from '@sam777/shared';
import { CartLine, cartSchema, createStore } from './storage';
import { z } from 'zod';

/** Корзина хранит только id и количество. Цены всегда приходят с сервера (/api/cart/quote). */
export const cartStore = createStore<CartLine[]>('sam777.cart', cartSchema, []);

export const cart = {
  add(productId: number, quantity = 1) {
    const lines = cartStore.get();
    const ex = lines.find((l) => l.productId === productId);
    if (ex) cart.setQty(productId, ex.quantity + quantity);
    else if (lines.length < MAX_CART_LINES) cartStore.set([...lines, { productId, quantity: Math.min(quantity, MAX_QTY_PER_LINE) }]);
  },
  setQty(productId: number, quantity: number) {
    const q = Math.max(1, Math.min(MAX_QTY_PER_LINE, Math.trunc(quantity)));
    cartStore.set(cartStore.get().map((l) => (l.productId === productId ? { ...l, quantity: q } : l)));
  },
  remove(productId: number) { cartStore.set(cartStore.get().filter((l) => l.productId !== productId)); },
  clear() { cartStore.set([]); },
};

export function useCart() { return useSyncExternalStore(cartStore.subscribe, cartStore.get, cartStore.get); }
export function useCartCount() { return useCart().reduce((s, l) => s + l.quantity, 0); }

export const favStore = createStore<number[]>('sam777.favorites', z.array(z.number().int().positive()).max(200), []);
export function useFavorites() { return useSyncExternalStore(favStore.subscribe, favStore.get, favStore.get); }
export function toggleFavorite(id: number) {
  const f = favStore.get();
  favStore.set(f.includes(id) ? f.filter((x) => x !== id) : [...f, id]);
}
