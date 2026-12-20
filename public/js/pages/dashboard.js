// Dashboard: weekly numbers, training calendar, recent workouts and records.
import { $, api, toast, emptyState, errorState, fmtDate, fmtMins, fmtN, fmtVol, fmtW, h, icon, relTime, toUnit, unit } from '../lib.js';

const root = $('[data-dashboard]');

function stat(iconName, label, value, suffix) {
  return h('div', { class: 'stat' }, h('div', { class: 'stat-label' }, icon(iconName), label), h('div', { class: 'stat-value' }, value, suffix ? h('small', {}, suffix) : null));
}

function heatmap(days) {
  const counts = new Map(days.map((d) => [d.day, Number(d.count)]));
  const today = new Date();
  const start = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7) - 25 * 7); // Monday, 26 weeks ago
  const cells = [];
  for (let d = new Date(start); d <= today; d.setUTCDate(d.getUTCDate() + 1)) {
    const key = d.toISOString().slice(0, 10);
    const n = counts.get(key) || 0;
    cells.push(h('i', { 'data-l': Math.min(3, n), title: `${fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' })}: ${n ? `${n} workout${n > 1 ? 's' : ''}` : 'rest day'}` }));
  }
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  return [
    h('div', { class: 'heatmap', role: 'img', 'aria-label': `Training calendar: ${total} workouts in the last 26 weeks` }, cells),
    h('div', { class: 'heat-legend' }, 'Less', ...[0, 1, 2, 3].map((l) => h('i', { style: { background: `var(--heat-${l})` } })), 'More', h('span', { class: 'spacer' }), `${total} workouts in 26 weeks`),
  ];
}

function card(title, link, ...body) {
  return h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, title), h('span', { class: 'spacer' }), link), ...body);
}

async function load() {
  try {
    const [o, recent, rs] = await Promise.all([api('/stats/overview'), api('/workouts?page=1'), api('/routines')]);
    if (!o.totalWorkouts) return renderEmpty(rs.routines);
    const vol = toUnit(o.week.volumeKg);
    const left = h('div', { class: 'stack' },
      card('Training calendar', null, heatmap(o.heatmap)),
      card('Recent workouts', h('a', { href: '/app/history' }, 'All history'),
        h('ul', { class: 'list' }, recent.workouts.slice(0, 5).map((w) => h('li', { class: 'list-row' },
          h('div', { class: 'list-row-main' }, h('div', { class: 'list-row-title' }, h('a', { href: `/app/history/${w.id}` }, w.title)), h('div', { class: 'list-row-sub' }, `${relTime(w.startedAt)} · ${fmtMins(w.durationS)} · ${w.setCount} sets`)),
          w.prCount ? h('span', { class: 'badge badge-warning' }, icon('trophy'), `${w.prCount} PR`) : null,
          h('span', { class: 'list-row-value' }, fmtVol(w.volumeKg)))))));
    const right = h('div', { class: 'stack' },
      card('Latest records', h('a', { href: '/app/progress' }, 'Progress'),
        o.recentRecords.length
          ? h('ul', { class: 'list' }, o.recentRecords.map((r) => h('li', { class: 'list-row' },
            h('div', { class: 'list-row-main' }, h('div', { class: 'list-row-title' }, h('a', { href: `/app/progress?exercise=${r.exerciseId}` }, r.exercise)), h('div', { class: 'list-row-sub' }, `${fmtW(r.weightKg)} × ${r.reps} · ${fmtDate(r.achievedAt, { day: 'numeric', month: 'short' })}`)),
            h('span', { class: 'list-row-value', title: 'Estimated one-rep max' }, fmtW(r.valueKg)))))
          : h('p', { class: 'muted small' }, 'Records appear after your first finished workout.')),
      card('Muscles this week', null,
        o.muscles.length
          ? h('div', { class: 'bars' }, o.muscles.map((m) => h('div', { class: 'bar-row' }, h('span', {}, m.muscle), h('div', { class: 'bar-track' }, h('div', { class: 'bar-fill', style: { width: `${Math.round((m.sets / o.muscles[0].sets) * 100)}%` } })), h('span', { class: 'num muted', title: 'sets' }, m.sets))))
          : h('p', { class: 'muted small' }, 'No sets logged in the last 7 days.')),
      rs.routines.length ? card('Quick start', h('a', { href: '/app/routines' }, 'Routines'),
        h('ul', { class: 'list' }, rs.routines.slice(0, 3).map((r) => h('li', { class: 'list-row' },
          h('div', { class: 'list-row-main' }, h('div', { class: 'list-row-title' }, r.title), h('div', { class: 'list-row-sub' }, `${r.exerciseCount} exercises${r.lastUsed ? ` · last ${relTime(r.lastUsed)}` : ''}`)),
          h('button', { class: 'btn btn-secondary btn-sm', type: 'button', disabled: !Number(r.exerciseCount), onclick: (e) => start(e.currentTarget, r.id) }, icon('play'), 'Start'))))) : null);
    root.replaceChildren(
      h('div', { class: 'stats' },
        stat('calendar', 'Workouts this week', o.week.workouts),
        stat('list-checks', 'Sets this week', o.week.sets),
        stat('activity', 'Volume this week', vol >= 10000 ? `${(vol / 1000).toFixed(1)}k` : fmtN(vol), unit),
        stat('flame', 'Weekly streak', o.streakWeeks, o.streakWeeks === 1 ? 'week' : 'weeks')),
      h('div', { class: 'dash-grid dash-swap' }, right, left));
  } catch (err) {
    root.replaceChildren(errorState(err.message, load));
  }
}

function renderEmpty(routines) {
  root.replaceChildren(
    h('div', { class: 'stats' }, stat('calendar', 'Workouts this week', 0), stat('list-checks', 'Sets this week', 0), stat('activity', 'Volume this week', 0, unit), stat('flame', 'Weekly streak', 0, 'weeks')),
    h('div', { style: { marginTop: '1rem' } }, emptyState({
      iconName: 'dumbbell', title: 'Log your first workout',
      text: routines.length ? 'Start one of your routines, or an empty workout, and your stats will appear here.' : 'Create a routine with the exercises you do, or start an empty workout and add exercises as you go.',
      action: h('div', { class: 'row', style: { justifyContent: 'center' } }, h('a', { class: 'btn btn-primary', href: '/app/workout' }, icon('play'), 'Start a workout'), h('a', { class: 'btn btn-secondary', href: '/app/routines' }, 'Create a routine')),
    })));
}

async function start(btn, routineId) {
  btn.setAttribute('aria-busy', 'true');
  try {
    await api('/workouts', { method: 'POST', body: { routineId } });
  } catch (err) {
    if (err.status !== 409) { btn.removeAttribute('aria-busy'); return toast(err.message, { type: 'error' }); }
  }
  location.href = '/app/workout';
}

load();
