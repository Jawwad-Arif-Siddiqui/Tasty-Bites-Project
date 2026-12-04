import { html, mount } from '../utils/dom.js';

let stack;

function ensureStack() {
  if (!stack) {
    stack = document.createElement('div');
    stack.className = 'tb-toast-stack';
    stack.setAttribute('aria-live', 'polite');
    document.body.append(stack);
  }
  return stack;
}

/** toast('Saved') or toast('Something failed', 'error') */
export function toast(message, type = 'success') {
  const item = document.createElement('div');
  item.className = `tb-toast tb-toast-${type}`;
  mount(item, html`<i class="fas ${type === 'error' ? 'fa-circle-exclamation' : 'fa-circle-check'}"></i><span>${message}</span>`);
  ensureStack().append(item);
  while (stack.children.length > 3) stack.firstChild.remove();
  setTimeout(() => item.classList.add('leaving'), 2800);
  setTimeout(() => item.remove(), 3200);
}
