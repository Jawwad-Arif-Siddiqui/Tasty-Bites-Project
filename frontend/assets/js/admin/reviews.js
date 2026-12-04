import { api } from '../api.js';
import { confirmDialog } from '../ui/dialog.js';
import { toast } from '../ui/toast.js';
import { delegate, html, mount } from '../utils/dom.js';
import { fmtDate, initials, plural, stars } from '../utils/format.js';
import { emptyBlock, errorBlock, kpi, loadingBlock } from './shared.js';

const state = { reviews: [], filter: 'All' };

function draw(root) {
  const list = state.reviews;
  const avg = list.length ? list.reduce((s, r) => s + r.rating, 0) / list.length : 0;
  mount(root.querySelector('#revStats'), html`
    ${kpi({ icon: 'fa-star', tone: 'orange', label: 'Average rating', value: list.length ? avg.toFixed(1) : '–', sub: plural(list.length, 'review') })}
    ${kpi({ icon: 'fa-thumbs-up', tone: 'green', label: 'Positive (4-5★)', value: list.filter((r) => r.rating >= 4).length, sub: 'Happy customers' })}
    ${kpi({ icon: 'fa-thumbs-down', tone: 'red', label: 'Needs attention (1-2★)', value: list.filter((r) => r.rating <= 2).length, sub: 'Consider replying' })}
    ${kpi({ icon: 'fa-reply', tone: 'blue', label: 'Awaiting reply', value: list.filter((r) => !r.admin_reply).length, sub: 'No response yet' })}`);
  mount(root.querySelector('#revPills'), html`${['All', '5', '4', '3', '2', '1'].map((f) => html`<button class="${state.filter === f ? 'on' : ''}" data-filter="${f}">${f === 'All' ? 'All' : `${f}★`}<span>${f === 'All' ? list.length : list.filter((r) => r.rating === Number(f)).length}</span></button>`)}`);
  const shown = list.filter((r) => state.filter === 'All' || r.rating === Number(state.filter));
  mount(root.querySelector('#revList'), shown.length ? html`<div class="review-list">${shown.map((r) => html`
    <article class="review" data-id="${r.id}">
      <div class="review-head"><span class="user-avatar">${initials(r.author)}</span><div><b>${r.author}</b> <small>on</small> <a href="product.html?id=${r.food_id}"><b>${r.food_name}</b></a><br><small>${fmtDate(r.created_at, { time: false })} · ${r.email}</small></div>${stars(r.rating)}
        <button class="adm-icon-btn danger" data-action="delete" aria-label="Delete review" style="margin-left:auto"><i class="fas fa-trash-can"></i></button></div>
      ${r.comment ? html`<p>${r.comment}</p>` : html`<p class="muted">No written comment.</p>`}
      <form class="adm-reply" data-action="reply"><input class="adm-input" name="reply" maxlength="300" placeholder="Write a public reply..." value="${r.admin_reply}" aria-label="Reply"><button class="adm-btn small ${r.admin_reply ? '' : 'primary'}">${r.admin_reply ? 'Update reply' : 'Reply'}</button></form>
    </article>`)}</div>` : emptyBlock('⭐', 'No reviews here', 'Reviews appear after customers receive and rate their orders.'));
}

export async function renderReviews(root) {
  mount(root, html`<div class="adm-page-head"><div><h2>Customer reviews</h2><p>Only customers whose order was delivered can leave a review.</p></div></div>
    <div class="adm-stats" id="revStats"></div><div class="adm-pills" id="revPills"></div><div id="revList">${loadingBlock()}</div>`);
  const reload = async () => { try { state.reviews = (await api.admin.reviews()).reviews; draw(root); } catch (error) { mount(root.querySelector('#revList'), errorBlock(error.message)); } };
  await reload();
  delegate(root, 'click', '[data-filter]', (e, el) => { state.filter = el.dataset.filter; draw(root); });
  delegate(root, 'click', '[data-action="delete"]', async (e, el) => {
    if (!(await confirmDialog({ title: 'Delete this review?', text: 'It will be removed from the dish page permanently.', confirmLabel: 'Delete', danger: true }))) return;
    try { await api.admin.deleteReview(el.closest('[data-id]').dataset.id); toast('Review deleted'); reload(); } catch (error) { toast(error.message, 'error'); }
  });
  root.addEventListener('submit', async (e) => {
    const form = e.target.closest('[data-action="reply"]');
    if (!form) return;
    e.preventDefault();
    try { await api.admin.replyReview(form.closest('[data-id]').dataset.id, form.elements.reply.value); toast('Reply saved'); reload(); } catch (error) { toast(error.message, 'error'); }
  });
}
