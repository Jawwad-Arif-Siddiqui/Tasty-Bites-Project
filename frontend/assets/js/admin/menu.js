import { api } from '../api.js';
import { confirmDialog } from '../ui/dialog.js';
import { foodImage } from '../ui/images.js';
import { toast } from '../ui/toast.js';
import { debounce, delegate, html, mount } from '../utils/dom.js';
import { rs, slug } from '../utils/format.js';
import { openFoodForm } from './foodForm.js';
import { categoryEmoji, ctx, emptyBlock, errorBlock, loadingBlock } from './shared.js';

const state = { foods: [], q: '', category: 'All', status: 'All', view: 'grid' };
const photoFailed = new Set(); // dish ids whose photo could not be loaded from the internet
let photoListener = null;

function visible() {
  const q = state.q.trim().toLowerCase();
  return state.foods.filter((f) => (state.category === 'All' || f.category === state.category)
    && (state.status === 'All' || (state.status === 'Photo' ? photoFailed.has(f.id) : f.status === state.status))
    && (!q || `${f.name} ${f.category} ${f.restaurant}`.toLowerCase().includes(q)));
}

function gridHtml(list) {
  return html`<div class="adm-food-grid">${list.map((f) => html`
    <article class="adm-food-card${f.status === 'Sold Out' ? ' soldout' : ''}${photoFailed.has(f.id) ? ' photo-missing' : ''}" data-id="${f.id}">
      <div class="afc-media">${foodImage(f.image_url, f.name, { category: f.category })}<span class="status-badge st-${slug(f.status)}">${f.status}</span>${f.tag ? html`<span class="afc-tag">${f.tag}</span>` : ''}</div>
      <div class="afc-body"><span class="afc-cat">${categoryEmoji(f.category)} ${f.category} · ${f.restaurant}</span><h5>${f.name}</h5>
        <div class="flex between"><div class="afc-price">${rs(f.price)}</div><small class="muted">${f.stock} in stock</small></div>
        <div class="afc-actions"><button class="adm-btn small" data-action="edit"><i class="fas fa-pen"></i> Edit</button>
          <button class="adm-icon-btn danger" data-action="delete" aria-label="Delete ${f.name}"><i class="fas fa-trash-can"></i></button></div></div>
    </article>`)}</div>`;
}

function tableHtml(list) {
  return html`<div class="adm-card flush"><div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>Item</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th><th class="r">Actions</th></tr></thead><tbody>
    ${list.map((f) => html`<tr data-id="${f.id}" class="${photoFailed.has(f.id) ? 'photo-missing' : ''}"><td><div class="adm-item-cell">${foodImage(f.image_url, f.name, { category: f.category })}<div><b>${f.name}</b><small>${f.restaurant}</small></div></div></td>
      <td>${categoryEmoji(f.category)} ${f.category}</td><td><b>${rs(f.price)}</b></td><td>${f.stock}</td><td><span class="status-badge st-${slug(f.status)}">${f.status}</span></td>
      <td class="r"><div class="adm-row-actions"><button class="adm-icon-btn" data-action="edit" aria-label="Edit ${f.name}"><i class="fas fa-pen"></i></button><button class="adm-icon-btn danger" data-action="delete" aria-label="Delete ${f.name}"><i class="fas fa-trash-can"></i></button></div></td></tr>`)}
  </tbody></table></div></div>`;
}

function updatePhotoNotice(root) {
  const notice = root.querySelector('#photoNotice');
  notice.hidden = photoFailed.size === 0;
  if (photoFailed.size) {
    mount(notice, html`<i class="fas fa-image"></i><div><b>${photoFailed.size} dish photo${photoFailed.size > 1 ? 's' : ''} could not be loaded</b> from the internet, so an illustration is shown instead.
      Click <b>Edit</b> on those dishes to upload your own photo. <button type="button" class="adm-link" data-show-photo-issues>Show them</button></div>`);
  }
}

