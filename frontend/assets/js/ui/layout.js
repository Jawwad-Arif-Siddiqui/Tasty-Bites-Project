import { auth } from '../state/auth.js';
import { cart } from '../state/cart.js';
import { catalog } from '../state/catalog.js';
import { $, delegate, html, mount } from '../utils/dom.js';
import { initials, rs } from '../utils/format.js';
import { foodImage, initImageStates } from './images.js';
import { initReveal } from './reveal.js';
import { initChatbot } from '../components/chatbot.js';
import { chefHat } from './icons.js';

const NAV = [
  { id: 'home', href: 'index.html', label: 'Home' },
  { id: 'menu', href: 'menu.html', label: 'Menu' },
  { id: 'orders', href: 'orders.html', label: 'My Orders' },
];

function headerHtml(active) {
  const user = auth.user();
  const categories = catalog.categories();
  return html`
    <div class="container nav-inner">
      <a href="index.html" class="brand"><i class="fas fa-utensils"></i> Tasty Bites</a>
      <nav class="nav-links" id="navLinks" aria-label="Main">
        ${NAV.map((n) => html`<a href="${n.href}" class="${n.id === active ? 'active' : ''}">${n.label}</a>`)}
        <div class="nav-drop">
          <button type="button" aria-haspopup="true">Categories <i class="fas fa-chevron-down" style="font-size:.65rem"></i></button>
          <div class="nav-drop-menu">${categories.map((c) => html`<a href="menu.html?type=${c.key}">${c.emoji} ${c.name}</a>`)}</div>
        </div>
      </nav>
      <div class="nav-actions">
        <button type="button" class="nav-ai" data-action="open-chat">${chefHat(20)}<span>Ask AI</span></button>
        <button type="button" class="nav-cart-btn" data-action="open-cart" aria-label="Open cart"><i class="fas fa-basket-shopping"></i><span class="label">Cart</span><span class="nav-cart-count" id="cartCount">0</span></button>
        ${user ? html`
          <div class="user-menu" id="userMenu">
            <button type="button" class="user-chip" data-action="toggle-user" aria-haspopup="true"><span class="user-avatar">${initials(`${user.first_name} ${user.last_name}`)}</span><span class="name">${user.first_name}</span><i class="fas fa-chevron-down" style="font-size:.6rem"></i></button>
            <div class="user-dropdown">
              <small>${user.email}</small>
              <a href="profile.html"><i class="far fa-user"></i> My profile</a>
              <a href="orders.html"><i class="fas fa-receipt"></i> My orders</a>
              ${user.role === 'admin' ? html`<a href="admin.html"><i class="fas fa-gauge-high"></i> Admin panel</a>` : ''}
              <button type="button" data-action="logout"><i class="fas fa-arrow-right-from-bracket"></i> Log out</button>
            </div>
          </div>` : html`<a href="login.html" class="nav-login">Log in</a>`}
        <button type="button" class="nav-toggle" data-action="toggle-nav" aria-label="Menu" aria-controls="navLinks"><i class="fas fa-bars"></i></button>
      </div>
    </div>`;
}

function footerHtml() {
  return html`
    <div class="container">
      <div class="footer-grid">
        <div>
          <a href="index.html" class="brand"><i class="fas fa-utensils"></i> Tasty Bites</a>
          <p>Discover the food you love, from the places you trust. Freshly prepared and delivered to your door.</p>
        </div>
        <div><h6>Explore</h6><ul>${catalog.categories().map((c) => html`<li><a class="footer-link" href="menu.html?type=${c.key}">${c.emoji} ${c.name}</a></li>`)}</ul></div>
        <div><h6>My account</h6><ul>
          <li><a class="footer-link" href="orders.html">Track my order</a></li>
          <li><a class="footer-link" href="profile.html">Profile</a></li>
          <li><a class="footer-link" href="cart.html">Cart</a></li></ul></div>
      </div>
      <div class="footer-bottom"><span>&copy; ${new Date().getFullYear()} Tasty Bites. All rights reserved.</span><span>Karachi, Pakistan</span></div>
    </div>`;
}

function mobileNavHtml(active) {
  const link = (id, href, icon, label, extra = '') => html`<a href="${href}" class="${id === active ? 'active' : ''}"><i class="${icon}"></i>${label}${extra}</a>`;
  return html`
    ${link('home', 'index.html', 'fas fa-house', 'Home')}
    ${link('menu', 'menu.html', 'fas fa-utensils', 'Menu')}
    ${link('cart', 'cart.html', 'fas fa-basket-shopping', 'Cart', html`<span class="badge" id="mobileCartCount" hidden>0</span>`)}
    ${link('orders', 'orders.html', 'fas fa-receipt', 'Orders')}
    ${link('profile', auth.isLoggedIn() ? 'profile.html' : 'login.html', 'far fa-user', 'Account')}`;
}

// ---------------------------------------------------------------- cart drawer
function freeShipBar(subtotal) {
  const { free_over: freeOver } = catalog.config().delivery;
  const left = Math.max(0, freeOver - subtotal);
  const percent = Math.min(100, Math.round((subtotal / freeOver) * 100));
  return html`<div class="freeship compact${left === 0 ? ' done' : ''}">
    <div class="freeship-text"><i class="fas fa-motorcycle"></i>${left === 0 ? html`<span><b>Yay!</b> You have free delivery</span>` : html`<span>Add <b>${rs(left)}</b> more for free delivery</span>`}</div>
    <div class="freeship-track"><div class="freeship-fill" style="width:${percent}%"></div></div></div>`;
}

