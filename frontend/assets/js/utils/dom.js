/**
 * Tiny DOM helpers. The `html` tagged template escapes every interpolated value
 * unless it is already marked safe, which protects the pages from XSS when
 * showing names, comments and addresses entered by users.
 */
class SafeHtml {
  constructor(value) { this.value = value; }
  toString() { return this.value; }
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);
export const raw = (value) => new SafeHtml(String(value ?? ''));

function renderValue(value) {
  if (value instanceof SafeHtml) return value.value;
  if (Array.isArray(value)) return value.map(renderValue).join('');
  if (value === null || value === undefined || value === false) return '';
  return esc(value);
}

export function html(strings, ...values) {
  let out = '';
  strings.forEach((chunk, i) => {
    out += chunk;
    if (i < values.length) out += renderValue(values[i]);
  });
  return new SafeHtml(out);
}

/** Only allow URLs that are safe to use as an image source. */
export function safeUrl(url) {
  const value = String(url || '').trim();
  return /^(https?:\/\/|data:image\/|\/|assets\/)/i.test(value) ? value : '';
}

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export function mount(element, content) {
  if (element) element.innerHTML = content instanceof SafeHtml ? content.value : esc(content);
}

/** Event delegation: run `handler(event, matchedElement)` for clicks etc. on `selector` inside `root`. */
export function delegate(root, type, selector, handler) {
  root.addEventListener(type, (event) => {
    const target = event.target.closest(selector);
    if (target && root.contains(target)) handler(event, target);
  });
}

export function debounce(fn, wait = 300) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export const queryParam = (name) => new URLSearchParams(location.search).get(name);
