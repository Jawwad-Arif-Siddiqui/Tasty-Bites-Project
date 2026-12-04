import { html, mount } from '../utils/dom.js';

const photo = (id) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&q=80&w=1400`;

const SLIDES = [
  { image: photo('1504674900247-0877df9cc836'), badge: 'Use code TASTY10', title: '10% off your first feast', text: 'Burgers, biryani, BBQ and more. Apply the code at checkout.', href: 'menu.html', button: 'Order now' },
  { image: photo('1555939594-58d7cb561ad1'), badge: 'Free delivery', title: 'BBQ night, delivery on us', text: 'Orders over Rs. 1,500 ship free. Fresh tikka and kababs await.', href: 'menu.html?type=bbq', button: 'Explore BBQ' },
  { image: photo('1563729784474-d77dbb933a9e'), badge: 'Sweet cravings', title: "Dessert o'clock", text: 'Cheesecakes, donuts and ice creams, delivered chilled.', href: 'menu.html?type=sweets', button: 'View sweets' },
];

/** Fading promo banner: autoplay every 5s, pauses on hover, dots and arrows. */
export function initPromoCarousel(root) {
  let index = 0;
  let paused = false;
  let timer;

  mount(root, html`
    ${SLIDES.map((s) => html`
      <div class="promo-slide" style="background-image:url('${s.image}')">
        <div class="promo-shade"></div>
        <div class="promo-copy"><span class="promo-badge">${s.badge}</span><h2>${s.title}</h2><p>${s.text}</p>
          <a href="${s.href}" class="btn tb-btn-primary">${s.button} <i class="fas fa-arrow-right"></i></a></div>
      </div>`)}
    <div class="promo-dots">${SLIDES.map((_, i) => html`<button type="button" data-go="${i}" aria-label="Slide ${i + 1}"></button>`)}</div>
    <button class="promo-arrow prev" type="button" data-step="-1" aria-label="Previous slide"><i class="fas fa-chevron-left"></i></button>
    <button class="promo-arrow next" type="button" data-step="1" aria-label="Next slide"><i class="fas fa-chevron-right"></i></button>
    <div class="promo-progress"></div>`);

  const slides = root.querySelectorAll('.promo-slide');
  const dots = root.querySelectorAll('.promo-dots button');
  const progress = root.querySelector('.promo-progress');

  function show(next) {
    index = (next + SLIDES.length) % SLIDES.length;
    slides.forEach((el, i) => el.classList.toggle('active', i === index));
    dots.forEach((el, i) => el.classList.toggle('active', i === index));
    progress.style.animation = 'none';
    void progress.offsetWidth;
    progress.style.animation = paused ? 'none' : '';
    clearTimeout(timer);
    if (!paused) timer = setTimeout(() => show(index + 1), 5000);
  }

  root.addEventListener('mouseenter', () => { paused = true; clearTimeout(timer); progress.style.animation = 'none'; });
  root.addEventListener('mouseleave', () => { paused = false; show(index); });
  root.addEventListener('click', (event) => {
    const dot = event.target.closest('[data-go]');
    const step = event.target.closest('[data-step]');
    if (dot) show(Number(dot.dataset.go));
    if (step) show(index + Number(step.dataset.step));
  });
  show(0);
}
