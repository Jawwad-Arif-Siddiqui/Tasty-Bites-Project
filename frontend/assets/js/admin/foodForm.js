import { api } from '../api.js';
import { openDialog } from '../ui/dialog.js';
import { foodImage } from '../ui/images.js';
import { toast } from '../ui/toast.js';
import { html, mount, safeUrl } from '../utils/dom.js';
import { rs, stars } from '../utils/format.js';
import { resizeImage } from '../utils/image.js';
import { ctx } from './shared.js';

const EMPTY = { name: '', category: 'Fast Food', price: '', restaurant: '', tag: '', delivery_time: '', description: '', image_url: '', is_veg: false, spice_level: 0, keywords: '', stock: 40, low_stock_threshold: 5 };

/**
 * Add / edit dish dialog with live preview, drag-and-drop photo upload and validation.
 * `food` is null when adding. onSaved() is called after a successful save.
 */
export function openFoodForm({ food = null, onSaved }) {
  const editing = Boolean(food);
  const form = { ...EMPTY, ...(food || {}) };
  let imageMode = form.image_url && !form.image_url.startsWith('data:') ? 'url' : 'upload';

  const dialog = openDialog({
    wide: true, label: editing ? 'Edit dish' : 'Add dish', dismissible: false,
    content: html`
      <form id="foodForm" novalidate>
        <div class="dialog-head"><div><span class="adm-kicker">${editing ? 'EDIT MENU ITEM' : 'NEW MENU ITEM'}</span><h3>${editing ? `Edit ${food.name}` : 'Add a new dish'}</h3></div>
          <button type="button" class="icon-btn" data-close aria-label="Close"><i class="fas fa-xmark"></i></button></div>
        <div class="dialog-body adm-form-grid">
          <div class="adm-form">
            <div class="notice error" id="formError" hidden></div>
            <div class="field"><label for="f-name">Dish name <em>*</em></label><input class="input" id="f-name" name="name" placeholder="e.g. Smash beef burger" maxlength="80"><span class="error" data-error="name"></span></div>
            <div class="row-2">
              <div class="field"><label for="f-cat">Category <em>*</em></label><select class="select" id="f-cat" name="category">${ctx.config.categories.map((c) => html`<option value="${c.name}">${c.emoji} ${c.name}</option>`)}</select></div>
              <div class="field"><label for="f-price">Price (PKR) <em>*</em></label><input class="input" id="f-price" name="price" type="number" min="1" step="1" inputmode="numeric" placeholder="650"><span class="error" data-error="price"></span></div>
            </div>
            <div class="row-2">
              <div class="field"><label for="f-rest">Restaurant / kitchen</label><input class="input" id="f-rest" name="restaurant" placeholder="Tasty Bites" maxlength="60"></div>
              <div class="field"><label for="f-time">Delivery time</label><input class="input" id="f-time" name="delivery_time" placeholder="25-35 mins" maxlength="20"></div>
            </div>
            <div class="row-2">
              <div class="field"><label for="f-stock">Stock (units) <em>*</em></label><input class="input" id="f-stock" name="stock" type="number" min="0" step="1"><span class="error" data-error="stock"></span></div>
              <div class="field"><label for="f-low">Low-stock alert at</label><input class="input" id="f-low" name="low_stock_threshold" type="number" min="0" step="1"></div>
            </div>
            <div class="field"><label>Badge</label><div class="adm-chips">${(ctx.config.food_tags || ['']).map((t) => html`<button type="button" class="adm-chip" data-tag="${t}">${t || 'None'}</button>`)}</div></div>
            <div class="row-2">
              <div class="field"><label for="f-spice">Spice level</label><select class="select" id="f-spice" name="spice_level"><option value="0">Not spicy</option><option value="1">Mild 🌶️</option><option value="2">Medium 🌶️🌶️</option><option value="3">Hot 🌶️🌶️🌶️</option></select></div>
              <div class="field"><label>Diet</label><label class="adm-check"><input type="checkbox" name="is_veg"> Vegetarian dish</label></div>
            </div>
            <div class="field"><label for="f-desc">Description <span class="count" id="descCount">0/160</span></label><textarea class="textarea" id="f-desc" name="description" rows="3" maxlength="160" placeholder="A short, tasty description customers will see."></textarea></div>
            <div class="field"><label for="f-keys">Chatbot keywords <span class="count">optional</span></label><input class="input" id="f-keys" name="keywords" maxlength="200" placeholder="cheesy crispy sharing family"><span class="hint">Words customers might use when asking the AI assistant.</span></div>
            <div class="field">
              <div class="flex between"><label>Photo</label><div class="adm-mini-tabs"><button type="button" data-mode="upload">Upload</button><button type="button" data-mode="url">Image link</button></div></div>
              <div id="imageInput"></div><span class="error" data-error="image_url"></span>
              <div class="adm-suggest"><small>Or pick a ready photo:</small><div id="suggestions"></div></div>
            </div>
          </div>
          <aside class="adm-preview"><span class="adm-kicker">LIVE PREVIEW</span><div id="preview"></div><small class="muted"><i class="fas fa-circle-info"></i> This is how customers see the dish.</small></aside>
        </div>
        <div class="dialog-foot"><button type="button" class="adm-btn ghost" data-close>Cancel</button><button type="submit" class="adm-btn primary" id="saveFood"><i class="fas ${editing ? 'fa-floppy-disk' : 'fa-plus'}"></i> ${editing ? 'Save changes' : 'Add to menu'}</button></div>
      </form>`,
  });

  const el = dialog.el;
  const $form = el.querySelector('#foodForm');
  const field = (name) => $form.elements[name];

  // fill initial values
  ['name', 'category', 'price', 'restaurant', 'delivery_time', 'stock', 'low_stock_threshold', 'spice_level', 'description', 'keywords'].forEach((n) => { field(n).value = form[n] ?? ''; });
  field('is_veg').checked = Boolean(form.is_veg);

  function preview() {
    const badge = form.stock <= 0 ? html`<span class="food-tag tag-soldout">Sold out</span>` : Number(form.stock) <= Number(form.low_stock_threshold) ? html`<span class="food-tag tag-limited">Limited</span>` : form.tag ? html`<span class="food-tag tag-${form.tag.toLowerCase().replace(/\s+/g, '')}">${form.tag}</span>` : '';
    mount(el.querySelector('#preview'), html`<div class="adm-preview-card"><div class="pv-media">${foodImage(form.image_url, form.name || 'Dish', { category: form.category })}${badge}
      ${form.image_url ? html`<button type="button" class="pv-remove" data-remove-image aria-label="Remove photo"><i class="fas fa-xmark"></i></button>` : ''}</div>
      <div class="pv-body"><span class="restaurant-badge"><i class="fas fa-store"></i> ${form.restaurant || 'Tasty Bites'}</span><h6>${form.name || 'Dish name'}</h6>
        <div class="pv-meta">${stars(0)} <span>New · ${form.delivery_time || '25-35 mins'}</span></div>${form.description ? html`<p>${form.description}</p>` : ''}
        <div class="pv-foot"><b>${rs(Number(form.price) || 0)}</b><span class="add-btn"><i class="fas fa-plus"></i> Add</span></div></div></div>`);
    el.querySelector('#descCount').textContent = `${form.description.length}/160`;
    el.querySelectorAll('[data-tag]').forEach((b) => b.classList.toggle('on', b.dataset.tag === (form.tag || '')));
  }

  function imageInput() {
    el.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === imageMode));
    const box = el.querySelector('#imageInput');
    if (imageMode === 'upload') {
      mount(box, html`<div class="adm-drop" id="drop" tabindex="0" role="button"><input type="file" accept="image/*" hidden id="fileInput"><i class="fas fa-cloud-arrow-up"></i><b>Drop a photo here or click to browse</b><small>JPG, PNG or WEBP. It is resized automatically.</small></div>`);
      const drop = box.querySelector('#drop');
      const input = box.querySelector('#fileInput');
      drop.addEventListener('click', () => input.click());
      drop.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && input.click());
      input.addEventListener('change', () => handleFile(input.files[0]));
      drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('drag'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
      drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('drag'); handleFile(e.dataTransfer.files[0]); });
    } else {
      mount(box, html`<input class="input" id="imageUrl" placeholder="https://images.unsplash.com/..." value="${form.image_url.startsWith('data:') ? '' : form.image_url}">`);
      box.querySelector('#imageUrl').addEventListener('input', (e) => { form.image_url = e.target.value.trim(); setError('image_url', ''); preview(); });
    }
  }

  const setError = (name, message) => { const slot = el.querySelector(`[data-error="${name}"]`); if (slot) slot.textContent = message; };

  async function handleFile(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) return setError('image_url', 'Please choose an image file (JPG, PNG or WEBP).');
    if (file.size > 10 * 1024 * 1024) return setError('image_url', 'That image is larger than 10 MB.');
    try { form.image_url = await resizeImage(file); setError('image_url', ''); preview(); } catch (error) { setError('image_url', error.message); }
  }

  function suggestions() {
    const samples = ctx.foods.filter((f) => f.category === form.category && f.image_url).slice(0, 6);
    mount(el.querySelector('#suggestions'), html`${samples.map((s) => html`<button type="button" data-sample="${s.id}" title="${s.name}" class="${form.image_url === s.image_url ? 'on' : ''}">${foodImage(s.image_url, s.name, { category: s.category })}</button>`)}`);
  }

  // live updates
  $form.addEventListener('input', (e) => {
    const { name, type, checked, value } = e.target;
    if (!name || name === 'image_url') return;
    form[name] = type === 'checkbox' ? checked : value;
    if (name === 'category') suggestions();
    setError(name, '');
    preview();
  });
  el.addEventListener('click', (e) => {
    const tag = e.target.closest('[data-tag]');
    const mode = e.target.closest('[data-mode]');
    const sample = e.target.closest('[data-sample]');
    if (tag) { form.tag = tag.dataset.tag; preview(); }
    if (mode) { imageMode = mode.dataset.mode; imageInput(); }
    if (sample) { const food = ctx.foods.find((f) => f.id === Number(sample.dataset.sample)); form.image_url = food.image_url; imageMode = 'url'; imageInput(); suggestions(); preview(); }
    if (e.target.closest('[data-remove-image]')) { form.image_url = ''; imageInput(); suggestions(); preview(); }
  });

  $form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errors = {};
    if (form.name.trim().length < 2) errors.name = 'Enter the dish name (at least 2 letters).';
    if (!(Number(form.price) > 0)) errors.price = 'Enter a price greater than 0.';
    if (form.stock === '' || Number(form.stock) < 0) errors.stock = 'Enter the stock (0 or more).';
    if (form.image_url && !safeUrl(form.image_url)) errors.image_url = 'Image link must start with http:// or https://';
    ['name', 'price', 'stock', 'image_url'].forEach((n) => setError(n, errors[n] || ''));
    if (Object.keys(errors).length) { el.querySelector(`[name="${Object.keys(errors)[0]}"]`)?.focus(); return; }

    const button = el.querySelector('#saveFood');
    const errorBox = el.querySelector('#formError');
    errorBox.hidden = true;
    button.disabled = true;
    button.innerHTML = '<span class="spinner"></span> Saving...';
    const payload = { ...form, price: Number(form.price), stock: Number(form.stock), low_stock_threshold: Number(form.low_stock_threshold) || 0, spice_level: Number(form.spice_level) };
    try {
      if (editing) await api.admin.updateFood(food.id, payload); else await api.admin.createFood(payload);
      toast(editing ? `${payload.name} updated` : `${payload.name} added to the menu`);
      dialog.close();
      onSaved?.();
    } catch (error) {
      errorBox.textContent = error.message;
      errorBox.hidden = false;
      button.disabled = false;
      button.innerHTML = `<i class="fas ${editing ? 'fa-floppy-disk' : 'fa-plus'}"></i> ${editing ? 'Save changes' : 'Add to menu'}`;
    }
  });

  imageInput(); suggestions(); preview();
}
