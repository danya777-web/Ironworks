// Plate calculator and the animated barbell drawing (the signature element).
import { svg } from './lib.js';

export { computePlates, describePlates } from './plate-math.js';

/** Draw the bar with plates. New plates slide on from the sleeve ends. */
export function drawBarbell(el, r, { animate = true } = {}) {
  const prev = el._plates || [];
  const next = r.plates.map((p) => p.w);
  let same = 0;
  while (same < prev.length && same < next.length && prev[same] === next[same]) same++;
  el._plates = next;

  const cy = 110;
  const total = r.plates.reduce((n, p) => n + p.t + 2, 0);
  const scale = total > 128 ? 128 / total : 1; // keep many plates on the sleeve
  const parts = [
    svg('rect', { x: 14, y: cy - 6, width: 612, height: 12, rx: 6, fill: 'var(--bar)' }),
    svg('rect', { x: 196, y: cy - 4, width: 248, height: 8, fill: 'var(--bar)', opacity: 0.6 }),
    svg('rect', { x: 142, y: cy - 14, width: 12, height: 28, rx: 3, fill: 'var(--ink-3)' }),
    svg('rect', { x: 486, y: cy - 14, width: 12, height: 28, rx: 3, fill: 'var(--ink-3)' }),
  ];
  let offset = 0;
  r.plates.forEach((p, i) => {
    const t = p.t * scale;
    const common = { y: cy - p.h / 2, width: t, height: p.h, rx: Math.min(6, t / 3), fill: p.fill, stroke: p.stroke ? 'var(--line-strong)' : 'rgba(0,0,0,.18)', 'stroke-width': 1 };
    const left = svg('rect', { ...common, x: 140 - offset - t, class: 'plate' });
    const right = svg('rect', { ...common, x: 500 + offset, class: 'plate' });
    if (animate && i >= same) {
      left.classList.add('plate-enter');
      left.style.setProperty('--from', '-60px');
      right.classList.add('plate-enter');
      right.style.setProperty('--from', '60px');
      left.style.transitionDelay = right.style.transitionDelay = `${(i - same) * 45}ms`;
    }
    parts.push(left, right);
    offset += t + 2 * scale;
  });
  el.replaceChildren(...parts);
  if (animate) requestAnimationFrame(() => requestAnimationFrame(() => el.querySelectorAll('.plate-enter').forEach((p) => p.classList.remove('plate-enter'))));
}
