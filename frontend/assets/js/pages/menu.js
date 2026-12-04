import { catalog } from '../state/catalog.js';
import { bindFoodCards, foodGrid } from '../ui/foodCard.js';
import { mountLayout } from '../ui/layout.js';
import { $, debounce, html, mount } from '../utils/dom.js';

const SORTS = {
  popular: { label: 'Most popular', compare: (a, b) => b.sold - a.sold || a.id - b.id },
  rating: { label: 'Top rated', compare: (a, b) => (b.rating || 0) - (a.rating || 0) || b.review_count - a.review_count },
  price_asc: { label: 'Price: low to high', compare: (a, b) => a.price - b.price },
  price_desc: { label: 'Price: high to low', compare: (a, b) => b.price - a.price },
};

const params = new URLSearchParams(location.search);
const state = { type: params.get('type') || '', q: params.get('q') || '', sort: 'popular', veg: false };

function syncUrl() {
  const next = new URLSearchParams();
  if (state.type) next.set('type', state.type);
  if (state.q) next.set('q', state.q);
  history.replaceState(null, '', next.toString() ? `?${next}` : location.pathname);
}

function render() {
  const categories = catalog.categories();
  const active = categories.find((c) => c.key === state.type);
  const term = state.q.trim().toLowerCase();
  const visible = catalog.foods().filter((f) =>
    (!active || f.category === active.name) && (!state.veg || f.is_veg)
    && (!term || `${f.name} ${f.restaurant} ${f.category} ${f.description}`.toLowerCase().includes(term)));

  mount($('#catHeader'), html`<div class="container"><span class="cat-emoji">${active ? active.emoji : '🍽️'}</span>
    <h1>${active ? active.title : 'All menu items'}</h1><p>${active ? active.tagline : 'Best food from top restaurants'}</p></div>`);

  mount($('#catPills'), html`<a href="menu.html" data-type="" class="${active ? '' : 'active'}">All</a>${categories.map((c) => html`<a href="menu.html?type=${c.key}" data-type="${c.key}" class="${active?.key === c.key ? 'active' : ''}">${c.emoji} ${c.name}</a>`)}`);
  $('#resultCount').textContent = `${visible.length} items`;

  const groups = (active ? [active] : categories).map((c) => ({ c, items: visible.filter((f) => f.category === c.name).sort(SORTS[state.sort].compare) })).filter((g) => g.items.length);
  mount($('#menuGroups'), groups.length ? html`${groups.map(({ c, items }) => html`
    <section class="mb-3">${active ? '' : html`<h3 class="cat-group-title reveal">${c.emoji} ${c.name}</h3>`}${foodGrid(items)}</section>`)}`
    : html`<div class="empty-state"><span class="emoji">🔍</span><h4>No dishes match</h4><p>Try a different search or clear the filters.</p><a class="btn tb-btn-primary" href="menu.html">Clear filters</a></div>`);
  document.title = `${active ? active.title : 'Menu'} | Tasty Bites`;
}

async function main() {
  await mountLayout({ active: 'menu' });
  await catalog.load().catch(() => null);
  if (!catalog.foods().length) {
    mount($('#menuGroups'), html`<div class="notice error"><i class="fas fa-circle-exclamation"></i> The menu could not be loaded. Is the backend running?</div>`);
    return;
  }
  $('#menuSearch').value = state.q;
  mount($('#sortSelect'), html`${Object.entries(SORTS).map(([key, s]) => html`<option value="${key}">${s.label}</option>`)}`);

  $('#menuSearch').addEventListener('input', debounce((e) => { state.q = e.target.value; syncUrl(); render(); }, 150));
  $('#sortSelect').addEventListener('change', (e) => { state.sort = e.target.value; render(); });
  $('#vegOnly').addEventListener('change', (e) => { state.veg = e.target.checked; render(); });
  $('#catPills').addEventListener('click', (event) => {
    const link = event.target.closest('a[data-type]');
    if (!link) return;
    event.preventDefault();
    state.type = link.dataset.type;
    syncUrl();
    render();
  });
  render();
  bindFoodCards(document.body);
}

main();
