import { html } from '../utils/dom.js';
import { rs, slug } from '../utils/format.js';

/** Shared state and small view helpers used by every admin screen. */
export const ctx = {
  config: null,          // /api/config (categories, order workflow ...)
  go: () => {},          // switch tab
  refreshBadges: () => {},
};

const NEXT_STEP = {
  Pending: { to: 'Preparing', label: 'Accept order', icon: 'fa-check' },
  Preparing: { to: 'On the way', label: 'Send out', icon: 'fa-motorcycle' },
  'On the way': { to: 'Delivered', label: 'Mark delivered', icon: 'fa-circle-check' },
};

export const STATUS_ICON = { Pending: 'fa-clock', Preparing: 'fa-fire', 'On the way': 'fa-motorcycle', Delivered: 'fa-circle-check', Cancelled: 'fa-ban' };
export const STATUS_COLOR = { Pending: '#f59e0b', Preparing: '#3b82f6', 'On the way': '#8b5cf6', Delivered: '#16a34a', Cancelled: '#ef4444' };

export const statusBadge = (status) => html`<span class="status-badge st-${slug(status)}">${status}</span>`;
export const categoryEmoji = (name) => ctx.config?.categories.find((c) => c.name === name)?.emoji || '🍽️';

export function quickAction(order) {
  const next = NEXT_STEP[order.status];
  if (!next) return '';
  return html`<button class="adm-btn small primary" data-action="advance" data-id="${order.id}" data-to="${next.to}"><i class="fas ${next.icon}"></i> ${next.label}</button>`;
}

/** A <select> that only offers the statuses this order may legally move to. */
export function statusSelect(order) {
  const allowed = ctx.config?.order_transitions?.[order.status] || [];
  return html`<select class="adm-status-select st-${slug(order.status)}" data-action="set-status" data-id="${order.id}" aria-label="Status of order ${order.id}" ${allowed.length ? '' : 'disabled'}>
    <option selected>${order.status}</option>${allowed.map((s) => html`<option>${s}</option>`)}</select>`;
}

export const loadingBlock = () => html`<div class="adm-skeleton-list"><div class="skeleton" style="height:90px"></div><div class="skeleton" style="height:90px"></div><div class="skeleton" style="height:90px"></div></div>`;
export const errorBlock = (message) => html`<div class="empty-state"><span class="emoji">🔌</span><h4>Something went wrong</h4><p>${message}</p></div>`;
export const emptyBlock = (emoji, title, text) => html`<div class="empty-state"><span class="emoji">${emoji}</span><h4>${title}</h4><p>${text}</p></div>`;

export function kpi({ icon, tone, label, value, sub = '', delta = null, link = '' }) {
  const change = delta === null || delta === undefined ? '' : html`<em class="${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta)}%</em>`;
  return html`<article class="adm-stat${link ? ' link' : ''}" ${link ? html`data-go="${link}"` : ''}>
    <div class="adm-stat-icon ${tone}"><i class="fas ${icon}"></i></div><span>${label}</span><strong>${value}</strong><small>${sub}${change}</small></article>`;
}

export const money = rs;
