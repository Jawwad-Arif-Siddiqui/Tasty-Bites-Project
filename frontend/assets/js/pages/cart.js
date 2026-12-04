import { api } from '../api.js';
import { auth } from '../state/auth.js';
import { cart } from '../state/cart.js';
import { catalog } from '../state/catalog.js';
import { openDialog } from '../ui/dialog.js';
import { foodImage } from '../ui/images.js';
import { freeShipBar, mountLayout } from '../ui/layout.js';
import { toast } from '../ui/toast.js';
import { $, debounce, delegate, html, mount } from '../utils/dom.js';
import { rs } from '../utils/format.js';

let quote = null;      // latest server-calculated totals
let quoteError = '';   // e.g. "Only 3 left of Cheese Cake"
let placing = false;

function emptyState() {
  mount($('#cartRoot'), html`<div class="cart-empty"><div class="empty-bag">🛒</div><h4>Your cart is empty</h4><p>Looks like you haven't added anything yet. Let's fix that!</p><a href="menu.html" class="btn tb-btn-primary">Browse the menu <i class="fas fa-arrow-right"></i></a></div>`);
}

function linesHtml() {
  return html`${cart.lines().map((l, i) => html`
    <div class="cart-item" data-key="${l.key}" style="--i:${i}">
      <div class="ci-img">${foodImage(l.image_url, l.name)}</div>
      <div class="ci-info"><h6>${l.name}</h6><span>${rs(l.unit_price)} each</span></div>
      <div class="qty-stepper"><button type="button" data-action="dec" aria-label="Decrease quantity"><i class="fas fa-minus"></i></button><span>${l.quantity}</span><button type="button" data-action="inc" aria-label="Increase quantity"><i class="fas fa-plus"></i></button></div>
      <div class="ci-total">${rs(l.unit_price * l.quantity)}</div>
      <button type="button" class="ci-remove" data-action="remove" aria-label="Remove ${l.name}"><i class="far fa-trash-can"></i></button>
    </div>`)}`;
}

function summaryHtml() {
  const user = auth.user();
  const promo = cart.promo();
  const q = quote;
  const shown = q || { subtotal: cart.subtotal(), discount: 0, delivery_fee: 0, total: cart.subtotal() };
  return html`
    <aside class="summary-card">
      <h5>Order summary</h5>
      ${freeShipBar(shown.subtotal - shown.discount)}
      ${quoteError ? html`<div class="notice error mb-2"><i class="fas fa-circle-exclamation"></i> ${quoteError}</div>` : ''}

      <label class="summary-label" for="address"><i class="fas fa-location-dot"></i> Delivery address</label>
      <textarea id="address" class="summary-input" rows="3" placeholder="House no., street, block, area...">${user?.address || ''}</textarea>
      <label class="summary-label" for="phone"><i class="fas fa-phone"></i> Phone number</label>
      <input id="phone" class="summary-input" type="tel" placeholder="03XX XXXXXXX" value="${user?.phone || ''}">
      <label class="summary-label" for="notes"><i class="far fa-note-sticky"></i> Note for the kitchen (optional)</label>
      <input id="notes" class="summary-input" maxlength="200" placeholder="No onions, extra spicy...">

      <label class="summary-label" for="promo"><i class="fas fa-ticket"></i> Promo code</label>
      ${promo && q?.promo_code ? html`<div class="promo-applied"><span><i class="fas fa-circle-check"></i> <b>${q.promo_code}</b> &middot; ${q.promo_label}</span><button type="button" data-action="remove-promo" aria-label="Remove promo code"><i class="fas fa-xmark"></i></button></div>`
        : html`<form class="promo-form" id="promoForm"><input id="promo" class="summary-input" placeholder="Try TASTY10 or FREESHIP" autocomplete="off"><button type="submit" class="btn-apply">Apply</button></form>`}

      <div class="sum-lines">
        <div><span>Subtotal</span><span>${rs(shown.subtotal)}</span></div>
        ${shown.discount > 0 ? html`<div class="disc"><span>Discount</span><span>- ${rs(shown.discount)}</span></div>` : ''}
        <div><span>Delivery fee</span>${shown.delivery_fee === 0 ? html`<span class="free">Free</span>` : html`<span>${rs(shown.delivery_fee)}</span>`}</div>
        <div class="grand"><span>Total</span><span>${rs(shown.total)}</span></div>
      </div>
      <button class="btn tb-btn-primary btn-block btn-lg" id="placeOrder" ${placing || quoteError || !q ? 'disabled' : ''}>${placing ? html`<span class="spinner"></span> Placing order...` : html`Confirm order <i class="fas fa-arrow-right"></i>`}</button>
      <p class="secure-note"><i class="fas fa-lock"></i> Cash on delivery &middot; Pay when your food arrives</p>
    </aside>`;
}

