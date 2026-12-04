import { raw } from '../utils/dom.js';

/** A white chef's hat (toque). Used as the icon of the food assistant. */
export function chefHat(size = 24) {
  return raw(`<svg class="chef-icon" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <circle cx="19" cy="25" r="12" fill="#fff"/><circle cx="32" cy="19" r="14" fill="#fff"/><circle cx="45" cy="25" r="12" fill="#fff"/>
    <rect x="17" y="27" width="30" height="22" rx="3" fill="#fff"/>
    <rect x="17" y="47" width="30" height="10" rx="3.5" fill="#fff"/>
    <path d="M25 33v11M32 31v13M39 33v11M17 49.5h30" stroke="rgba(31,36,48,.2)" stroke-width="2.2" stroke-linecap="round" fill="none"/></svg>`);
}
