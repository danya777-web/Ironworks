// Workout history with search, date filter and "load more".
import { $, api, emptyState, errorState, fmtDate, fmtMins, fmtVol, fmtW, h, icon, toast } from '../lib.js';

const root = $('[data-history]');
const form = $('[data-history-filters]');
const count = $('[data-history-count]');
let page = 1;
let seq = 0;
let timer = null;

if (new URLSearchParams(location.search).has('deleted')) {
  toast('Workout deleted.');
  history.replaceState(null, '', '/app/history');
}

function row(w) {
  const d = new Date(w.startedAt);
  return h('a', { class: 'w-row', href: `/app/history/${w.id}` },
    h('div', { class: 'w-date' }, h('strong', {}, d.getDate()), h('span', {}, fmtDate(d, { month: 'short' }))),
    h('div', { style: { minWidth: '0' } },
      h('div', { class: 'w-title' }, w.title, w.prCount ? h('span', { class: 'badge badge-warning' }, icon('trophy'), `${w.prCount} PR`) : null),
      h('div', { class: 'w-meta' }, h('span', {}, icon('clock'), fmtMins(w.durationS)), h('span', {}, icon('list-checks'), `${w.setCount} sets`), h('span', {}, icon('activity'), fmtVol(w.volumeKg))),
      h('div', { class: 'w-exs' }, w.exerciseNames.join(', '))),
    h('span', { class: 'chev muted' }, icon('chevron-right')));
}

async function load(append = false) {
  const my = ++seq;
  const fd = new FormData(form);
  const params = new URLSearchParams({ page });
  for (const k of ['q', 'from', 'to']) if (fd.get(k)) params.set(k, fd.get(k));
  try {
    const data = await api(`/workouts?${params}`);
    if (my !== seq) return;
    const filtered = fd.get('q') || fd.get('from') || fd.get('to');
    count.textContent = data.total ? `${data.total} workout${data.total === 1 ? '' : 's'}${filtered ? ' match your filters' : ' finished'}.` : 'Every workout you have finished.';
    const list = append ? root.querySelector('.w-list') : h('div', { class: 'w-list' });
    list.append(...data.workouts.map(row));
    const more = data.page < data.pages ? h('button', { class: 'btn btn-secondary', type: 'button', style: { margin: '1rem auto 0', display: 'flex' }, onclick: (e) => { e.currentTarget.setAttribute('aria-busy', 'true'); page += 1; load(true); } }, 'Load more') : null;
    if (!data.total) {
      root.replaceChildren(filtered
        ? emptyState({ iconName: 'search', title: 'No workouts match', text: 'Try another word or a wider date range.' })
        : emptyState({ iconName: 'history', title: 'No workouts yet', text: 'When you finish a workout it appears here with every set you logged.', action: h('a', { class: 'btn btn-primary', href: '/app/workout' }, icon('play'), 'Start a workout') }));
      return;
    }
    root.replaceChildren(list, ...(more ? [more] : []));
  } catch (err) {
    root.replaceChildren(errorState(err.message, () => load(append)));
  }
}

form.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { page = 1; load(); }, 300); });
form.addEventListener('submit', (e) => e.preventDefault());
form.addEventListener('reset', () => setTimeout(() => { page = 1; load(); }));
load();