function drawerHtml() {
  const lines = cart.lines();
  const body = lines.length === 0
    ? html`<div class="drawer-empty"><div class="empty-bag">🛍️</div><h6>Your cart is empty</h6><p>Hungry? Add something tasty from the menu.</p><a href="menu.html" class="btn tb-btn-primary">Browse menu</a></div>`
    : html`
      <div class="drawer-body">
        ${freeShipBar(cart.subtotal())}
        ${lines.map((l) => html`
          <div class="drawer-item" data-key="${l.key}">
            ${foodImage(l.image_url, l.name)}
            <div class="di-info">
              <b>${l.name}</b><span>${rs(l.unit_price * l.quantity)}</span>
              <div class="qty-stepper sm">
                <button type="button" data-action="dec" aria-label="Decrease quantity"><i class="fas fa-minus"></i></button>
                <span>${l.quantity}</span>
                <button type="button" data-action="inc" aria-label="Increase quantity"><i class="fas fa-plus"></i></button>
              </div>
            </div>
            <button type="button" class="di-remove" data-action="remove" aria-label="Remove ${l.name}"><i class="far fa-trash-can"></i></button>
          </div>`)}
      </div>
      <footer class="drawer-foot">
        <div class="flex between mb-2"><span class="muted">Subtotal</span><b>${rs(cart.subtotal())}</b></div>
        <a href="cart.html" class="btn tb-btn-primary btn-block">Checkout <i class="fas fa-arrow-right"></i></a>
      </footer>`;
  return html`
    <header class="drawer-head"><div><h5>Your cart</h5><small>${cart.count()} ${cart.count() === 1 ? 'item' : 'items'}</small></div>
      <button type="button" class="drawer-close" data-action="close-cart" aria-label="Close cart"><i class="fas fa-xmark"></i></button></header>
    ${body}`;
}

function setupDrawer() {
  const backdrop = document.createElement('div');
  backdrop.className = 'drawer-backdrop';
  const drawer = document.createElement('aside');
  drawer.className = 'cart-drawer';
  drawer.setAttribute('aria-label', 'Shopping cart');
  document.body.append(backdrop, drawer);

  const render = () => mount(drawer, drawerHtml());
  const open = () => { render(); backdrop.classList.add('open'); drawer.classList.add('open'); document.body.style.overflow = 'hidden'; };
  const close = () => { backdrop.classList.remove('open'); drawer.classList.remove('open'); document.body.style.overflow = ''; };

  backdrop.addEventListener('click', close);
  document.addEventListener('keydown', (e) => e.key === 'Escape' && close());
  delegate(drawer, 'click', '[data-action]', (event, el) => {
    const key = el.closest('[data-key]')?.dataset.key;
    const line = cart.lines().find((l) => l.key === key);
    const action = el.dataset.action;
    if (action === 'close-cart') close();
    if (action === 'inc' && line) cart.setQuantity(key, line.quantity + 1);
    if (action === 'dec' && line) cart.setQuantity(key, line.quantity - 1);
    if (action === 'remove') cart.remove(key);
  });
  cart.onChange(() => drawer.classList.contains('open') && render());
  return { open, close };
}

// --------------------------------------------------------------------- mount
export async function mountLayout({ active = '', footer = true, chat = true } = {}) {
  initImageStates();
  try { await catalog.load(); } catch { /* the page itself shows a friendly error */ }

  const header = document.createElement('header');
  header.className = 'site-header';
  document.body.prepend(header);
  mount(header, headerHtml(active));

  if (footer) {
    const el = $('#site-footer') || document.body.appendChild(document.createElement('footer'));
    el.className = 'site-footer';
    mount(el, footerHtml());
  }
  const mobile = document.createElement('nav');
  mobile.className = 'mobile-nav';
  mobile.setAttribute('aria-label', 'Quick navigation');
  document.body.append(mobile);
  mount(mobile, mobileNavHtml(active));
  if (!footer) document.body.append(Object.assign(document.createElement('div'), { className: 'mobile-nav-spacer' }));

  const drawer = setupDrawer();
  const chatbot = chat ? initChatbot() : null;

  const badge = $('#cartCount');
  const mobileBadge = $('#mobileCartCount');
  const updateBadge = (event) => {
    const count = cart.count();
    badge.textContent = count;
    badge.classList.toggle('has-items', count > 0);
    if (mobileBadge) { mobileBadge.textContent = count; mobileBadge.hidden = count === 0; }
    if (event === 'add') { badge.classList.remove('bump'); void badge.offsetWidth; badge.classList.add('bump'); }
  };
  updateBadge();
  cart.onChange(updateBadge);

  window.addEventListener('scroll', () => header.classList.toggle('scrolled', window.scrollY > 12), { passive: true });

  delegate(header, 'click', '[data-action]', (event, el) => {
    const action = el.dataset.action;
    if (action === 'open-cart') drawer.open();
    if (action === 'open-chat') chatbot?.open();
    if (action === 'toggle-nav') $('#navLinks').classList.toggle('open');
    if (action === 'toggle-user') $('#userMenu').classList.toggle('open');
    if (action === 'logout') { auth.clear(); location.href = 'index.html'; }
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('#userMenu')) $('#userMenu')?.classList.remove('open'); });

  initReveal();
  return { openCart: drawer.open, openChat: () => chatbot?.open() };
}

export { freeShipBar };
