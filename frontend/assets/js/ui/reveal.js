/** Fades elements with the `reveal` class in as they scroll into view (including ones added later). */
export function initReveal() {
  if (!('IntersectionObserver' in window)) {
    document.querySelectorAll('.reveal').forEach((el) => el.classList.add('in'));
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('in');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

  const scan = () => document.querySelectorAll('.reveal:not(.in)').forEach((el) => observer.observe(el));
  scan();
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
}

/** Counts numbers up from 0 when they scroll into view. Usage: <span data-count="36" data-decimals="0"> */
export function initCountUp(root = document) {
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  root.querySelectorAll('[data-count]').forEach((el) => {
    const target = Number(el.dataset.count);
    const decimals = Number(el.dataset.decimals || 0);
    const suffix = el.dataset.suffix || '';
    const prefix = el.dataset.prefix || '';
    const show = (value) => {
      el.textContent = prefix + value.toLocaleString('en-PK', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + suffix;
    };
    if (reduce || !('IntersectionObserver' in window)) return show(target);
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const start = performance.now();
      const tick = (now) => {
        const progress = Math.min(1, (now - start) / 1400);
        show(target * (1 - (1 - progress) ** 3));
        if (progress < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, { threshold: 0.4 });
    observer.observe(el);
  });
}
