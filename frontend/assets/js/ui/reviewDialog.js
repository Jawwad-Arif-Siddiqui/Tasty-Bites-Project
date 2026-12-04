import { api } from '../api.js';
import { html } from '../utils/dom.js';
import { openDialog } from './dialog.js';
import { toast } from './toast.js';

/** Dialog for writing (or editing) a review. Calls onSaved() after a successful save. */
export function openReviewDialog({ foodId, foodName, existing = null, onSaved }) {
  let rating = existing?.rating || 0;
  const dialog = openDialog({
    label: `Review ${foodName}`,
    content: html`
      <div class="dialog-head"><div><h3>${existing ? 'Edit your review' : 'Rate this dish'}</h3><p class="muted">${foodName}</p></div>
        <button class="icon-btn" data-close aria-label="Close"><i class="fas fa-xmark"></i></button></div>
      <form id="reviewForm">
        <div class="dialog-body">
          <div class="star-input" id="starInput" role="radiogroup" aria-label="Rating">
            ${[1, 2, 3, 4, 5].map((n) => html`<button type="button" data-star="${n}" role="radio" aria-label="${n} star${n > 1 ? 's' : ''}"><i class="fas fa-star"></i></button>`)}
          </div>
          <div class="field"><label for="reviewText">Your review (optional)</label>
            <textarea class="textarea" id="reviewText" maxlength="500" placeholder="What did you like? How was the taste, portion and delivery?">${existing?.comment || ''}</textarea></div>
          <div class="notice error" id="reviewError" hidden></div>
        </div>
        <div class="dialog-foot"><button type="button" class="btn btn-outline" data-close>Cancel</button><button class="btn tb-btn-primary" id="reviewSubmit">Submit review</button></div>
      </form>`,
  });

  const stars = dialog.el.querySelectorAll('[data-star]');
  const paint = (value) => stars.forEach((s) => s.classList.toggle('on', Number(s.dataset.star) <= value));
  paint(rating);
  stars.forEach((star) => {
    star.addEventListener('click', () => { rating = Number(star.dataset.star); paint(rating); });
    star.addEventListener('mouseenter', () => paint(Number(star.dataset.star)));
  });
  dialog.el.querySelector('#starInput').addEventListener('mouseleave', () => paint(rating));

  dialog.el.querySelector('#reviewForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const errorBox = dialog.el.querySelector('#reviewError');
    errorBox.hidden = true;
    if (!rating) {
      errorBox.textContent = 'Please choose a star rating.';
      errorBox.hidden = false;
      return;
    }
    const button = dialog.el.querySelector('#reviewSubmit');
    button.disabled = true;
    try {
      await api.saveReview(foodId, { rating, comment: dialog.el.querySelector('#reviewText').value });
      toast('Thanks for your review!');
      dialog.close();
      onSaved?.();
    } catch (error) {
      errorBox.textContent = error.message;
      errorBox.hidden = false;
      button.disabled = false;
    }
  });
}
