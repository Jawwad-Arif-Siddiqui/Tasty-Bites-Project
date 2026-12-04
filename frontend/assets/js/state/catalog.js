import { api } from '../api.js';
import { DEFAULT_SITE_CONFIG } from '../config.js';

/** Menu and site configuration, loaded once and shared by every module on the page. */
let foods = [];
let siteConfig = DEFAULT_SITE_CONFIG;
let loaded = false;

export const catalog = {
  async load() {
    if (loaded) return { foods, config: siteConfig };
    const [cfg, list] = await Promise.all([api.config(), api.foods()]);
    siteConfig = { ...DEFAULT_SITE_CONFIG, ...cfg };
    foods = list;
    loaded = true;
    return { foods, config: siteConfig };
  },
  foods: () => foods,
  byId: (id) => foods.find((f) => f.id === Number(id)),
  config: () => siteConfig,
  categories: () => siteConfig.categories,
  category: (name) => siteConfig.categories.find((c) => c.name === name),
  /** Replace the cached menu (used after the chatbot or reviews change something). */
  setFoods(list) { foods = list; },
};
