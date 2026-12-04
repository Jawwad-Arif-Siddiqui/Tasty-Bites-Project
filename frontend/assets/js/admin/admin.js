import { api } from '../api.js';
import { STORAGE_KEYS } from '../config.js';
import { auth } from '../state/auth.js';
import { initImageStates } from '../ui/images.js';
import { toast } from '../ui/toast.js';
import { $, $$, delegate, html, mount } from '../utils/dom.js';
import { initials, timeAgo } from '../utils/format.js';
import { renderCustomers } from './customers.js';
import { renderInventory } from './inventory.js';
import { renderMenu } from './menu.js';
import { renderOrders } from './orders.js';
import { renderOverview } from './overview.js';
import { renderReports } from './reports.js';
import { renderReviews } from './reviews.js';
import { ctx } from './shared.js';

const POLL_MS = 20000;

const TABS = [
  { id: 'overview', icon: 'fa-chart-pie', label: 'Overview', render: renderOverview },
  { id: 'orders', icon: 'fa-receipt', label: 'Orders', render: renderOrders },
  { id: 'menu', icon: 'fa-utensils', label: 'Menu items', render: renderMenu },
  { id: 'inventory', icon: 'fa-boxes-stacked', label: 'Inventory', render: renderInventory },
  { id: 'reports', icon: 'fa-chart-column', label: 'Sales reports', render: renderReports },
  { id: 'reviews', icon: 'fa-star', label: 'Reviews', render: renderReviews },
  { id: 'customers', icon: 'fa-users', label: 'Customers', render: renderCustomers },
];

let currentTab = sessionStorage.getItem(STORAGE_KEYS.adminTab) || 'overview';
let knownMaxOrder = null;
let lastUpdated = null;
let menuView = null;

// ------------------------------------------------------------------- login
function showLogin(message = '') {
  $('#adminApp').hidden = true;
  $('#adminLogin').hidden = false;
  const box = $('#loginError');
  box.textContent = message;
  box.hidden = !message;
}

function setupLogin() {
  $('#loginForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('#loginBtn');
    const label = button.innerHTML;
    button.disabled = true;
    button.innerHTML = '<span class="spinner"></span> Signing in...';
    try {
      const result = await api.login(Object.fromEntries(new FormData(event.target)));
      if (result.user.role !== 'admin') throw new Error('This account is not an administrator.');
      auth.set({ token: result.token, user: result.user });
      start();
    } catch (error) {
      showLogin(error.message);
    } finally {
      button.disabled = false;
      button.innerHTML = label;
    }
  });
  $('#togglePw').addEventListener('click', () => {
    const input = $('#loginPassword');
    input.type = input.type === 'password' ? 'text' : 'password';
  });
}

// ------------------------------------------------------------------- shell
async function refreshBadges({ notify = false } = {}) {
  try {
    const { orders } = await api.admin.orders();
    const pending = orders.filter((o) => o.status === 'Pending').length;
    const badge = $('#pendingBadge');
    badge.textContent = pending;
    badge.hidden = pending === 0;
    const max = orders.reduce((m, o) => Math.max(m, o.id), 0);
    if (notify && knownMaxOrder !== null && max > knownMaxOrder) {
      const fresh = orders.filter((o) => o.id > knownMaxOrder);
      toast(fresh.length === 1 ? `New order #TB-${fresh[0].id} from ${fresh[0].customer.name}` : `${fresh.length} new orders received`);
      if (currentTab === 'orders' || currentTab === 'overview') openTab(currentTab, { silent: true });
    }
    knownMaxOrder = max;
    lastUpdated = new Date().toISOString();
    $('#liveDot').classList.remove('off');
    $('#liveText').textContent = 'System online';
    $('#updated').textContent = `Updated ${timeAgo(lastUpdated)}`;
  } catch (error) {
    if (error.status === 401 || error.status === 403) return showLogin('Your session ended. Please sign in again.');
    $('#liveDot').classList.add('off');
    $('#liveText').textContent = 'Backend offline';
  }
}

async function openTab(id, { silent = false } = {}) {
  const tab = TABS.find((t) => t.id === id) || TABS[0];
  currentTab = tab.id;
  sessionStorage.setItem(STORAGE_KEYS.adminTab, tab.id);
  $$('.adm-nav[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab.id));
  $('#pageTitle').textContent = tab.label;
  $('#adminSidebar').classList.remove('open');
  $('#adminScrim').classList.remove('open');
  const content = $('#adminContent');
  if (!silent) window.scrollTo({ top: 0 });
  // every screen gets its own container so event listeners from one tab never leak into another
  const view = document.createElement('div');
  view.className = 'adm-enter';
  content.replaceChildren(view);
  menuView = null;
  const result = await tab.render(view);
  if (tab.id === 'menu') menuView = result;
}

function openAddDish() {
  if (currentTab === 'menu' && menuView) return menuView.add();
  openTab('menu').then(() => menuView?.add());
}

async function start() {
  if (!auth.isLoggedIn() || !auth.isAdmin()) return showLogin(auth.isLoggedIn() ? 'This account is not an administrator.' : '');
  $('#adminLogin').hidden = true;
  $('#adminApp').hidden = false;
  const user = auth.user();
  $('#adminUser').textContent = `${user.first_name} ${user.last_name}`.trim();
  $('#adminAvatar').textContent = initials(`${user.first_name} ${user.last_name}`);

  try { ctx.config = (await api.config()); ctx.foods = (await api.admin.foods()).foods; } catch (error) { return showLogin(error.message); }
  ctx.go = (target) => { if (target === 'menu-add') openAddDish(); else openTab(target); };
  ctx.refreshBadges = () => refreshBadges();

  await refreshBadges();
  await openTab(currentTab);
}

function init() {
  initImageStates();
  mount($('#adminNav'), html`${TABS.map((t) => html`<button class="adm-nav" data-tab="${t.id}"><i class="fas ${t.icon}"></i>${t.label}${t.id === 'orders' ? html`<em id="pendingBadge" hidden>0</em>` : ''}</button>`)}
    <button class="adm-nav add" data-action="add-dish"><i class="fas fa-circle-plus"></i>Add menu item</button>`);

  delegate($('#adminNav'), 'click', '[data-tab]', (e, el) => openTab(el.dataset.tab));
  delegate($('#adminNav'), 'click', '[data-action="add-dish"]', openAddDish);
  $('#addDishTop').addEventListener('click', openAddDish);
  $('#refreshBtn').addEventListener('click', async (event) => {
    event.currentTarget.classList.add('spin');
    await Promise.all([refreshBadges(), openTab(currentTab, { silent: true })]);
    event.currentTarget.classList.remove('spin');
  });
  $('#burger').addEventListener('click', () => { $('#adminSidebar').classList.add('open'); $('#adminScrim').classList.add('open'); });
  $('#adminScrim').addEventListener('click', () => { $('#adminSidebar').classList.remove('open'); $('#adminScrim').classList.remove('open'); });
  $('#adminLogout').addEventListener('click', () => { auth.clear(); showLogin(); });

  setupLogin();
  setInterval(() => !document.hidden && auth.isLoggedIn() && refreshBadges({ notify: true }), POLL_MS);
  start();
}

init();
