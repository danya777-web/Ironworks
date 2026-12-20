// Progress per exercise: record tiles, a line chart with crosshair tooltip, and a table view.
import { $, api, errorState, fmtDate, fmtN, fmtVol, fmtW, h, icon, round1, svg, toUnit, unit } from '../lib.js';

const root = $('[data-progress]');
const select = $('[data-progress-select]');
const metricBox = $('[data-metric]');
const LABEL = { e1rm: 'Estimated 1RM', topWeight: 'Top weight', volume: 'Volume' };
let data = null;
let metric = 'e1rm';
let seq = 0;

function niceTicks(min, max, count = 4) {
  if (min === max) { min -= 1; max += 1; }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const lo = Math.floor(min / step) * step;
  const ticks = [];
  for (let v = lo; v <= max + step * 0.001; v += step) ticks.push(Math.round(v * 1000) / 1000);
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

function chart(points, width) {
  // Drawn at the container's real width so axis text keeps its size on phones.
  const W = Math.max(300, Math.round(width)), H = W < 500 ? 240 : 300, L = 44, R = 12, T = 16, B = 30;
  const vals = points.map((p) => toUnit(p[metric]));
  const ticks = niceTicks(Math.min(...vals) * (metric === 'volume' ? 0.9 : 0.97), Math.max(...vals) * 1.02);
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];
  const t0 = new Date(points[0].date).getTime(), t1 = new Date(points[points.length - 1].date).getTime();
  const x = (t) => (t1 === t0 ? (L + W - R) / 2 : L + ((t - t0) / (t1 - t0)) * (W - L - R));
  const y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const pts = points.map((p, i) => ({ p, v: vals[i], cx: x(new Date(p.date).getTime()), cy: y(vals[i]) }));
  const best = pts.reduce((a, b) => (b.v > a.v ? b : a));
  const line = pts.map((q, i) => `${i ? 'L' : 'M'}${q.cx.toFixed(1)},${q.cy.toFixed(1)}`).join('');
  const xticks = [...new Set(W < 500 ? [0, pts.length - 1] : [0, Math.round(pts.length / 3), Math.round((2 * pts.length) / 3), pts.length - 1])].filter((i) => i < pts.length);
  const hover = svg('g', { visibility: 'hidden' }, svg('line', { class: 'hover-line', y1: T, y2: H - B }), svg('circle', { class: 'dot', r: 6 }));
  const el = svg('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${LABEL[metric]} over ${pts.length} sessions, from ${fmtN(vals[0])} to ${fmtN(vals[vals.length - 1])} ${unit}. Best ${round1(best.v)} ${unit}.`, tabindex: 0 },
    svg('g', { class: 'grid' }, ticks.map((t) => svg('line', { x1: L, x2: W - R, y1: y(t), y2: y(t) }))),
    svg('g', { class: 'axis' },
      ticks.map((t) => svg('text', { x: L - 8, y: y(t) + 4, 'text-anchor': 'end' }, fmtN(t))),
      xticks.map((i) => svg('text', { x: pts[i].cx, y: H - 8, 'text-anchor': i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle' }, fmtDate(pts[i].p.date, { day: 'numeric', month: 'short' })))),
    pts.length > 1 ? svg('path', { class: 'area', d: `${line}L${pts[pts.length - 1].cx},${H - B}L${pts[0].cx},${H - B}Z` }) : null,
    svg('path', { class: 'line', d: line }),
    pts.length <= 40 ? pts.map((q) => svg('circle', { class: q === best ? 'dot dot-pr' : 'dot', cx: q.cx, cy: q.cy, r: q === best ? 6 : 4 })) : svg('circle', { class: 'dot dot-pr', cx: best.cx, cy: best.cy, r: 6 }),
    hover,
    svg('rect', { x: L, y: T, width: W - L - R, height: H - T - B, fill: 'transparent' }));
  const tip = h('div', { class: 'chart-tip', hidden: true });
  const wrap = h('div', { class: 'chart-wrap' }, el, tip);
  let idx = -1;
  const show = (i) => {
    idx = Math.max(0, Math.min(pts.length - 1, i));
    const q = pts[idx];
    hover.setAttribute('visibility', 'visible');
    hover.firstChild.setAttribute('x1', q.cx); hover.firstChild.setAttribute('x2', q.cx);
    hover.lastChild.setAttribute('cx', q.cx); hover.lastChild.setAttribute('cy', q.cy);
    const box = el.getBoundingClientRect();
    tip.hidden = false;
    tip.textContent = `${fmtDate(q.p.date, { day: 'numeric', month: 'short', year: 'numeric' })} · ${fmtN(round1(q.v))} ${unit}${q === best ? ' · best' : ''}`;
    const half = tip.offsetWidth / 2;
    tip.style.left = `${Math.min(box.width - half, Math.max(half, (q.cx / W) * box.width))}px`;
    tip.style.top = `${(q.cy / H) * box.height - 10}px`;
  };
  const hide = () => { hover.setAttribute('visibility', 'hidden'); tip.hidden = true; };
  el.addEventListener('pointermove', (e) => {
    const box = el.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    let nearest = 0;
    pts.forEach((q, i) => { if (Math.abs(q.cx - px) < Math.abs(pts[nearest].cx - px)) nearest = i; });
    show(nearest);
  });
  el.addEventListener('pointerleave', hide);
  el.addEventListener('blur', hide);
  el.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); show((idx < 0 ? pts.length : idx) + (e.key === 'ArrowRight' ? 1 : -1)); }
  });
  return wrap;
}

