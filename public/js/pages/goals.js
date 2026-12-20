// Goals: target weights per exercise with progress bars.
import { $, api, busy, confirmDialog, emptyState, errorState, exercisePicker, fmtDate, fmtW, h, icon, showFieldErrors, toKg, toast, unit } from '../lib.js';

const root = $('[data-goals]');
const dialog = $('#new-goal');
const form = $('[data-goal-form]');
const pickBtn = $('[data-pick-exercise]');
const bestHint = $('[data-goal-best]');

async function load() {
  try {
    const { goals } = await api('/goals');
    if (!goals.length) {
      root.replaceChildren(emptyState({ iconName: 'target', title: 'Set your first goal', text: 'For example: bench press 80 kg by June. Your progress bar fills up as your best lift improves.', action: h('button', { class: 'btn btn-primary', type: 'button', onclick: openNew }, icon('plus'), 'New goal') }));
      return;
    }
    const open = goals.filter((g) => !g.achievedAt);
    const done = goals.filter((g) => g.achievedAt);
    root.replaceChildren(
      open.length ? h('ul', { class: 'card-grid' }, open.map(card)) : h('p', { class: 'muted' }, 'All your goals are reached. Set a new one.'),
      done.length ? h('h2', { style: { marginTop: '2rem' } }, 'Reached') : null,
      done.length ? h('ul', { class: 'card-grid' }, done.map(card)) : null);
  } catch (err) {
    root.replaceChildren(errorState(err.message, load));
  }
}

function card(g) {
  const best = g.bestKg ?? 0;
  const pct = Math.min(100, Math.round((best / g.targetKg) * 100));
  const daysLeft = g.targetDate ? Math.ceil((new Date(g.targetDate) - new Date()) / 86400000) : null;
  return h('li', { class: `card goal ${g.achievedAt ? 'done' : ''}` },
    h('div', { class: 'goal-top' }, h('h3', {}, g.exercise), h('span', { class: 'spacer' }),
      g.achievedAt ? h('span', { class: 'badge badge-success' }, icon('check'), 'Reached') : daysLeft !== null ? h('span', { class: `badge ${daysLeft < 0 ? 'badge-danger' : ''}` }, daysLeft < 0 ? 'Date passed' : `${daysLeft} days left`) : null,
      h('button', { class: 'btn btn-ghost btn-icon btn-sm', type: 'button', 'aria-label': `Delete goal for ${g.exercise}`, onclick: () => remove(g) }, icon('trash-2'))),
    h('div', { class: 'row', style: { alignItems: 'baseline', gap: '.4rem' } }, h('span', { class: 'stat-value', style: { fontSize: '1.5rem' } }, fmtW(best, false)), h('span', { class: 'muted' }, `of ${fmtW(g.targetKg)}`), h('span', { class: 'spacer' }), h('span', { class: 'num muted small' }, `${pct}%`)),
    h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': pct, 'aria-label': `${g.exercise} goal progress` }, h('span', { style: { width: `${pct}%` } })),
    h('div', { class: 'muted small' }, g.achievedAt ? `Reached on ${fmtDate(g.achievedAt)}` : g.targetDate ? `Target date: ${fmtDate(g.targetDate)}` : `Set on ${fmtDate(g.createdAt)}`));
}

function openNew() {
  form.reset();
  form.elements.exerciseId.value = '';
  $('#g-ex-name').textContent = 'Choose an exercise';
  bestHint.textContent = '';
  showFieldErrors(form, {});
  dialog.showModal();
}

pickBtn.addEventListener('click', async () => {
  const ex = await exercisePicker({ title: 'Choose an exercise' });
  if (!ex) return;
  form.elements.exerciseId.value = ex.id;
  $('#g-ex-name').textContent = ex.name;
  bestHint.textContent = '';
  try {
    const s = await api(`/stats/exercise/${ex.id}`);
    bestHint.textContent = s.records.weight ? `Your best so far: ${fmtW(s.records.weight.valueKg)} × ${s.records.weight.reps}.` : 'You have not logged this exercise yet.';
  } catch { /* hint is optional */ }
});

async function remove(g) {
  if (!(await confirmDialog(`Delete the ${g.exercise} goal?`, { title: 'Delete goal?', confirmText: 'Delete', danger: true }))) return;
  try {
    await api(`/goals/${g.id}`, { method: 'DELETE' });
    load();
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
}

document.querySelectorAll('[data-new-goal]').forEach((b) => b.addEventListener('click', openNew));
form.addEventListener('submit', async (e) => {
  if (e.submitter?.value !== 'save') return;
  e.preventDefault();
  const fd = new FormData(form);
  const errors = {};
  if (!fd.get('exerciseId')) errors.exerciseId = 'Choose an exercise.';
  if (!(Number(fd.get('target')) > 0)) errors.targetKg = `Enter a target in ${unit}.`;
  if (Object.keys(errors).length) return showFieldErrors(form, errors);
  try {
    await busy(form.querySelector('[data-save]'), () => api('/goals', { method: 'POST', body: { exerciseId: Number(fd.get('exerciseId')), targetKg: Math.round(toKg(Number(fd.get('target'))) * 100) / 100, targetDate: fd.get('targetDate') || null } }));
    dialog.close();
    toast('Goal saved.');
    load();
  } catch (err) {
    showFieldErrors(form, err.fields || { targetKg: err.message });
  }
});

load();
