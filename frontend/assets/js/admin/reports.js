import { api } from '../api.js';
import { toast } from '../ui/toast.js';
import { delegate, html, mount } from '../utils/dom.js';
import { plural, rs } from '../utils/format.js';
import { downloadBlob } from '../utils/image.js';
import { areaChart, columnChart, donut, PALETTE, rankList } from './charts.js';
import { errorBlock, kpi, loadingBlock, STATUS_COLOR } from './shared.js';

let days = 30;

const hourLabel = (h) => `${h % 12 || 12}${h < 12 ? 'a' : 'p'}`;

export async function renderReports(root) {
  mount(root, loadingBlock());
  let report;
  try { report = (await api.admin.report(days)).report; } catch (error) { mount(root, errorBlock(error.message)); return; }
  const t = report.totals;
  const daily = report.daily.map((d) => ({ label: new Date(`${d.date}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), value: d.revenue }));
  const hours = report.by_hour.map((h) => ({ label: hourLabel(h.hour), value: h.orders }));
  const peak = report.by_hour.reduce((best, h) => (h.orders > best.orders ? h : best), report.by_hour[0]);
  const categories = report.by_category.map((c, i) => ({ label: c.category, value: c.revenue, color: PALETTE[i % PALETTE.length], display: `${rs(c.revenue)} · ${c.share}%` }));

  mount(root, html`
    <div class="adm-page-head"><div><h2>Sales reports</h2><p>${report.start} to ${report.end}</p></div>
      <div class="flex wrap"><div class="adm-seg" id="rangeSeg">${[7, 30, 90].map((d) => html`<button class="${d === days ? 'on' : ''}" data-days="${d}">${d} days</button>`)}</div>
        <button class="adm-btn ghost" id="exportReport"><i class="fas fa-download"></i> CSV</button><button class="adm-btn ghost" onclick="window.print()"><i class="fas fa-print"></i> Print</button></div></div>

    <div class="adm-stats">
      ${kpi({ icon: 'fa-wallet', tone: 'green', label: 'Revenue', value: rs(t.revenue), delta: t.revenue_change, sub: 'vs previous period ' })}
      ${kpi({ icon: 'fa-bag-shopping', tone: 'purple', label: 'Orders', value: t.orders, delta: t.orders_change, sub: `${t.items_sold} items sold ` })}
      ${kpi({ icon: 'fa-receipt', tone: 'blue', label: 'Average order', value: rs(t.aov), sub: `${rs(t.discounts)} in discounts` })}
      ${kpi({ icon: 'fa-ban', tone: 'red', label: 'Cancellation rate', value: `${t.cancel_rate}%`, sub: `${plural(t.cancelled, 'cancelled order')}` })}
    </div>

    <div class="adm-card"><div class="adm-card-head"><div><span class="adm-kicker">TREND</span><h4>Daily revenue</h4></div><b class="adm-total">${rs(t.revenue)}</b></div>${areaChart(daily)}</div>

    <div class="adm-grid-2">
      <div class="adm-card"><div class="adm-card-head"><div><span class="adm-kicker">BY CATEGORY</span><h4>Where the money comes from</h4></div></div>
        ${categories.length ? donut(categories, 'revenue', rs(t.revenue)) : html`<div class="adm-empty-small">No sales in this period.</div>`}</div>
      <div class="adm-card"><div class="adm-card-head"><div><span class="adm-kicker">BEST SELLERS</span><h4>Top dishes by quantity</h4></div></div>
        ${report.top_items.length ? rankList(report.top_items.map((i) => ({ label: i.name, value: i.quantity })), { unit: ' sold' }) : html`<div class="adm-empty-small">No sales in this period.</div>`}</div>
    </div>

    <div class="adm-grid-2">
      <div class="adm-card"><div class="adm-card-head"><div><span class="adm-kicker">PEAK HOURS</span><h4>Orders by hour of day</h4></div>${peak.orders ? html`<b class="adm-total">Busiest: ${hourLabel(peak.hour)} (${peak.orders})</b>` : ''}</div>${columnChart(hours, { height: 150, color: '#6c3fd4' })}</div>
      <div class="adm-card"><div class="adm-card-head"><div><span class="adm-kicker">CUSTOMERS</span><h4>Who is ordering</h4></div></div>
        <div class="adm-mini-stats"><div><b>${t.customers}</b><small>Active customers</small></div><div><b>${t.new_customers}</b><small>New customers</small></div><div><b>${t.repeat_customers}</b><small>Repeat customers</small></div><div><b>${rs(t.delivery_fees)}</b><small>Delivery fees</small></div></div>
        <h6 class="mt-2 mb-1">Order status</h6>${donut(Object.entries(report.status).map(([label, value]) => ({ label, value, color: STATUS_COLOR[label] })), 'orders', Object.values(report.status).reduce((a, b) => a + b, 0))}
        ${report.promos.length ? html`<h6 class="mt-2 mb-1">Promo codes used</h6><table class="adm-table"><thead><tr><th>Code</th><th>Uses</th><th>Discount given</th></tr></thead><tbody>${report.promos.map((p) => html`<tr><td><b>${p.code}</b></td><td>${p.uses}</td><td>${rs(p.discount)}</td></tr>`)}</tbody></table>` : ''}</div>
    </div>`);

  delegate(root, 'click', '[data-days]', (e, el) => { days = Number(el.dataset.days); renderReports(root); });
  root.querySelector('#exportReport').addEventListener('click', async () => {
    try { downloadBlob(await api.admin.exportReport(days), `tasty-bites-sales-${days}d.csv`); toast('Report downloaded'); } catch (error) { toast(error.message, 'error'); }
  });
}
