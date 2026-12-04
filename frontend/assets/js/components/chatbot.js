import { api } from '../api.js';
import { STORAGE_KEYS } from '../config.js';
import { cartLineFor, productUrl } from '../ui/foodCard.js';
import { foodImage } from '../ui/images.js';
import { toast } from '../ui/toast.js';
import { cart } from '../state/cart.js';
import { catalog } from '../state/catalog.js';
import { delegate, html, mount } from '../utils/dom.js';
import { inlineMarkdown, rs } from '../utils/format.js';
import { chefHat } from '../ui/icons.js';

const WELCOME = {
  role: 'bot',
  text: "Hi! 👋 I'm the **Tasty Bites assistant**. Ask me about our menu, offers, delivery or your orders, in English or Urdu. Tell me your mood or budget and I'll pick the perfect dish.",
  quick: ['Under Rs. 500', 'Something spicy', 'Best sellers', 'Desserts', 'For 4 people', 'Vegetarian options'],
};

function loadHistory() {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEYS.chat)) || { messages: [WELCOME], context: null };
  } catch {
    return { messages: [WELCOME], context: null };
  }
}

function suggestionCard(s, i) {
  return html`
    <div class="chat-card" style="--i:${i}" data-id="${s.id}">
      <div class="thumb">${foodImage(s.image_url, s.name, { category: s.category })}</div>
      <div class="info"><b>${s.name}</b><div class="why">${s.reason}</div>
        <span class="price">${rs(s.price)}${s.quantity ? html` <small class="muted">x ${s.quantity}</small>` : ''}</span></div>
      <div class="acts">
        <button type="button" class="add" data-action="chat-add" ${s.status === 'Sold Out' ? 'disabled' : ''}>Add</button>
        <a class="view" href="${productUrl(s)}">View</a>
      </div>
    </div>`;
}

function messageHtml(m) {
  if (m.role === 'user') return html`<div class="msg user">${m.text}</div>`;
  return html`
    <div class="msg bot">${inlineMarkdown(m.text)}</div>
    ${m.suggestions?.length ? html`<div class="chat-cards">${m.suggestions.map(suggestionCard)}</div>` : ''}
    ${m.combo ? html`<div class="chat-combo"><button type="button" class="btn tb-btn-primary btn-sm btn-block" data-action="chat-add-all" data-msg="${m.index}"><i class="fas fa-basket-shopping"></i> Add all to cart (${rs(m.combo)})</button></div>` : ''}`;
}

export function initChatbot() {
  let state = loadHistory();
  let busy = false;

  const fab = document.createElement('button');
  fab.className = 'chat-fab';
  fab.setAttribute('aria-label', 'Open food assistant');
  mount(fab, html`${chefHat(34)}<span class="dot"></span>`);

  const panel = document.createElement('section');
  panel.className = 'chat-panel';
  panel.setAttribute('aria-label', 'Food recommendation assistant');
  mount(panel, html`
    <header class="chat-head"><div class="chat-avatar">${chefHat(26)}</div><div><b>Tasty Assistant</b><small id="chatEngine"></small></div>
      <button type="button" class="icon-btn" data-action="chat-close" aria-label="Close chat"><i class="fas fa-xmark"></i></button></header>
    <div class="chat-body" id="chatBody" aria-live="polite"></div>
    <div class="chat-quick" id="chatQuick"></div>
    <form class="chat-form" id="chatForm" autocomplete="off">
      <input id="chatInput" type="text" maxlength="300" placeholder="Ask about menu, orders, offers..." aria-label="Your message">
      <button type="submit" aria-label="Send"><i class="fas fa-paper-plane"></i></button>
    </form>`);
  document.body.append(fab, panel);

  const body = panel.querySelector('#chatBody');
  const quick = panel.querySelector('#chatQuick');
  const input = panel.querySelector('#chatInput');
  const engineLabel = panel.querySelector('#chatEngine');
  const showEngine = (engine) => { engineLabel.textContent = engine === 'openai' ? 'Online · AI assistant powered by OpenAI' : 'Online · smart food recommendations'; };
  showEngine(catalog.config().chat_engine);

  const save = () => sessionStorage.setItem(STORAGE_KEYS.chat, JSON.stringify(state));
  const scroll = () => { body.scrollTop = body.scrollHeight; };

  function render() {
    state.messages.forEach((m, i) => { m.index = i; });
    mount(body, html`${state.messages.map(messageHtml)}`);
    const last = [...state.messages].reverse().find((m) => m.role === 'bot');
    mount(quick, html`${(last?.quick || []).map((q) => html`<button type="button" data-action="chat-quick">${q}</button>`)}`);
    scroll();
  }

  async function send(text) {
    const message = text.trim();
    if (!message || busy) return;
    busy = true;
    const history = state.messages.slice(-6).map((m) => ({ role: m.role, text: m.text }));
    state.messages.push({ role: 'user', text: message });
    render();
    body.insertAdjacentHTML('beforeend', '<div class="msg bot typing" id="typing"><i></i><i></i><i></i></div>');
    scroll();
    try {
      const [data] = await Promise.all([api.chat(message, state.context, history), new Promise((r) => setTimeout(r, 450))]);
      state.context = data.context;
      showEngine(data.engine);
      state.messages.push({ role: 'bot', text: data.reply, suggestions: data.suggestions, quick: data.quick_replies, combo: data.combo_total });
    } catch (error) {
      state.messages.push({ role: 'bot', text: `Sorry, I couldn't reach the kitchen right now. ${error.message}`, quick: WELCOME.quick });
    }
    busy = false;
    save();
    render();
  }

  const open = () => {
    panel.classList.add('open');
    fab.hidden = true;
    render();
    setTimeout(() => input.focus(), 350);
  };
  const close = () => { panel.classList.remove('open'); fab.hidden = false; };

  fab.addEventListener('click', open);
  document.addEventListener('keydown', (e) => e.key === 'Escape' && panel.classList.contains('open') && close());
  panel.querySelector('#chatForm').addEventListener('submit', (event) => {
    event.preventDefault();
    send(input.value);
    input.value = '';
  });

  const addToCart = (id, quantity = 1) => {
    const food = catalog.byId(id);
    if (!food || food.status === 'Sold Out') return false;
    cart.add(cartLineFor(food), quantity);
    return food;
  };

  delegate(panel, 'click', '[data-action]', (event, el) => {
    const action = el.dataset.action;
    if (action === 'chat-close') close();
    if (action === 'chat-quick') send(el.textContent);
    if (action === 'chat-add') {
      const card = el.closest('.chat-card');
      const quantity = Number(card.querySelector('.price small')?.textContent.replace(/\D/g, '')) || 1;
      const food = addToCart(card.dataset.id, quantity);
      if (food) { toast(`${food.name} added to cart`); el.textContent = 'Added ✓'; }
    }
    if (action === 'chat-add-all') {
      const message = state.messages[Number(el.dataset.msg)];
      let added = 0;
      message.suggestions.forEach((s) => { if (addToCart(s.id, s.quantity || 1)) added += 1; });
      toast(`${added} items added to your cart`);
    }
  });

  return { open, close };
}
