import { api } from '../api.js';
import { requireLogin } from '../state/auth.js';
import { cart } from '../state/cart.js';
import { catalog } from '../state/catalog.js';
import { cartLineFor } from '../ui/foodCard.js';
import { confirmDialog } from '../ui/dialog.js';
import { foodImage } from '../ui/images.js';
import { mountLayout } from '../ui/layout.js';
import { openReviewDialog } from '../ui/reviewDialog.js';
import { toast } from '../ui/toast.js';
import { $, delegate, html, mount, queryParam } from '../utils/dom.js';
import { fmtDate, rs, slug } from '../utils/format.js';

const POLL_MS = 15000;
const STEPS = [
  { status: 'Pending', label: 'Order placed', icon: 'fa-receipt' },
  { status: 'Preparing', label: 'Preparing', icon: 'fa-fire-burner' },
  { status: 'On the way', label: 'On the way', icon: 'fa-motorcycle' },
  { status: 'Delivered', label: 'Delivered', icon: 'fa-circle-check' },
];

let orders = [];
let signature = '';
const highlightId = Number(queryParam('order')) || null;

function tracker(order) {
  if (order.status === 'Cancelled') return html`<div class="track-cancel"><i class="fas fa-ban"></i> This order was cancelled.</div>`;
  const current = STEPS.findIndex((s) => s.status === order.status);
  const at = (status) => order.history.find((h) => h.status === status)?.at;
  return html`<div class="tracker" style="--p:${current / (STEPS.length - 1)}"><div class="fill"></div>
    ${STEPS.map((s, i) => html`<div class="track-step ${i < current ? 'done' : i === current ? 'now' : ''}">
      <div class="dot"><i class="fas ${i < current ? 'fa-check' : s.icon}"></i></div><b>${s.label}</b><small>${at(s.status) ? fmtDate(at(s.status)).split(', ')[1] : ''}</small></div>`)}</div>`;
}

function orderCard(order, index) {
  const delivered = order.status === 'Delivered';
  return html`
    <article class="order-card${order.id === highlightId ? ' highlight' : ''}" data-order="${order.id}" style="--i:${index}">
      <div class="order-top">
        <div><h3>Order #TB-${order.id}</h3><small>${fmtDate(order.created_at)} &middot; ${order.payment_method}</small>
          <div class="order-address"><i class="fas fa-location-dot"></i> ${order.address}</div></div>
        <div style="text-align:right">
          <span class="status-badge st-${slug(order.status)}">${order.status}</span>
          ${order.eta_minutes ? html`<div class="eta mt-1"><i class="far fa-clock"></i> Arriving in ~${order.eta_minutes} min</div>` : ''}
        </div>
      </div>
      ${tracker(order)}
      <div class="order-items">
        ${order.items.map((it) => html`
          <div class="order-line"><div class="thumb">${foodImage(it.image_url, it.name)}</div>
            <div class="name">${it.name}<small>${it.quantity} x ${rs(it.price)}</small></div>
            <b>${rs(it.price * it.quantity)}</b>
            ${delivered && it.food_id ? html`<button class="btn btn-outline btn-sm" data-action="review" data-food="${it.food_id}" data-name="${it.name}">${it.reviewed ? '★ Edit review' : '☆ Rate'}</button>` : ''}
          </div>`)}
      </div>
      <div class="order-foot">
        <div class="muted" style="font-size:.84rem">
          Subtotal ${rs(order.subtotal)}${order.discount ? ` · Discount -${rs(order.discount)}` : ''} · Delivery ${order.delivery_fee ? rs(order.delivery_fee) : 'Free'}
          <div class="total">${rs(order.total)}</div></div>
        <div class="acts">
          ${order.can_cancel ? html`<button class="btn btn-outline btn-sm" data-action="cancel"><i class="fas fa-ban"></i> Cancel order</button>` : ''}
          <button class="btn btn-sm" data-action="reorder"><i class="fas fa-rotate-right"></i> Order again</button>
        </div>
      </div>
    </article>`;
}

function render() {
  if (!orders.length) {
    mount($('#orderList'), html`<div class="empty-state"><span class="emoji">🧾</span><h4>No orders yet</h4><p>When you place an order, you can track it here live.</p><a href="menu.html" class="btn tb-btn-primary">Browse the menu</a></div>`);
    return;
  }
  mount($('#orderList'), html`<div class="order-list">${orders.map(orderCard)}</div>`);
}

async function load({ quiet = false } = {}) {
  try {
    const { orders: fresh } = await api.myOrders();
    const next = JSON.stringify(fresh.map((o) => [o.id, o.status, o.items.map((i) => i.reviewed)]));
    if (next !== signature) {
      const changed = quiet && signature && fresh.some((o) => orders.find((p) => p.id === o.id)?.status !== o.status);
      orders = fresh;
      signature = next;
      render();
      if (changed) toast('Your order status was updated');
    }
  } catch (error) {
    if (!quiet) mount($('#orderList'), html`<div class="notice error"><i class="fas fa-circle-exclamation"></i> ${error.message}</div>`);
  }
}

async function reorder(order) {
  await catalog.load().catch(() => null);
  let added = 0;
  order.items.forEach((item) => {
    const food = catalog.byId(item.food_id);
    if (food && food.status !== 'Sold Out') { cart.add(cartLineFor(food), item.quantity); added += 1; }
  });
  if (added) { toast(`${added} item${added > 1 ? 's' : ''} added to your cart (without extras)`); setTimeout(() => { location.href = 'cart.html'; }, 700); }
  else toast('Those dishes are no longer available', 'error');
}

async function main() {
  if (!requireLogin()) return;
  await mountLayout({ active: 'orders', footer: false });
  await load();
  setInterval(() => !document.hidden && load({ quiet: true }), POLL_MS);
  $('.highlight')?.scrollIntoView({ block: 'center' });

  delegate($('#orderList'), 'click', '[data-action]', async (event, el) => {
    const order = orders.find((o) => o.id === Number(el.closest('[data-order]').dataset.order));
    const action = el.dataset.action;
    if (action === 'reorder') reorder(order);
    if (action === 'cancel') {
      const sure = await confirmDialog({ title: `Cancel order #TB-${order.id}?`, text: 'The kitchen has not started yet, so you can still cancel.', confirmLabel: 'Yes, cancel', danger: true });
      if (!sure) return;
      try { await api.cancelOrder(order.id); toast('Order cancelled'); signature = ''; load(); } catch (error) { toast(error.message, 'error'); }
    }
    if (action === 'review') {
      let existing = null;
      try { existing = (await api.reviews(el.dataset.food)).my_review; } catch { /* write a fresh review */ }
      openReviewDialog({ foodId: el.dataset.food, foodName: el.dataset.name, existing, onSaved: () => { signature = ''; load(); } });
    }
  });
}

main();
