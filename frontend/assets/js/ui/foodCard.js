import { STORAGE_KEYS } from '../config.js';
import { catalog } from '../state/catalog.js';
import { cart } from '../state/cart.js';
import { delegate, html } from '../utils/dom.js';
import { stars } from '../utils/format.js';
import { foodImage } from './images.js';
import { toast } from './toast.js';

const favourites = new Set(JSON.parse(localStorage.getItem(STORAGE_KEYS.favourites) || '[]'));
const saveFavourites = () => localStorage.setItem(STORAGE_KEYS.favourites, JSON.stringify([...favourites]));

const tagClass = (tag) => `tag-${tag.toLowerCase().replace(/\s+/g, '')}`;

export const productUrl = (food) => `product.html?id=${food.id}`;

export function cartLineFor(food, { addons = [], unitPrice = food.price, name = food.name } = {}) {
  return { food_id: food.id, name, base_name: food.name, image_url: food.image_url, unit_price: unitPrice, addons };
}

function detailsLine(food) {
  if (food.status === 'Limited' && food.stock_left) return html`<span class="low"><i class="fas fa-fire"></i> Only ${food.stock_left} left</span>`;
  const spice = food.spice_level ? '🌶️'.repeat(food.spice_level) : '';
  return html`${food.is_veg ? html`<span class="veg"><i class="fas fa-leaf"></i> Vegetarian</span>` : html`<span><i class="fas fa-drumstick-bite"></i> Non-veg</span>`}${spice ? html` <span>${spice}</span>` : ''}`;
}

export function foodCard(food, index = 0) {
  const soldOut = food.status === 'Sold Out';
  const tag = soldOut ? html`<span class="food-tag tag-soldout">Sold out</span>`
    : food.status === 'Limited' ? html`<span class="food-tag tag-limited">Limited</span>`
      : food.tag ? html`<span class="food-tag ${tagClass(food.tag)}">${food.tag}</span>` : '';
  const liked = favourites.has(food.id);

  return html`
    <div class="reveal" style="--d:${(index % 4) * 80}ms">
      <article class="food-card${soldOut ? ' is-soldout' : ''}" data-food="${food.id}">
        <div class="food-media">
          <a href="${productUrl(food)}" class="food-link" aria-label="View ${food.name}">${foodImage(food.image_url, food.name, { category: food.category, className: 'card-img-top' })}</a>
          <div class="food-tags">${tag}</div>
          <button type="button" class="food-heart${liked ? ' liked' : ''}" data-action="like" aria-pressed="${liked}" aria-label="${liked ? 'Remove from favourites' : 'Add to favourites'}"><i class="${liked ? 'fas' : 'far'} fa-heart"></i></button>
          <span class="food-time"><i class="far fa-clock"></i> ${food.delivery_time}</span>
        </div>
        <div class="food-body">
          <span class="restaurant-badge"><i class="fas fa-store"></i> ${food.restaurant}</span>
          <a href="${productUrl(food)}" class="food-link"><h6 class="food-title">${food.name}</h6></a>
          <div class="food-meta">
            ${food.rating ? html`${stars(food.rating)}<b>${food.rating.toFixed(1)}</b><span class="review-count">(${food.review_count})</span>` : html`<span class="review-count">No reviews yet</span>`}
          </div>
          <div class="food-delivery">${detailsLine(food)}</div>
          <div class="food-footer">
            <span class="food-price"><small>Rs.</small> ${Math.round(food.price).toLocaleString('en-PK')}</span>
            <button type="button" class="add-btn" data-action="add" ${soldOut ? 'disabled' : ''} aria-label="Add ${food.name} to cart"><i class="fas fa-plus"></i><span>${soldOut ? 'Sold out' : 'Add'}</span></button>
          </div>
        </div>
      </article>
    </div>`;
}

export function foodGrid(foods) {
  return html`<div class="card-grid">${foods.map((food, i) => foodCard(food, i))}</div>`;
}

/** Wire up the add-to-cart and favourite buttons for every card inside `root`. */
export function bindFoodCards(root) {
  delegate(root, 'click', '[data-action="add"]', (event, button) => {
    const food = catalog.byId(button.closest('[data-food]').dataset.food);
    if (!food || food.status === 'Sold Out') return;
    cart.add(cartLineFor(food));
    toast(`${food.name} added to cart`);
    button.classList.add('added');
    button.querySelector('span').textContent = 'Added';
    button.querySelector('i').className = 'fas fa-check';
    setTimeout(() => {
      button.classList.remove('added');
      button.querySelector('span').textContent = 'Add';
      button.querySelector('i').className = 'fas fa-plus';
    }, 1000);
  });

  delegate(root, 'click', '[data-action="like"]', (event, button) => {
    const id = Number(button.closest('[data-food]').dataset.food);
    const liked = !favourites.has(id);
    if (liked) favourites.add(id); else favourites.delete(id);
    saveFavourites();
    button.classList.toggle('liked', liked);
    button.setAttribute('aria-pressed', liked);
    button.querySelector('i').className = `${liked ? 'fas' : 'far'} fa-heart`;
  });
}

