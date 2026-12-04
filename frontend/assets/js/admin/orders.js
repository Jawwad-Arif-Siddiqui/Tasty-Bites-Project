import { api } from '../api.js';
import { confirmDialog, openDialog } from '../ui/dialog.js';
import { toast } from '../ui/toast.js';
import { delegate, html, mount, debounce } from '../utils/dom.js';
import { fmtDate, rs, slug, timeAgo } from '../utils/format.js';
import { downloadBlob } from '../utils/image.js';
import { ctx, emptyBlock, errorBlock, loadingBlock, quickAction, statusBadge, statusSelect, STATUS_ICON } from './shared.js';

const TIMELINE = ['Pending', 'Preparing', 'On the way', 'Delivered'];
const state = { orders: [], filter: 'All', q: '', sort: 'newest' };
const SORTS = { newest: (a, b) => b.id - a.id, oldest: (a, b) => a.id - b.id, high: (a, b) => b.total - a.total, low: (a, b) => a.total - b.total };

function visibleOrders() {
  const q = state.q.trim().toLowerCase().replace('#tb-', '');
  return state.orders
    .filter((o) => (state.filter === 'All' || o.status === state.filter)
      && (!q || `${o.id} ${o.customer.name} ${o.customer.email} ${o.address} ${o.items.map((i) => i.name).join(' ')}`.toLowerCase().includes(q)))
    .sort(SORTS[state.sort]);
}

function rowsHtml(list) {
  if (!list.length) return emptyBlock(state.orders.length ? '🔍' : '🧾', state.orders.length ? 'No orders match' : 'No orders yet', state.orders.length ? 'Try another status or search.' : 'New customer orders will appear here automatically.');
  return html`<div class="adm-orders">${list.map((o) => html`
    <article class="adm-order st-${slug(o.status)}" data-id="${o.id}">
      <div class="ao-id"><b>#TB-${o.id}</b><small>${fmtDate(o.created_at)}</small></div>
      <div class="ao-customer"><b>${o.customer.name}</b><small title="${o.address}"><i class="fas fa-location-dot"></i> ${o.address || 'No address'}</small></div>
      <div class="ao-items" title="${o.items.map((i) => i.name).join(', ')}">${o.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}</div>
      <div class="ao-total">${rs(o.total)}</div>
      <div class="ao-status">${statusSelect(o)}</div>
      <div class="ao-actions">${quickAction(o)}
        <button class="adm-icon-btn" data-action="view" data-id="${o.id}" aria-label="View order ${o.id}" title="View details"><i class="fas fa-eye"></i></button>
        <button class="adm-icon-btn danger" data-action="delete" data-id="${o.id}" aria-label="Delete order ${o.id}" title="Delete"><i class="fas fa-trash-can"></i></button></div>
    </article>`)}</div>`;
}

function draw(root) {
  const statuses = ['All', ...ctx.config.statuses];
  const count = (s) => (s === 'All' ? state.orders.length : state.orders.filter((o) => o.status === s).length);
  mount(root.querySelector('#ordersPills'), html`${statuses.map((s) => html`<button class="${state.filter === s ? 'on' : ''}" data-filter="${s}">${s}<span>${count(s)}</span></button>`)}`);
  mount(root.querySelector('#ordersList'), rowsHtml(visibleOrders()));
}