/** Keep what the customer typed while the summary re-renders. */
function renderSummary() {
  const keep = ['address', 'phone', 'notes'].map((id) => [id, $(`#${id}`)?.value]);
  mount($('#summary'), summaryHtml());
  keep.forEach(([id, value]) => { if (value !== undefined && $(`#${id}`)) $(`#${id}`).value = value; });
}

const refreshQuote = debounce(async () => {
  if (cart.isEmpty()) return;
  try {
    quote = (await api.quote(cart.toApiItems(), cart.promo())).quote;
    quoteError = '';
  } catch (error) {
    quote = null;
    quoteError = error.message;
    if (error.field === 'promo') { cart.setPromo(''); toast(error.message, 'error'); return; }
  }
  renderSummary();
}, 250);

function render() {
  if (cart.isEmpty()) return emptyState();
  if (!$('#cartList')) {
    mount($('#cartRoot'), html`<div class="split"><div><div class="cart-list" id="cartList"></div><button type="button" class="clear-cart" data-action="clear"><i class="far fa-trash-can"></i> Clear cart</button></div><div id="summary"></div></div>`);
  }
  mount($('#cartList'), linesHtml());
  renderSummary();
  refreshQuote();
}

async function placeOrder() {
  if (!auth.isLoggedIn()) {
    sessionStorage.setItem('tb_redirect', 'cart.html');
    toast('Please log in to place your order', 'error');
    setTimeout(() => { location.href = 'login.html'; }, 800);
    return;
  }
  placing = true;
  renderSummary();
  try {
    const { order } = await api.placeOrder({
      items: cart.toApiItems(), promo_code: cart.promo(),
      address: $('#address').value, phone: $('#phone').value, notes: $('#notes').value,
    });
    cart.clear();
    successDialog(order);
  } catch (error) {
    toast(error.message, 'error');
    if (error.status === 409) { quoteError = error.message; await api.refreshFoods(); }
  } finally {
    placing = false;
    if (!cart.isEmpty()) renderSummary();
  }
}

function successDialog(order) {
  openDialog({
    dismissible: false,
    label: 'Order placed',
    content: html`<div class="success-card" style="box-shadow:none;animation:none">
      <svg class="success-check" viewBox="0 0 52 52" aria-hidden="true"><circle class="sc-circle" cx="26" cy="26" r="24" fill="none"/><path class="sc-tick" fill="none" d="M14 27l8 8 16-17"/></svg>
      <h3>Order placed!</h3>
      <p>Thank you! Your order <b>#TB-${order.id}</b> (${rs(order.total)}) has been received and the kitchen is on it.</p>
      <a class="btn tb-btn-primary btn-block" href="orders.html?order=${order.id}">Track my order</a>
      <a class="btn-ghost" href="index.html">Order something else</a></div>`,
  });
  render();
}

async function main() {
  await mountLayout({ active: 'cart', footer: false });
  await catalog.load().catch(() => null);
  render();

  delegate($('#cartRoot'), 'click', '[data-action]', (event, el) => {
    const key = el.closest('[data-key]')?.dataset.key;
    const line = cart.lines().find((l) => l.key === key);
    const action = el.dataset.action;
    if (action === 'inc' && line) cart.setQuantity(key, line.quantity + 1);
    if (action === 'dec' && line) cart.setQuantity(key, line.quantity - 1);
    if (action === 'remove') cart.remove(key);
    if (action === 'clear') cart.clear();
    if (action === 'remove-promo') { cart.setPromo(''); quote = null; }
  });
  $('#cartRoot').addEventListener('submit', (event) => {
    if (event.target.id !== 'promoForm') return;
    event.preventDefault();
    const code = $('#promo').value.trim();
    if (code) { cart.setPromo(code); quote = null; }
  });
  $('#cartRoot').addEventListener('click', (event) => { if (event.target.closest('#placeOrder')) placeOrder(); });
  cart.onChange(() => { if (!document.querySelector('.dialog-backdrop')) render(); });
}

main();
