import { catalog } from '../state/catalog.js';
import { foodCard, foodGrid, bindFoodCards } from '../ui/foodCard.js';
import { foodImage } from '../ui/images.js';
import { mountLayout } from '../ui/layout.js';
import { initCountUp } from '../ui/reveal.js';
import { initPromoCarousel } from '../ui/carousel.js';
import { $, debounce, html, mount } from '../utils/dom.js';

function renderStats(foods, categories, config) {
  const kitchens = new Set(foods.map((f) => f.restaurant)).size;
  const stats = [[foods.length, 'Dishes on the menu', '+'], [kitchens, 'Partner kitchens', '+'], [categories.length, 'Food categories', ''], [config.delivery.free_over, 'Free delivery above', '', 'Rs. ']];
  mount($('#stats'), html`${stats.map(([value, label, suffix, prefix = '']) => html`<div><strong data-count="${value}" data-suffix="${suffix}" data-prefix="${prefix}">0</strong><span>${label}</span></div>`)}`);
  initCountUp($('#stats'));
}

function renderTiles(foods, categories) {
  mount($('#categoryTiles'), html`${categories.map((c, i) => {
    const sample = foods.find((f) => f.category === c.name);
    return html`<a href="menu.html?type=${c.key}" class="tb-category-tile reveal" style="--d:${i * 70}ms">
      ${foodImage(sample?.image_url, c.title, { category: c.name, name: sample?.name })}<span class="tb-tile-overlay"></span>
      <div><small>${c.tagline}</small><h3>${c.title}</h3><span class="tb-tile-link">Explore <i class="fas fa-arrow-right"></i></span></div></a>`;
  })}`);
}

function sectionHtml(category, foods, index) {
  const heading = html`
    <div class="tb-section-heading reveal"><div><span class="tb-kicker">${category.name.toUpperCase()} COLLECTION</span><h2>${category.title}</h2><p>${category.tagline}</p></div>
      <a href="menu.html?type=${category.key}" class="tb-view-all">View all <i class="fas fa-arrow-right"></i></a></div>`;
  return html`<section id="${category.key}" class="container tb-menu-section ${index % 2 ? 'tb-section-tint' : ''}">${heading}${foodGrid(foods.slice(0, 4))}</section>`;
}

function renderSections(foods, categories) {
  const trending = [...foods].filter((f) => f.status !== 'Sold Out').sort((a, b) => b.sold - a.sold || (b.tag === 'Bestseller') - (a.tag === 'Bestseller')).slice(0, 4);
  mount($('#sections'), html`
    <section id="trending" class="container tb-menu-section">
      <div class="tb-section-heading reveal"><div><span class="tb-kicker">FAN FAVOURITES</span><h2>Trending right now</h2><p>The dishes everyone is ordering</p></div></div>
      ${foodGrid(trending)}
    </section>
    ${categories.map((c, i) => html`
      ${i === 3 ? html`<section class="container tb-promo-wrap"><div class="promo reveal" id="promo"></div></section>` : ''}
      ${sectionHtml(c, foods.filter((f) => f.category === c.name), i)}`)}`);
  const promo = $('#promo');
  if (promo) initPromoCarousel(promo);
}

function setupSearch(foods) {
  const input = $('#searchInput');
  const clear = $('#searchClear');
  const results = $('#searchResults');
  const browse = [$('#categoryTiles'), $('#sections')];

  const run = () => {
    const term = input.value.trim().toLowerCase();
    clear.hidden = !term;
    browse.forEach((el) => { el.hidden = Boolean(term); });
    results.hidden = !term;
    if (!term) return;
    const found = foods.filter((f) => `${f.name} ${f.restaurant} ${f.category} ${f.description}`.toLowerCase().includes(term));
    mount(results, html`
      <section class="container tb-menu-section"><div class="tb-section-heading"><div><span class="tb-kicker">SEARCH RESULTS</span><h2>Results for “${input.value.trim()}”</h2></div><span class="tb-result-count">${found.length} items found</span></div>
        ${found.length ? foodGrid(found) : html`<div class="empty-state"><span class="emoji">🔍</span><h4>No dishes found</h4><p>Try another search, like “burger” or “biryani”.</p></div>`}</section>`);
  };
  input.addEventListener('input', debounce(run, 150));
  clear.addEventListener('click', () => { input.value = ''; run(); input.focus(); });
}

async function main() {
  await mountLayout({ active: 'home' });
  const { foods, config } = await catalog.load().catch(() => ({ foods: [], config: { categories: [] } }));
  if (!foods.length) {
    mount($('#sections'), html`<div class="container"><div class="notice error"><i class="fas fa-circle-exclamation"></i> The menu could not be loaded. Make sure the backend is running (<code>python app.py</code>) and refresh.</div></div>`);
    return;
  }
  renderStats(foods, config.categories, config);
  renderTiles(foods, config.categories);
  renderSections(foods, config.categories);
  setupSearch(foods);
  bindFoodCards(document.body);
}

main();
