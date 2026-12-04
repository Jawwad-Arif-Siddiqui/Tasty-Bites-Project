import { CATEGORY_EMOJI } from '../config.js';
import { html, safeUrl } from '../utils/dom.js';

/**
 * Food pictures that never look broken.
 *   1. the dish photo (normally from the internet)
 *   2. if it fails to load: a local illustration from assets/img/foods (works offline)
 *   3. if even that fails: an emoji tile
 */
const ILLUSTRATION_DIR = 'assets/img/foods';

// the first matching rule picks the illustration for a dish name
const KIND_RULES = [
  [/cheese\s?cake/, 'cheesecake'], [/cake/, 'cake'], [/ice cream|\bcone\b|kulfi|swirl/, 'icecream'], [/donut/, 'donut'],
  [/gulab/, 'gulabjamun'], [/shake/, 'shake'], [/smoothie/, 'smoothie'], [/latte|coffee/, 'coffee'],
  [/lemonade|margarita|\bmint\b/, 'lemonade'], [/juice|orange/, 'juice'],
  [/burger|zinger|sandwich|wrap|shawarma/, 'burger'], [/pizza/, 'pizza'], [/fries/, 'fries'],
  [/\bleg\b|wings/, 'drumstick'], [/ribs|chops/, 'ribs'], [/tikka|boti|seekh|kabab|kebab|behari/, 'skewers'],
  [/biryani|biriyani/, 'biryani'], [/fried rice|pulao|\brice\b/, 'rice'],
  [/karahi|handi|nihari|curry|butter chicken|daal|\bdal\b/, 'curry'], [/manchurian|chili|chilli/, 'stirfry'],
  [/chowmein|noodle/, 'noodles'], [/dumpling/, 'dumplings'], [/soup/, 'soup'], [/samosa/, 'samosa'], [/spring roll/, 'springroll'],
];
const CATEGORY_KIND = { 'Fast Food': 'burger', BBQ: 'skewers', Desi: 'curry', Chinese: 'noodles', Sweets: 'cake', Drinks: 'juice' };

export function foodKind(name = '', category = '') {
  const text = String(name).toLowerCase();
  return KIND_RULES.find(([pattern]) => pattern.test(text))?.[1] || CATEGORY_KIND[category] || 'plate';
}

/** `name` can be given when `alt` is not the dish name (for example on category tiles). */
export function foodImage(src, alt, { category = '', className = '', name = alt } = {}) {
  const emoji = CATEGORY_EMOJI[category] || '🍽️';
  const illustration = `${ILLUSTRATION_DIR}/${foodKind(name, category)}.svg`;
  const url = safeUrl(src);
  if (!url) {
    return html`<img class="food-img is-loading ${className}" src="${illustration}" alt="${alt}" data-emoji="${emoji}" loading="lazy" decoding="async">`;
  }
  return html`<img class="food-img is-loading ${className}" src="${url}" alt="${alt}" data-fallback="${illustration}" data-emoji="${emoji}" loading="lazy" decoding="async">`;
}

/** Call once per page: fades loaded images in and swaps failed ones for the next fallback. */
export function initImageStates() {
  document.addEventListener('load', (event) => {
    const img = event.target;
    if (img.tagName === 'IMG' && img.classList.contains('food-img')) img.classList.replace('is-loading', 'is-loaded');
  }, true);

  document.addEventListener('error', (event) => {
    const img = event.target;
    if (img.tagName !== 'IMG' || !img.classList.contains('food-img')) return;

    if (img.dataset.fallback) {                       // the photo failed: show the local illustration
      const failedSrc = img.currentSrc || img.src;
      img.src = img.dataset.fallback;
      delete img.dataset.fallback;
      img.dataset.photoFailed = '1';
      document.dispatchEvent(new CustomEvent('tb:photo-failed', { detail: { element: img, src: failedSrc } }));
      return;
    }
    const tile = document.createElement('div');       // last resort
    tile.className = `${img.className.replace(/\b(food-img|is-loading|is-loaded)\b/g, '').trim()} food-img-fallback`;
    tile.setAttribute('role', 'img');
    tile.setAttribute('aria-label', img.alt);
    tile.innerHTML = `<span>${img.dataset.emoji || '🍽️'}</span>`;
    img.replaceWith(tile);
  }, true);

  settleExistingImages();
}

/** Images that finished (or failed) before this script ran never fire an event, so check them now. */
function settleExistingImages() {
  document.querySelectorAll('img.food-img').forEach((img) => {
    if (img.complete) img.dispatchEvent(new Event(img.naturalWidth > 0 ? 'load' : 'error'));
  });
}
