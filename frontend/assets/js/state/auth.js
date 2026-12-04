import { STORAGE_KEYS } from '../config.js';

/** Login session (token + user) kept in localStorage so it survives page loads. */
const listeners = new Set();

function read() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.auth)) || null;
  } catch {
    return null;
  }
}

let session = read();

function notify() {
  listeners.forEach((fn) => fn(session));
}

export const auth = {
  token: () => session?.token || null,
  user: () => session?.user || null,
  isLoggedIn: () => Boolean(session?.token),
  isAdmin: () => session?.user?.role === 'admin',
  set(newSession) {
    session = newSession;
    localStorage.setItem(STORAGE_KEYS.auth, JSON.stringify(session));
    notify();
  },
  updateUser(user) {
    if (session) this.set({ ...session, user });
  },
  clear() {
    session = null;
    localStorage.removeItem(STORAGE_KEYS.auth);
    notify();
  },
  onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

/** Send visitors to the login page (and back again afterwards) when a page needs an account. */
export function requireLogin() {
  if (auth.isLoggedIn()) return true;
  sessionStorage.setItem(STORAGE_KEYS.redirect, location.pathname.split('/').pop() + location.search);
  location.href = 'login.html';
  return false;
}
