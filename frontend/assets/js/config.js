/** Frontend configuration. The page is normally served by the Flask backend, so the API lives on the same origin. */
export const API_BASE = (typeof window !== 'undefined' && window.TB_API_BASE) || '';

export const STORAGE_KEYS = {
  auth: 'tb_auth',
  cart: 'tb_cart_v2',
  promo: 'tb_promo',
  favourites: 'tb_favourites',
  chat: 'tb_chat_v1',
  redirect: 'tb_redirect',
  adminTab: 'tb_admin_tab',
};

/** Used until /api/config has loaded (and if it ever fails). */
export const DEFAULT_SITE_CONFIG = {
  categories: [],
  addons: {},
  delivery: { fee: 100, free_over: 1500 },
  promos: [],
  max_qty: 20,
  chat_engine: 'rules',
};

export const CATEGORY_EMOJI = {
  'Fast Food': '🍔', BBQ: '🍢', Desi: '🍛', Chinese: '🍜', Sweets: '🍰', Drinks: '🥤',
};
