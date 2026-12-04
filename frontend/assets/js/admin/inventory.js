import { api } from '../api.js';
import { openDialog } from '../ui/dialog.js';
import { foodImage } from '../ui/images.js';
import { toast } from '../ui/toast.js';
import { debounce, delegate, html, mount } from '../utils/dom.js';
import { fmtDate, rs, slug } from '../utils/format.js';
import { ctx, emptyBlock, errorBlock, kpi, loadingBlock } from './shared.js';

const state = { items: [], summary: null, filter: 'All', q: '' };
const REASON = { order: 'Customer order', cancel: 'Order cancelled', restock: 'Restock', adjustment: 'Adjustment', initial: 'Item created' };

function visible() {
  const q = state.q.trim().toLowerCase();
  return state.items.filter((i) => (state.filter === 'All' || (state.filter === 'Low' && i.status === 'Limited') || (state.filter === 'Out' && i.status === 'Sold Out'))
    && (!q || `${i.name} ${i.category}`.toLowerCase().includes(q)));
}

function draw(root) {
  const s = state.summary;
  mount(root.querySelector('#invStats'), html`
    ${kpi({ icon: 'fa-boxes-stacked', tone: 'blue', label: 'Dishes tracked', value: s.total_items, sub: `${s.units_in_stock.toLocaleString('en-PK')} units in stock` })}
    ${kpi({ icon: 'fa-coins', tone: 'green', label: 'Stock value', value: rs(s.stock_value), sub: 'At menu prices' })}
    ${kpi({ icon: 'fa-triangle-exclamation', tone: 'orange', label: 'Low stock', value: s.low_stock, sub: 'At or below alert level' })}
    ${kpi({ icon: 'fa-ban', tone: 'red', label: 'Sold out', value: s.sold_out, sub: 'Hidden from ordering' })}`);
  const pill = (key, label, n) => html`<button class="${state.filter === key ? 'on' : ''}" data-filter="${key}">${label}<span>${n}</span></button>`;
  mount(root.querySelector('#invPills'), html`${pill('All', 'All items', state.items.length)}${pill('Low', 'Low stock', s.low_stock)}${pill('Out', 'Sold out', s.sold_out)}`);

  const list = visible();
  mount(root.querySelector('#invList'), list.length ? html`<div class="adm-card flush"><div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>Item</th><th>Status</th><th>In stock</th><th>Alert at</th><th>Sold</th><th>Value</th><th class="r">Adjust stock</th></tr></thead><tbody>
    ${list.map((i) => html`<tr data-id="${i.id}"><td><div class="adm-item-cell">${foodImage(i.image_url, i.name, { category: i.category })}<div><b>${i.name}</b><small>${i.category}</small></div></div></td>
      <td><span class="status-badge st-${slug(i.status)}">${i.status}</span></td>
      <td><div class="stock-meter ${slug(i.status)}"><b>${i.stock}</b><i style="width:${Math.min(100, (i.stock / Math.max(i.low_stock_threshold * 4, 20)) * 100)}%"></i></div></td>
      <td><input class="adm-mini-input" type="number" min="0" value="${i.low_stock_threshold}" data-action="threshold" aria-label="Low stock alert for ${i.name}"></td>
      <td>${i.sold}</td><td>${rs(i.stock_value)}</td>
      <td class="r"><div class="adm-row-actions">
        <button class="adm-btn small" data-action="add" data-n="10">+10</button><button class="adm-btn small" data-action="add" data-n="50">+50</button>
        <input class="adm-mini-input" type="number" min="0" placeholder="Set" data-action="set" aria-label="Set stock for ${i.name}">
        <button class="adm-icon-btn" data-action="history" aria-label="History of ${i.name}" title="Stock history"><i class="fas fa-clock-rotate-left"></i></button></div></td></tr>`)}
  </tbody></table></div></div>` : emptyBlock('📦', 'Nothing to show', 'No items match this filter.'));
}

async function showHistory(item) {
  let movements = [];
  try { movements = (await api.admin.movements(item.id)).movements; } catch (error) { toast(error.message, 'error'); return; }
  openDialog({ label: `Stock history for ${item.name}`, content: html`
    <div class="dialog-head"><div><span class="adm-kicker">STOCK HISTORY</span><h3>${item.name}</h3></div><button class="icon-btn" data-close aria-label="Close"><i class="fas fa-xmark"></i></button></div>
    <div class="dialog-body">${movements.length ? html`<table class="adm-table"><thead><tr><th>When</th><th>Reason</th><th>Change</th><th>Balance</th></tr></thead><tbody>
      ${movements.map((m) => html`<tr><td>${fmtDate(m.created_at)}</td><td>${REASON[m.reason] || m.reason}<small class="muted" style="display:block">${m.note}</small></td><td><b class="${m.change > 0 ? 'up' : 'down'}">${m.change > 0 ? '+' : ''}${m.change}</b></td><td>${m.balance}</td></tr>`)}</tbody></table>` : html`<p class="muted">No movements recorded yet.</p>`}</div>` });
}

export async function renderInventory(root) {
  mount(root, html`
    <div class="adm-page-head"><div><h2>Inventory</h2><p>Stock is deducted automatically when orders are placed and restored when they are cancelled.</p></div></div>
    <div class="adm-stats" id="invStats"></div>
    <div class="adm-toolbar"><div class="adm-search"><i class="fas fa-magnifying-glass"></i><input id="invSearch" placeholder="Search items..." aria-label="Search inventory"></div></div>
    <div class="adm-pills" id="invPills"></div>
    <div id="invList">${loadingBlock()}</div>`);

  const apply = (data) => { state.items = data.items; state.summary = data.summary; draw(root); ctx.refreshBadges(); };
  const adjust = async (id, body, message) => {
    try { apply(await api.admin.adjustStock(id, body)); toast(message); } catch (error) { toast(error.message, 'error'); draw(root); }
  };
  try { apply(await api.admin.inventory()); } catch (error) { mount(root.querySelector('#invList'), errorBlock(error.message)); return; }

  root.querySelector('#invSearch').addEventListener('input', debounce((e) => { state.q = e.target.value; draw(root); }, 150));
  delegate(root, 'click', '[data-filter]', (e, el) => { state.filter = el.dataset.filter; draw(root); });
  delegate(root, 'click', '[data-action]', (e, el) => {
    if (el.tagName === 'INPUT') return;
    const item = state.items.find((i) => i.id === Number(el.closest('[data-id]')?.dataset.id));
    if (el.dataset.action === 'add') adjust(item.id, { delta: Number(el.dataset.n), note: 'Restocked from inventory page' }, `Added ${el.dataset.n} to ${item.name}`);
    if (el.dataset.action === 'history') showHistory(item);
  });
  root.addEventListener('change', (e) => {
    const input = e.target.closest('input[data-action]');
    if (!input || input.value === '') return;
    const item = state.items.find((i) => i.id === Number(input.closest('[data-id]').dataset.id));
    if (input.dataset.action === 'set') adjust(item.id, { set_to: Number(input.value), note: 'Stock count corrected' }, `${item.name} stock set to ${input.value}`);
    if (input.dataset.action === 'threshold') adjust(item.id, { threshold: Number(input.value) }, 'Low-stock alert updated');
  });
}
