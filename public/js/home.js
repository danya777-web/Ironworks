// Home page: the interactive plate calculator in the hero.
import { computePlates, describePlates, drawBarbell } from './plates.js';

const box = document.querySelector('[data-hero-bar]');
if (box) {
  const bar = 20;
  let total = 100;
  const el = box.querySelector('[data-barbell]');
  const update = (animate) => {
    const r = computePlates(total, bar, 'kg');
    box.querySelector('[data-total]').textContent = String(total);
    box.querySelector('[data-per-side]').textContent = describePlates(r, 'kg');
    el.setAttribute('aria-label', `${total} kg barbell. ${describePlates(r, 'kg')}`);
    drawBarbell(el, r, { animate });
  };
  box.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
    total = Math.min(300, Math.max(bar, total + Number(b.dataset.step)));
    update(true);
  }));
  // Signature moment: plates slide on when the page loads.
  el._plates = [];
  update(!matchMedia('(prefers-reduced-motion: reduce)').matches);
}