function draw(root) {
  const count = (c) => (c === 'All' ? state.foods.length : state.foods.filter((f) => f.category === c).length);
  mount(root.querySelector('#menuPills'), html`${['All', ...ctx.config.categories.map((c) => c.name)].map((c) => html`<button class="${state.category === c ? 'on' : ''}" data-category="${c}">${c === 'All' ? 'All' : `${categoryEmoji(c)} ${c}`}<span>${count(c)}</span></button>`)}`);
  root.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === state.view));
  updatePhotoNotice(root);
  const list = visible();
  mount(root.querySelector('#menuList'), list.length ? (state.view === 'grid' ? gridHtml(list) : tableHtml(list))
    : emptyBlock(state.foods.length ? '🔍' : '🍽️', state.foods.length ? 'No items match your filters' : 'No menu items yet', state.foods.length ? 'Try a different search or clear the filters.' : 'Add your first dish to get started.'));
}

export async function renderMenu(root) {
  mount(root, html`
    <div class="adm-page-head"><div><h2>Menu items</h2><p>Add, edit and manage the dishes customers see.</p></div><button class="adm-btn primary" data-action="add"><i class="fas fa-plus"></i> Add menu item</button></div>
    <div class="adm-toolbar">
      <div class="adm-search"><i class="fas fa-magnifying-glass"></i><input id="menuSearch" placeholder="Search by name, category or kitchen..." aria-label="Search menu"></div>
      <select class="adm-select" id="menuStatus" aria-label="Filter by availability"><option value="All">All availability</option><option>Available</option><option>Limited</option><option>Sold Out</option><option value="Photo">Photo not loading</option></select>
      <div class="adm-view-toggle"><button data-view="grid" aria-label="Grid view"><i class="fas fa-table-cells-large"></i></button><button data-view="table" aria-label="Table view"><i class="fas fa-list"></i></button></div>
    </div>
    <div class="notice" id="photoNotice" hidden></div>
    <div class="adm-pills" id="menuPills"></div>
    <div id="menuList">${loadingBlock()}</div>`);

  const reload = async () => {
    try { state.foods = (await api.admin.foods()).foods; ctx.foods = state.foods; draw(root); } catch (error) { mount(root.querySelector('#menuList'), errorBlock(error.message)); }
  };
  await reload();

  // images report failures after they are drawn: mark the card without redrawing the whole list
  document.removeEventListener('tb:photo-failed', photoListener);
  photoListener = (event) => {
    const card = event.detail.element.closest('[data-id]');
    if (!card || !root.contains(card)) return;
    photoFailed.add(Number(card.dataset.id));
    card.classList.add('photo-missing');
    updatePhotoNotice(root);
  };
  document.addEventListener('tb:photo-failed', photoListener);
  delegate(root, 'click', '[data-show-photo-issues]', () => { state.status = 'Photo'; root.querySelector('#menuStatus').value = 'Photo'; draw(root); });

  root.querySelector('#menuSearch').addEventListener('input', debounce((e) => { state.q = e.target.value; draw(root); }, 150));
  root.querySelector('#menuStatus').addEventListener('change', (e) => { state.status = e.target.value; draw(root); });
  delegate(root, 'click', '[data-view]', (e, el) => { state.view = el.dataset.view; draw(root); });
  delegate(root, 'click', '[data-category]', (e, el) => { state.category = el.dataset.category; draw(root); });
  delegate(root, 'click', '[data-action]', async (e, el) => {
    const action = el.dataset.action;
    const id = Number(el.closest('[data-id]')?.dataset.id);
    const food = state.foods.find((f) => f.id === id);
    if (action === 'add') openFoodForm({ onSaved: reload });
    if (action === 'edit') openFoodForm({ food, onSaved: reload });
    if (action === 'delete') {
      const ok = await confirmDialog({ title: `Delete ${food.name}?`, text: 'It disappears from the storefront. Past orders are kept. This cannot be undone.', confirmLabel: 'Delete item', danger: true });
      if (ok) { try { await api.admin.deleteFood(id); toast(`${food.name} deleted`); reload(); } catch (error) { toast(error.message, 'error'); } }
    }
  });
  return { reload, add: () => openFoodForm({ onSaved: reload }) };
}
