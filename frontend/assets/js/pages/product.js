import { api } from '../api.js';
import { cart } from '../state/cart.js';
import { catalog } from '../state/catalog.js';
import { bindFoodCards, cartLineFor, foodGrid } from '../ui/foodCard.js';
import { foodImage } from '../ui/images.js';
import { mountLayout } from '../ui/layout.js';
import { openReviewDialog } from '../ui/reviewDialog.js';
import { toast } from '../ui/toast.js';
import { $, delegate, html, mount, queryParam } from '../utils/dom.js';
import { fmtDate, initials, plural, rs, stars } from '../utils/format.js';

const state = { food: null, selected: new Set(), qty: 1 };

const addonList = () => catalog.config().addons[state.food.category] || [];
const unitPrice = () => state.food.price + addonList().filter((a) => state.selected.has(a.id)).reduce((sum, a) => sum + a.price, 0);

function renderBuyBar() {
  const soldOut = state.food.status === 'Sold Out';
  mount($('#buyBar'), html`
    <div class="qty-stepper"><button type="button" data-action="dec" aria-label="Decrease quantity"><i class="fas fa-minus"></i></button><span>${state.qty}</span><button type="button" data-action="inc" aria-label="Increase quantity"><i class="fas fa-plus"></i></button></div>
    <button type="button" class="btn tb-btn-primary buy-btn" data-action="add" ${soldOut ? 'disabled' : ''}>${soldOut ? 'Currently sold out' : html`Add to cart &middot; ${rs(unitPrice() * state.qty)}`}</button>`);
}

function renderProduct() {
  const f = state.food;
  const category = catalog.category(f.category);
  const addons = addonList();
  document.title = `${f.name} | Tasty Bites`;
  mount($('#product'), html`
    <nav class="crumbs" aria-label="Breadcrumb"><a href="index.html">Home</a><i class="fas fa-chevron-right"></i><a href="menu.html?type=${category?.key || ''}">${f.category}</a><i class="fas fa-chevron-right"></i><span>${f.name}</span></nav>
    <div class="split-even">
      <div class="product-media">${foodImage(f.image_url, f.name, { category: f.category, className: 'product-img' })}${f.tag ? html`<span class="food-tag tag-bestseller product-tag">${f.tag}</span>` : ''}</div>
      <div class="product-info">
        <div class="mb-2"><span class="badge-cat">${f.category}</span><span class="badge-rest"><i class="fas fa-store"></i> ${f.restaurant}</span>${f.is_veg ? html`<span class="badge-cat" style="background:#dcfce7;color:#15803d"><i class="fas fa-leaf"></i> Vegetarian</span>` : ''}</div>
        <h1 class="product-title">${f.name}</h1>
        <div class="product-rating">${f.rating ? html`${stars(f.rating)} <b>${f.rating.toFixed(1)}</b> <span>(${plural(f.review_count, 'review')})</span>` : html`<span>No reviews yet</span>`}</div>
        <h2 class="product-price">${rs(f.price)}</h2>
        <p class="product-desc">${f.description || 'Freshly prepared and delivered hot.'}</p>
        <div class="product-facts">
          <div><i class="far fa-clock"></i><b>${f.delivery_time}</b><small>Delivery time</small></div>
          <div><i class="fas fa-pepper-hot"></i><b>${f.spice_level ? '🌶️'.repeat(f.spice_level) : 'Not spicy'}</b><small>Spice level</small></div>
          <div><i class="${f.status === 'Limited' ? 'fas fa-fire' : 'fas fa-circle-check'}"></i><b>${f.status === 'Limited' ? `Only ${f.stock_left} left` : f.status}</b><small>Availability</small></div>
        </div>
        ${addons.length ? html`<h5 class="extras-title"><i class="fas fa-circle-plus"></i> Make it a meal</h5>
          <div id="addons">${addons.map((a) => html`<label class="addon-box" data-addon="${a.id}"><div><input type="checkbox"><span class="fw-bold">${a.label}</span></div><span class="addon-price">${a.price ? `+ ${rs(a.price)}` : 'Free'}</span></label>`)}</div>` : ''}
        <div class="buy-bar" id="buyBar"></div>
      </div>
    </div>
    <section class="reviews" id="reviews"></section>
    <section class="related" id="related"></section>`);
  renderBuyBar();

  delegate($('#product'), 'change', '[data-addon] input', (event, input) => {
    const label = input.closest('[data-addon]');
    label.classList.toggle('on', input.checked);
    if (input.checked) state.selected.add(label.dataset.addon); else state.selected.delete(label.dataset.addon);
    renderBuyBar();
  });
  delegate($('#product'), 'click', '#buyBar [data-action]', (event, button) => {
    const action = button.dataset.action;
    if (action === 'inc') state.qty = Math.min(catalog.config().max_qty, state.qty + 1);
    if (action === 'dec') state.qty = Math.max(1, state.qty - 1);
    if (action === 'add') {
      const chosen = addonList().filter((a) => state.selected.has(a.id));
      const name = f.name + (chosen.length ? ` (w/ ${chosen.map((a) => a.label).join(', ')})` : '');
      cart.add(cartLineFor(f, { addons: chosen.map((a) => a.id), unitPrice: unitPrice(), name }), state.qty);
      toast(`${name} added to cart`);
    }
    renderBuyBar();
  });
}