function openOrder(order, reload) {
  const cancelled = order.status === 'Cancelled';
  const step = TIMELINE.indexOf(order.status);
  const at = (status) => order.history.find((h) => h.status === status)?.at;
  const dialog = openDialog({
    label: `Order ${order.id}`,
    content: html`
      <div class="dialog-head"><div><span class="adm-kicker">ORDER DETAILS</span><h3>#TB-${order.id} ${statusBadge(order.status)}</h3><small class="muted">${fmtDate(order.created_at)} · ${timeAgo(order.created_at)}</small></div>
        <button class="icon-btn" data-close aria-label="Close"><i class="fas fa-xmark"></i></button></div>
      <div class="dialog-body">
        ${cancelled ? html`<div class="notice error mb-2"><i class="fas fa-ban"></i> This order was cancelled and its stock was returned.</div>`
          : html`<ol class="adm-timeline">${TIMELINE.map((s, i) => html`<li class="${i < step ? 'done' : i === step ? 'now' : ''}"><span><i class="fas ${i < step ? 'fa-check' : STATUS_ICON[s]}"></i></span><b>${s}</b><small>${at(s) ? fmtDate(at(s)).split(', ')[1] : ''}</small></li>`)}</ol>`}
        <div class="adm-detail-grid">
          <div><small>Customer</small><b>${order.customer.name}</b><span>${order.customer.email}</span><span>${order.phone}</span></div>
          <div><small>Delivery address</small><b>${order.address}</b>${order.notes ? html`<span><i class="far fa-note-sticky"></i> ${order.notes}</span>` : ''}</div>
        </div>
        <div class="adm-lines">
          <div class="adm-lines-head"><span>Item</span><span>Qty</span><span>Price</span></div>
          ${order.items.map((i) => html`<div class="adm-line"><span>${i.name}</span><span>x${i.quantity}</span><b>${rs(i.price * i.quantity)}</b></div>`)}
          <div class="adm-line sub"><span>Subtotal</span><span></span><b>${rs(order.subtotal)}</b></div>
          ${order.discount ? html`<div class="adm-line sub"><span>Discount ${order.promo_code ? `(${order.promo_code})` : ''}</span><span></span><b>- ${rs(order.discount)}</b></div>` : ''}
          <div class="adm-line sub"><span>Delivery</span><span></span><b>${order.delivery_fee ? rs(order.delivery_fee) : 'Free'}</b></div>
          <div class="adm-line total"><span>Total (${order.payment_method})</span><span></span><b>${rs(order.total)}</b></div>
        </div>
      </div>
      <div class="dialog-foot" style="justify-content:space-between">
        <div class="flex">${statusSelect(order)}${quickAction(order)}</div>
        ${['Pending', 'Preparing', 'On the way'].includes(order.status) ? html`<button class="adm-btn small ghost-danger" data-action="advance" data-id="${order.id}" data-to="Cancelled"><i class="fas fa-ban"></i> Cancel order</button>` : ''}
      </div>`,
  });
  delegate(dialog.el, 'click', '[data-action="advance"]', async (e, el) => { await changeStatus(el.dataset.id, el.dataset.to); dialog.close(); reload(); });
  dialog.el.querySelector('[data-action="set-status"]')?.addEventListener('change', async (e) => { await changeStatus(order.id, e.target.value); dialog.close(); reload(); });
}

async function changeStatus(id, status) {
  try { await api.admin.setOrderStatus(id, status); toast(`Order #TB-${id} marked as ${status}`); ctx.refreshBadges(); return true; } catch (error) { toast(error.message, 'error'); return false; }
}

export async function renderOrders(root) {
  mount(root, html`
    <div class="adm-page-head"><div><h2>Orders</h2><p>Track every order from the kitchen to the doorstep.</p></div>
      <button class="adm-btn ghost" id="exportOrders"><i class="fas fa-download"></i> Export CSV</button></div>
    <div class="adm-pills" id="ordersPills"></div>
    <div class="adm-toolbar">
      <div class="adm-search"><i class="fas fa-magnifying-glass"></i><input id="ordersSearch" placeholder="Search by order #, customer, item or address..." aria-label="Search orders"></div>
      <select class="adm-select" id="ordersSort" aria-label="Sort orders"><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="high">Amount: high to low</option><option value="low">Amount: low to high</option></select>
    </div>
    <div id="ordersList">${loadingBlock()}</div>`);

  const reload = async () => {
    try { state.orders = (await api.admin.orders()).orders; draw(root); } catch (error) { mount(root.querySelector('#ordersList'), errorBlock(error.message)); }
  };
  await reload();

  root.querySelector('#ordersSearch').addEventListener('input', debounce((e) => { state.q = e.target.value; draw(root); }, 150));
  root.querySelector('#ordersSort').addEventListener('change', (e) => { state.sort = e.target.value; draw(root); });
  root.querySelector('#exportOrders').addEventListener('click', () => {
    const rows = [['Order', 'Date', 'Customer', 'Email', 'Items', 'Total', 'Address', 'Status'], ...visibleOrders().map((o) => [`TB-${o.id}`, o.created_at, o.customer.name, o.customer.email, o.items.map((i) => `${i.quantity}x ${i.name}`).join('; '), o.total, o.address, o.status])];
    const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    downloadBlob(new Blob([csv], { type: 'text/csv' }), 'tasty-bites-orders.csv');
  });
  delegate(root, 'click', '[data-filter]', (e, el) => { state.filter = el.dataset.filter; draw(root); });
  delegate(root, 'click', '[data-action]', async (e, el) => {
    const id = Number(el.dataset.id);
    const action = el.dataset.action;
    if (action === 'advance' && (await changeStatus(id, el.dataset.to))) reload();
    if (action === 'view') openOrder(state.orders.find((o) => o.id === id), reload);
    if (action === 'delete') {
      const ok = await confirmDialog({ title: `Delete order #TB-${id}?`, text: 'This permanently removes the order. Stock for active orders is returned.', confirmLabel: 'Delete order', danger: true });
      if (ok) { try { await api.admin.deleteOrder(id); toast('Order deleted'); ctx.refreshBadges(); reload(); } catch (error) { toast(error.message, 'error'); } }
    }
  });
  root.addEventListener('change', async (e) => {
    const select = e.target.closest('[data-action="set-status"]');
    if (select) { await changeStatus(select.dataset.id, select.value); reload(); }
  });
  return { reload };
}
