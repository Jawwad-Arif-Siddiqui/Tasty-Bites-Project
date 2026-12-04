import { html, mount } from '../utils/dom.js';

/**
 * Opens a modal dialog. `content` is a safe HTML string from the `html` helper.
 * Returns { el, close }. Closing restores focus to the element that opened it.
 */
export function openDialog({ content, wide = false, label = 'Dialog', dismissible = true, onClose }) {
  const opener = document.activeElement;
  const backdrop = document.createElement('div');
  backdrop.className = 'dialog-backdrop';
  mount(backdrop, html`<div class="dialog${wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-label="${label}">${content}</div>`);
  document.body.append(backdrop);
  document.body.style.overflow = 'hidden';

  const close = () => {
    document.removeEventListener('keydown', onKey);
    backdrop.remove();
    if (!document.querySelector('.dialog-backdrop')) document.body.style.overflow = '';
    opener?.focus?.();
    onClose?.();
  };
  function onKey(event) {
    if (event.key === 'Escape' && dismissible) close();
  }
  document.addEventListener('keydown', onKey);
  if (dismissible) backdrop.addEventListener('mousedown', (event) => event.target === backdrop && close());
  backdrop.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', close));
  backdrop.querySelector('input, textarea, select, button:not([data-close])')?.focus();
  return { el: backdrop, close };
}

/** Promise-based replacement for window.confirm. */
export function confirmDialog({ title, text, confirmLabel = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    let answer = false;
    const dialog = openDialog({
      label: title,
      onClose: () => resolve(answer),
      content: html`
        <div class="dialog-body center" style="padding-top:28px">
          <div style="font-size:2.4rem">${danger ? '🗑️' : '❓'}</div>
          <h3 style="margin:8px 0">${title}</h3>
          <p class="muted">${text}</p>
        </div>
        <div class="dialog-foot" style="justify-content:center">
          <button class="btn btn-outline" data-close>Cancel</button>
          <button class="btn ${danger ? '' : 'tb-btn-primary'}" id="confirmYes" style="${danger ? 'background:#e53935;color:#fff' : ''}">${confirmLabel}</button>
        </div>`,
    });
    dialog.el.querySelector('#confirmYes').addEventListener('click', () => {
      answer = true;
      dialog.close();
    });
  });
}
