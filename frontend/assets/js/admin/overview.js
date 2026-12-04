import { api } from '../api.js';
import { delegate, html, mount } from '../utils/dom.js';
import { fmtDate, plural, rs } from '../utils/format.js';
import { toast } from '../ui/toast.js';
import { columnChart, donut, rankList } from './charts.js';
import { ctx, errorBlock, kpi, loadingBlock, quickAction, STATUS_COLOR, STATUS_ICON } from './shared.js';
import { slug } from '../utils/format.js';

export async function renderOverview(root) {
  mount(root, loadingBlock());
  let data;
  try { data = await api.admin.overview(); } catch (error) { mount(root, errorBlock(error.message)); return; }
  const { report, counts, today, inventory, low_stock: lowStock, recent_orders: recent } = data;
  const t = report.totals;

  const slices = Object.entries(report.status).map(([label, value]) => ({ label, value, color: STATUS_COLOR[label] }));
  const top = report.top_items.slice(0, 5).map((i) => ({ label: i.name, value: i.quantity }));
  const week = report.daily.map((d) => ({ label: new Date(`${d.date}T00:00`).toLocaleDateString('en-GB', { weekday: 'short' }), value: d.revenue }));

  mount(root, html`
    <div class="adm-page-head"><div><h2>Dashboard overview</h2><p>Here is what is happening with your restaurant today.</p></div>
      <button class="adm-btn primary" data-go="menu-add"><i class="fas fa-plus"></i> Add menu item</button></div>

    <div class="adm-stats">
      ${kpi({ icon: 'fa-wallet', tone: 'green', label: "Today's revenue", value: rs(today.revenue), sub: `${plural(today.orders, 'order')} today` })}
      ${kpi({ icon: 'fa-chart-line', tone: 'purple', label: 'Revenue (7 days)', value: rs(t.revenue), delta: t.revenue_change, sub: plural(t.orders, 'order') })}
      ${kpi({ icon: 'fa-clock', tone: 'orange', label: 'Needs action', value: counts.Pending || 0, sub: `${(counts.Preparing || 0) + (counts['On the way'] || 0)} in progress`, link: 'orders' })}
      ${kpi({ icon: 'fa-boxes-stacked', tone: 'blue', label: 'Low / sold out', value: inventory.low_stock + inventory.sold_out, sub: `${inventory.sold_out} sold out`, link: 'inventory' })}
    </div>

    <div class="adm-grid-2">
      <div class="adm-card"><div class="adm-card-head"><div><span class="adm-kicker">LAST 7 DAYS</span><h4>Revenue</h4></div><b class="adm-total">${rs(t.revenue)}</b></div>${columnChart(week, { formatter: rs })}</div>
      <div class="adm-card"><div class="adm-card-head"><div><span class="adm-kicker">ORDER STATUS</span><h4>Breakdown</h4></div></div>${donut(slices, 'orders', slices.reduce((s, x) => s + x.value, 0))}</div>
    </div>

    <div class="adm-grid-2 wide-left">
      <div class="adm-card flush">
        <div class="adm-card-head pad"><div><span class="adm-kicker">LATEST</span><h4>Recent orders</h4></div><button class="adm-link" data-go="orders">View all <i class="fas fa-arrow-right"></i></button></div>
        ${recent.length ? html`<div class="adm-recent">${recent.map((o) => html`
          <div class="adm-recent-row"><span class="adm-dot st-${slug(o.status)}"><i class="fas ${STATUS_ICON[o.status]}"></i></span>
            <div class="rr-main"><b>#TB-${o.id} · ${o.customer.name}</b><small>${o.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}</small></div>
            <div class="rr-side"><b>${rs(o.total)}</b><small>${fmtDate(o.created_at)}</small></div>${quickAction(o)}</div>`)}</div>`
          : html`<div class="adm-empty-small">No orders received yet.</div>`}
      </div>
      <div class="adm-stack">
        <div class="adm-card"><div class="adm-card-head"><div><span class="adm-kicker">BEST SELLERS</span><h4>Top dishes (7 days)</h4></div></div>
          ${top.length ? rankList(top, { unit: ' sold' }) : html`<div class="adm-empty-small">Sales data appears after your first orders.</div>`}</div>
        <div class="adm-card"><div class="adm-card-head"><div><span class="adm-kicker">INVENTORY</span><h4>Stock alerts</h4></div><button class="adm-link" data-go="inventory">Manage</button></div>
          ${lowStock.length ? html`<ul class="adm-alerts">${lowStock.map((i) => html`<li><span><b>${i.name}</b><small>${i.status === 'Sold Out' ? 'Sold out' : `${i.stock} left`}</small></span><button class="adm-btn small" data-restock="${i.id}">+20</button></li>`)}</ul>`
            : html`<div class="adm-empty-small">All dishes are well stocked 🎉</div>`}</div>
      </div>
    </div>`);

  delegate(root, 'click', '[data-go]', (event, el) => ctx.go(el.dataset.go));
  delegate(root, 'click', '[data-action="advance"]', async (event, el) => {
    el.disabled = true;
    try { await api.admin.setOrderStatus(el.dataset.id, el.dataset.to); toast(`Order #TB-${el.dataset.id} is now ${el.dataset.to}`); ctx.refreshBadges(); renderOverview(root); } catch (error) { toast(error.message, 'error'); el.disabled = false; }
  });
  delegate(root, 'click', '[data-restock]', async (event, el) => {
    el.disabled = true;
    try { await api.admin.adjustStock(el.dataset.restock, { delta: 20, note: 'Quick restock from dashboard' }); toast('Added 20 units'); renderOverview(root); } catch (error) { toast(error.message, 'error'); el.disabled = false; }
  });
}
