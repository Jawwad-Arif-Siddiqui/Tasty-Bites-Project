import { api } from '../api.js';
import { STORAGE_KEYS } from '../config.js';
import { auth } from '../state/auth.js';
import { initImageStates } from '../ui/images.js';
import { toast } from '../ui/toast.js';
import { $, $$ } from '../utils/dom.js';

/** Shared by login.html and register.html. The page chooses its mode with <body data-page="login|register">. */
function afterLogin(user) {
  const saved = sessionStorage.getItem(STORAGE_KEYS.redirect);
  sessionStorage.removeItem(STORAGE_KEYS.redirect);
  location.href = saved || (user.role === 'admin' ? 'admin.html' : 'index.html');
}

function showError(form, message, field) {
  const box = $('#formError', form);
  box.textContent = message;
  box.hidden = false;
  $$('.input', form).forEach((el) => el.classList.toggle('invalid', field && el.name === field));
}

function setBusy(button, busy, label) {
  button.disabled = busy;
  button.innerHTML = busy ? '<span class="spinner"></span> Please wait...' : label;
}

function init() {
  initImageStates();
  if (auth.isLoggedIn()) return afterLogin(auth.user());

  const form = $('#authForm');
  const button = $('#submitBtn', form);
  const label = button.innerHTML;
  const isRegister = document.body.dataset.page === 'register';

  $$('[data-toggle-password]').forEach((toggle) => toggle.addEventListener('click', () => {
    const input = $('#password');
    input.type = input.type === 'password' ? 'text' : 'password';
    toggle.querySelector('i').className = `far ${input.type === 'password' ? 'fa-eye' : 'fa-eye-slash'}`;
  }));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    $('#formError', form).hidden = true;
    const data = Object.fromEntries(new FormData(form));
    setBusy(button, true, label);
    try {
      const result = isRegister ? await api.register(data) : await api.login(data);
      auth.set({ token: result.token, user: result.user });
      toast(isRegister ? 'Account created. Welcome to Tasty Bites!' : `Welcome back, ${result.user.first_name}!`);
      setTimeout(() => afterLogin(result.user), 500);
    } catch (error) {
      showError(form, error.message, error.field);
      setBusy(button, false, label);
    }
  });
}

init();