function tile(iconName, label, value, sub) {
  return h('div', { class: 'stat' }, h('div', { class: 'stat-label' }, icon(iconName), label), h('div', { class: 'stat-value' }, value), sub ? h('div', { class: 'muted small' }, sub) : null);
}

function render() {
  const { points, records, exercise } = data;
  const rec = (k) => records[k];
  const head = h('div', { class: 'stats', style: { marginBottom: '1rem' } },
    tile('trophy', 'Heaviest lift', rec('weight') ? fmtW(rec('weight').valueKg) : '–', rec('weight') ? `× ${rec('weight').reps} · ${fmtDate(rec('weight').achievedAt)}` : null),
    tile('zap', 'Best estimated 1RM', rec('e1rm') ? fmtW(rec('e1rm').valueKg) : '–', rec('e1rm') ? `${fmtW(rec('e1rm').weightKg)} × ${rec('e1rm').reps}` : null),
    tile('calendar', 'Sessions', points.length, points.length ? `Since ${fmtDate(points[0].date)}` : null),
    tile('trending-up', 'Change in e1RM', points.length > 1 ? `${points[points.length - 1].e1rm - points[0].e1rm >= 0 ? '+' : '−'}${fmtW(Math.abs(points[points.length - 1].e1rm - points[0].e1rm))}` : '–', points.length > 1 ? 'first to latest session' : 'needs two sessions'));
  if (!points.length) {
    root.replaceChildren(head, h('p', { class: 'muted' }, 'No finished sets for this exercise yet.'));
    return;
  }
  const table = h('details', { style: { marginTop: '1rem' } }, h('summary', { style: { cursor: 'pointer', fontWeight: '600' } }, 'Show as table'),
    h('div', { class: 'table-wrap', style: { marginTop: '.75rem' } }, h('table', { class: 'table' },
      h('caption', { class: 'visually-hidden' }, `${exercise.name} sessions`),
      h('thead', {}, h('tr', {}, ['Date', 'Est. 1RM', 'Top weight', 'Volume', 'Sets'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, [...points].reverse().map((p) => h('tr', {}, h('td', {}, h('a', { href: `/app/history/${p.workoutId}` }, fmtDate(p.date))), h('td', { class: 'num' }, fmtW(p.e1rm)), h('td', { class: 'num' }, fmtW(p.topWeight)), h('td', { class: 'num' }, fmtVol(p.volume)), h('td', { class: 'num' }, p.sets)))))));
  root.replaceChildren(head,
    h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, `${LABEL[metric]} – ${exercise.name}`), h('span', { class: 'spacer' }), h('span', { class: 'muted small' }, `${unit} per session · the dark dot is your best`)), h('div', { 'data-chart': '' })),
    table);
  drawChart();
}

function drawChart() {
  const slot = root.querySelector('[data-chart]');
  if (slot && data?.points.length) slot.replaceChildren(chart(data.points, slot.clientWidth));
}
let resizeT = null;
window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(drawChart, 150); });

async function load() {
  const my = ++seq;
  root.setAttribute('aria-busy', 'true');
  try {
    const d = await api(`/stats/exercise/${select.value}`);
    if (my !== seq) return;
    data = d;
    history.replaceState(null, '', `/app/progress?exercise=${select.value}`);
    render();
  } catch (err) {
    root.replaceChildren(errorState(err.message, load));
  } finally {
    root.removeAttribute('aria-busy');
  }
}

select.addEventListener('change', load);
metricBox.addEventListener('change', (e) => { metric = e.target.value; if (data) render(); });
load();