async function renderReviews() {
  const f = state.food;
  let data;
  try { data = await api.reviews(f.id); } catch { return; }
  const total = data.count || 1;
  const writeButton = data.can_review
    ? html`<button class="btn tb-btn-primary" data-action="review">${data.my_review ? 'Edit your review' : 'Write a review'}</button>`
    : html`<span class="muted" style="font-size:.85rem">${data.reason}</span>`;

  mount($('#reviews'), html`
    <div class="tb-section-heading"><div><span class="tb-kicker">CUSTOMER REVIEWS</span><h2>What people say</h2></div>${writeButton}</div>
    ${data.count ? html`
      <div class="review-summary">
        <div class="big-rating"><strong>${data.average.toFixed(1)}</strong>${stars(data.average)}<small class="muted">${plural(data.count, 'review')}</small></div>
        <div>${[5, 4, 3, 2, 1].map((n) => html`<div class="bar-row"><span>${n} <i class="fas fa-star" style="color:#f5a524;font-size:.7rem"></i></span><div class="bar-track"><i style="width:${(data.distribution[n] / total) * 100}%"></i></div><span>${data.distribution[n]}</span></div>`)}</div>
      </div>
      <div class="review-list">${data.reviews.map((r) => html`
        <article class="review"><div class="review-head"><span class="user-avatar">${initials(r.author)}</span><div><b>${r.author}</b><br><small>${fmtDate(r.created_at, { time: false })}</small></div>${stars(r.rating)}<span class="verified"><i class="fas fa-circle-check"></i> Verified order</span></div>
          ${r.comment ? html`<p>${r.comment}</p>` : ''}${r.admin_reply ? html`<div class="reply"><b>Tasty Bites replied:</b> ${r.admin_reply}</div>` : ''}</article>`)}</div>`
      : html`<div class="empty-state" style="padding:36px"><span class="emoji">⭐</span><h4>No reviews yet</h4><p>Be the first to review this dish after your order arrives.</p></div>`}`);

  $('#reviews [data-action="review"]')?.addEventListener('click', () => openReviewDialog({
    foodId: f.id, foodName: f.name, existing: data.my_review,
    onSaved: async () => { catalog.setFoods(await api.refreshFoods()); renderReviews(); },
  }));
}

function renderRelated() {
  const related = catalog.foods().filter((f) => f.category === state.food.category && f.id !== state.food.id).slice(0, 4);
  if (!related.length) return;
  mount($('#related'), html`<div class="tb-section-heading reveal"><div><span class="tb-kicker">YOU MAY ALSO LIKE</span><h2>More from ${state.food.category}</h2></div></div>${foodGrid(related)}`);
}

async function main() {
  await mountLayout({ active: 'menu' });
  await catalog.load().catch(() => null);
  state.food = catalog.byId(queryParam('id'));
  if (!state.food) {
    mount($('#product'), html`<div class="empty-state"><span class="emoji">🍽️</span><h4>Dish not found</h4><p>This item may have been removed from the menu.</p><a href="menu.html" class="btn tb-btn-primary">Back to menu</a></div>`);
    return;
  }
  renderProduct();
  renderRelated();
  bindFoodCards($('#related'));
  renderReviews();
}

main();
