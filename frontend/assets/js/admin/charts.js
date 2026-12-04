import { html, raw } from '../utils/dom.js';
import { rs } from '../utils/format.js';

/** Dependency-free charts built from SVG and CSS. */
const compact = (n) => (n >= 1000 ? `${Math.round(n / 100) / 10}k` : String(Math.round(n)));

export function areaChart(points, { height = 230, formatter = rs } = {}) {
  const width = 640;
  const pad = { l: 46, r: 14, t: 16, b: 30 };
  const max = Math.max(1, ...points.map((p) => p.value));
  const niceMax = Math.ceil(max / 4 / 10 ** (String(Math.round(max)).length - 2)) * 4 * 10 ** (String(Math.round(max)).length - 2) || max;
  const x = (i) => pad.l + (points.length === 1 ? (width - pad.l - pad.r) / 2 : (i / (points.length - 1)) * (width - pad.l - pad.r));
  const y = (v) => pad.t + (1 - v / niceMax) * (height - pad.t - pad.b);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1).toFixed(1)},${height - pad.b} L${x(0).toFixed(1)},${height - pad.b} Z`;
  const grid = [0, 1, 2, 3, 4].map((i) => {
    const value = (niceMax / 4) * i;
    return `<line x1="${pad.l}" x2="${width - pad.r}" y1="${y(value)}" y2="${y(value)}" class="grid"/><text x="${pad.l - 8}" y="${y(value) + 4}" text-anchor="end">${compact(value)}</text>`;
  }).join('');
  const step = Math.ceil(points.length / 8);
  const labels = points.map((p, i) => (i % step === 0 || i === points.length - 1 ? `<text x="${x(i)}" y="${height - 8}" text-anchor="middle">${p.label}</text>` : '')).join('');
  const dots = points.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.value)}" r="${points.length > 31 ? 0 : 3.5}"><title>${p.label}: ${formatter(p.value)}</title></circle>`).join('');
  return raw(`<svg class="adm-area" viewBox="0 0 ${width} ${height}" role="img" aria-label="Chart"><defs><linearGradient id="areaFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#f15a24" stop-opacity=".35"/><stop offset="1" stop-color="#f15a24" stop-opacity="0"/></linearGradient></defs>${grid}<path d="${area}" fill="url(#areaFill)"/><path d="${line}" class="line"/>${dots}${labels}</svg>`);
}

export function columnChart(items, { height = 170, color = '#f15a24', formatter = (v) => v } = {}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return html`<div class="adm-bars" style="height:${height}px">${items.map((item, i) => html`
    <div class="adm-bar" title="${item.label}: ${formatter(item.value)}">
      <span class="adm-bar-val">${item.value ? compact(item.value) : ''}</span>
      <div class="adm-bar-track"><div class="adm-bar-fill" style="height:${Math.max(item.value ? 5 : 0, (item.value / max) * 100)}%;background:${item.color || color};--i:${i}"></div></div>
      <small>${item.label}</small></div>`)}</div>`;
}

export function donut(slices, centerLabel, centerValue) {
  const total = slices.reduce((s, x) => s + x.value, 0);
  let acc = 0;
  const gradient = total ? slices.filter((s) => s.value).map((s) => { const from = (acc / total) * 100; acc += s.value; return `${s.color} ${from}% ${(acc / total) * 100}%`; }).join(',') : '#eceef3 0 100%';
  return html`<div class="adm-donut-wrap"><div class="adm-donut" style="background:conic-gradient(${gradient})"><div><strong>${centerValue}</strong><small>${centerLabel}</small></div></div>
    <ul class="adm-legend">${slices.map((s) => html`<li><i style="background:${s.color}"></i>${s.label}<b>${s.display ?? s.value}</b></li>`)}</ul></div>`;
}

export function rankList(items, { unit = '', formatter = (v) => v } = {}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return html`<ol class="adm-top">${items.map((item, i) => html`<li><span class="rank">${i + 1}</span><div><b>${item.label}</b><div class="adm-meter"><i style="width:${(item.value / max) * 100}%;--i:${i}"></i></div></div><small>${formatter(item.value)}${unit}</small></li>`)}</ol>`;
}

export const PALETTE = ['#f15a24', '#6c3fd4', '#1fa463', '#3b82f6', '#f59e0b', '#ec4899', '#14b8a6'];
