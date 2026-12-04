import { api } from '../api.js';
import { debounce, html, mount } from '../utils/dom.js';
import { fmtDate, initials, rs } from '../utils/format.js';
import { emptyBlock, errorBlock, loadingBlock } from './shared.js';

export async function renderCustomers(root) {
  mount(root, html`<div class="adm-page-head"><div><h2>Customers</h2><p>Everyone who has registered, ranked by how much they have spent.</p></div></div>
    <div class="adm-toolbar"><div class="adm-search"><i class="fas fa-magnifying-glass"></i><input id="custSearch" placeholder="Search by name, email or phone..." aria-label="Search customers"></div></div><div id="custList">${loadingBlock()}</div>`);
  let customers;
  try { customers = (await api.admin.customers()).customers; } catch (error) { mount(root.querySelector('#custList'), errorBlock(error.message)); return; }

  const draw = (term = '') => {
    const list = customers.filter((c) => `${c.name} ${c.email} ${c.phone}`.toLowerCase().includes(term.toLowerCase()));
    mount(root.querySelector('#custList'), list.length ? html`<div class="adm-card flush"><div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>Customer</th><th>Phone</th><th>Orders</th><th>Total spent</th><th>Last order</th><th>Joined</th></tr></thead><tbody>
      ${list.map((c) => html`<tr><td><div class="adm-item-cell"><span class="user-avatar">${initials(c.name)}</span><div><b>${c.name}</b><small>${c.email}</small></div></div></td><td>${c.phone || '–'}</td><td>${c.orders}</td><td><b>${rs(c.spent)}</b></td><td>${c.last_order ? fmtDate(c.last_order, { time: false }) : '–'}</td><td>${fmtDate(c.joined, { time: false })}</td></tr>`)}
    </tbody></table></div></div>` : emptyBlock('👥', 'No customers found', 'Customers appear here after they sign up.'));
  };
  draw();
  root.querySelector('#custSearch').addEventListener('input', debounce((e) => draw(e.target.value), 150));
}
