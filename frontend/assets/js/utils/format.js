import { html, raw } from './dom.js';

export const rs = (amount) => `Rs. ${Math.round(Number(amount) || 0).toLocaleString('en-PK')}`;
export const slug = (text) => String(text).toLowerCase().replace(/\s+/g, '-');
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const initials = (name) => String(name || '?').trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

export function fmtDate(iso, { time = true } = {}) {
  if (!iso) return '';
  const d = new Date(iso);
  const day = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  return time ? `${day}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : day;
}

export function timeAgo(iso) {
  if (!iso) return '';
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} h ago`;
  return `${Math.round(minutes / 1440)} d ago`;
}

/** Five Font Awesome stars for a rating such as 4.3 (rounded to the nearest half). */
export function stars(rating) {
  const rounded = Math.round((Number(rating) || 0) * 2) / 2;
  const icons = [];
  for (let i = 1; i <= 5; i += 1) {
    if (rounded >= i) icons.push('<i class="fas fa-star"></i>');
    else if (rounded >= i - 0.5) icons.push('<i class="fas fa-star-half-stroke"></i>');
    else icons.push('<i class="far fa-star off"></i>');
  }
  return raw(`<span class="stars" aria-label="${rounded} out of 5">${icons.join('')}</span>`);
}

/** **bold** and *italic* from the chatbot, applied only after escaping. */
export function inlineMarkdown(text) {
  const escaped = html`${text}`.value;
  return raw(escaped.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>'));
}
