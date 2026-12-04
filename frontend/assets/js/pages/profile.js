import { api } from '../api.js';
import { auth, requireLogin } from '../state/auth.js';
import { mountLayout } from '../ui/layout.js';
import { toast } from '../ui/toast.js';
import { $, html, mount } from '../utils/dom.js';
import { initials, rs } from '../utils/format.js';

function renderProfile(user, stats) {
  mount($('#profileRoot'), html`
    <div class="profile-grid">
      <aside class="profile-card profile-hero">
        <div class="user-avatar">${initials(`${user.first_name} ${user.last_name}`)}</div>
        <h3 style="margin-bottom:4px">${user.first_name} ${user.last_name}</h3><p class="muted">${user.email}</p>
        <div class="profile-stats"><div><b>${stats.orders}</b><small>Orders</small></div><div><b>${rs(stats.spent)}</b><small>Spent</small></div><div><b>${stats.reviews}</b><small>Reviews</small></div></div>
        <a href="orders.html" class="btn btn-outline btn-block mt-3"><i class="fas fa-receipt"></i> My orders</a>
        <button class="btn btn-block mt-1" id="logoutBtn"><i class="fas fa-arrow-right-from-bracket"></i> Log out</button>
      </aside>
      <div>
        <form class="profile-card mb-3" id="profileForm">
          <h3>Personal details</h3>
          <div class="row-2"><div class="field"><label for="first_name">First name</label><input class="input" id="first_name" name="first_name" value="${user.first_name}" required></div>
            <div class="field"><label for="last_name">Last name</label><input class="input" id="last_name" name="last_name" value="${user.last_name}"></div></div>
          <div class="field"><label for="phone">Phone</label><input class="input" id="phone" name="phone" type="tel" value="${user.phone}" placeholder="03XX XXXXXXX"></div>
          <div class="field"><label for="address">Default delivery address</label><textarea class="textarea" id="address" name="address">${user.address}</textarea></div>
          <div class="notice error mb-2" id="profileError" hidden></div>
          <button class="btn tb-btn-primary">Save changes</button>
        </form>
        <form class="profile-card" id="passwordForm">
          <h3>Change password</h3>
          <div class="row-2"><div class="field"><label for="current_password">Current password</label><input class="input" id="current_password" name="current_password" type="password" autocomplete="current-password" required></div>
            <div class="field"><label for="new_password">New password</label><input class="input" id="new_password" name="new_password" type="password" autocomplete="new-password" minlength="6" required></div></div>
          <div class="notice error mb-2" id="passwordError" hidden></div>
          <button class="btn">Update password</button>
        </form>
      </div>
    </div>`);

  $('#logoutBtn').addEventListener('click', () => { auth.clear(); location.href = 'index.html'; });

  const submit = (formId, errorId, action, success) => $(formId).addEventListener('submit', async (event) => {
    event.preventDefault();
    const box = $(errorId);
    box.hidden = true;
    try {
      await action(Object.fromEntries(new FormData(event.target)));
      toast(success);
      if (formId === '#passwordForm') event.target.reset();
    } catch (error) {
      box.textContent = error.message;
      box.hidden = false;
    }
  });
  submit('#profileForm', '#profileError', async (data) => { const r = await api.updateMe(data); auth.updateUser(r.user); }, 'Profile saved');
  submit('#passwordForm', '#passwordError', api.changePassword, 'Password updated');
}

async function main() {
  if (!requireLogin()) return;
  await mountLayout({ active: 'profile' });
  try {
    const { user, stats } = await api.me();
    auth.updateUser(user);
    renderProfile(user, stats);
  } catch (error) {
    mount($('#profileRoot'), html`<div class="notice error">${error.message}</div>`);
  }
}

main();
