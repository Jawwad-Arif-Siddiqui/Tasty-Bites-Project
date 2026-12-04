import { STORAGE_KEYS } from '../config.js';

/**
 * Shopping cart kept in localStorage. Prices stored here are only for display:
 * the server recalculates every total when the order is placed.
 *
 * A cart line: { key, food_id, name, base_name, image_url, unit_price, quantity, addons: [ids] }
 */
const MAX_QTY = 20;
const listeners = new Set();

function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

let lines = load(STORAGE_KEYS.cart, []);
let promo = localStorage.getItem(STORAGE_KEYS.promo) || '';

function commit(event = 'change') {
  localStorage.setItem(STORAGE_KEYS.cart, JSON.stringify(lines));
  localStorage.setItem(STORAGE_KEYS.promo, promo);
  listeners.forEach((fn) => fn(event));
}

export const lineKey = (foodId, addons = []) => `${foodId}|${[...addons].sort().join(',')}`;

export const cart = {
  lines: () => lines,
  count: () => lines.reduce((sum, l) => sum + l.quantity, 0),
  subtotal: () => lines.reduce((sum, l) => sum + l.unit_price * l.quantity, 0),
  isEmpty: () => lines.length === 0,
  promo: () => promo,

  add(item, quantity = 1) {
    const key = lineKey(item.food_id, item.addons);
    const existing = lines.find((l) => l.key === key);
    if (existing) existing.quantity = Math.min(MAX_QTY, existing.quantity + quantity);
    else lines.push({ ...item, addons: item.addons || [], key, quantity: Math.min(MAX_QTY, quantity) });
    commit('add');
  },
  setQuantity(key, quantity) {
    const line = lines.find((l) => l.key === key);
    if (!line) return;
    if (quantity <= 0) lines = lines.filter((l) => l.key !== key);
    else line.quantity = Math.min(MAX_QTY, quantity);
    commit();
  },
  remove(key) {
    lines = lines.filter((l) => l.key !== key);
    commit();
  },
  clear() {
    lines = [];
    promo = '';
    commit('clear');
  },
  setPromo(code) {
    promo = code || '';
    commit();
  },
  /** The cart in the shape the API expects. */
  toApiItems: () => lines.map((l) => ({ food_id: l.food_id, quantity: l.quantity, addons: l.addons })),
  onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
