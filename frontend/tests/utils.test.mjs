// Run with:  node --test frontend/tests/utils.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

// the cart module reads localStorage when it is imported
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };

const { esc, html, safeUrl } = await import('../assets/js/utils/dom.js');
const { rs, stars, inlineMarkdown, plural, initials } = await import('../assets/js/utils/format.js');
const { cart, lineKey } = await import('../assets/js/state/cart.js');

test('esc and html escape user content (XSS protection)', () => {
  assert.equal(esc('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
  assert.equal(html`<b>${'<script>'}</b>`.value, '<b>&lt;script&gt;</b>');
  assert.equal(html`<ul>${['a', '<b>'].map((x) => html`<li>${x}</li>`)}</ul>`.value, '<ul><li>a</li><li>&lt;b&gt;</li></ul>');
  assert.equal(html`${null}${false}${undefined}`.value, '');
});

test('safeUrl only allows image-safe URLs', () => {
  assert.equal(safeUrl('https://example.com/a.jpg'), 'https://example.com/a.jpg');
  assert.equal(safeUrl('data:image/jpeg;base64,AAAA'), 'data:image/jpeg;base64,AAAA');
  assert.equal(safeUrl('javascript:alert(1)'), '');
});

test('formatting helpers', () => {
  assert.equal(rs(1299.4), 'Rs. 1,299');
  assert.equal(plural(1, 'order'), '1 order');
  assert.equal(plural(3, 'order'), '3 orders');
  assert.equal(initials('Ali Khan'), 'AK');
  assert.match(stars(4.5).value, /fa-star-half-stroke/);
  assert.equal(inlineMarkdown('**hi** <b>').value, '<b>hi</b> &lt;b&gt;');
});

test('cart merges identical lines, separates different add-ons and totals correctly', () => {
  cart.clear();
  const base = { food_id: 1, name: 'Zinger', base_name: 'Zinger', image_url: '', unit_price: 650 };
  cart.add(base);
  cart.add(base, 2);
  cart.add({ ...base, unit_price: 800, addons: ['fries'] });
  assert.equal(cart.lines().length, 2);
  assert.equal(cart.count(), 4);
  assert.equal(cart.subtotal(), 650 * 3 + 800);
  assert.equal(lineKey(1, ['b', 'a']), '1|a,b');
  cart.setQuantity(lineKey(1, []), 0);
  assert.equal(cart.lines().length, 1);
  assert.deepEqual(cart.toApiItems(), [{ food_id: 1, quantity: 1, addons: ['fries'] }]);
  cart.setQuantity(lineKey(1, ['fries']), 99);
  assert.equal(cart.count(), 20); // capped at the per-item maximum
  cart.clear();
  assert.ok(cart.isEmpty());
});
