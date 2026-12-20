// Live workout logger: log sets, plate calculator, rest timer, PR detection, finish.
import {
  $, api, busy, config, confirmDialog, e1rm, emptyState, errorState, exercisePicker, fmtDuration, fmtRest, fmtVol, fmtW, formDialog,
  h, icon, repRange, round1, thumb, toKg, toast, toUnit, unit, weightStep,
} from '../lib.js';
import { computePlates, describePlates, drawBarbell } from '../plates.js';

const root = $('[data-logger]');
const workoutId = Number(root.dataset.workoutId);
const barUnit = Math.round(toUnit(config.barKg ?? 20) * 2) / 2;
const prSets = new Set(); // set ids that beat a record during this session
let w = null;
let clockTimer = null;

// ---------- Rest timer (kept across reloads in sessionStorage) ----------
const REST_KEY = `iw.rest.${workoutId}`;
const rest = { end: 0, total: 0, timer: null, el: null };
function store(v) { try { v ? sessionStorage.setItem(REST_KEY, JSON.stringify(v)) : sessionStorage.removeItem(REST_KEY); } catch { /* storage unavailable */ } }
function startRest(seconds) {
  if (!seconds) return;
  rest.total = seconds;
  rest.end = Date.now() + seconds * 1000;
  store({ end: rest.end, total: rest.total });
  tickRest();
}
function stopRest() {
  rest.end = 0;
  store(null);
  clearInterval(rest.timer);
  rest.timer = null;
  rest.el?.remove();
  rest.el = null;
}
function tickRest() {
  if (!rest.el) {
    rest.el = h('div', { class: 'rest-bar', role: 'timer', 'aria-label': 'Rest timer' },
      icon('timer'), h('span', { class: 'rest-time', 'data-rest-time': '' }), h('div', { class: 'rest-track' }, h('div', { class: 'rest-fill', 'data-rest-fill': '' })),
      h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => { rest.end += 30000; rest.total += 30; store({ end: rest.end, total: rest.total }); update(); } }, '+30 s'),
      h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: stopRest }, icon('skip-forward'), 'Skip'));
    root.append(rest.el);
  }
  const update = () => {
    const left = Math.ceil((rest.end - Date.now()) / 1000);
    if (left <= 0) {
      stopRest();
      navigator.vibrate?.([200, 100, 200]);
      toast('Rest is over. Time for the next set.', { iconName: 'timer' });
      return;
    }
    rest.el.querySelector('[data-rest-time]').textContent = fmtRest(left);
    rest.el.querySelector('[data-rest-fill]').style.width = `${(left / rest.total) * 100}%`;
  };
  update();
  clearInterval(rest.timer);
  rest.timer = setInterval(update, 1000);
}

// ---------- Rendering ----------
const r2 = (n) => Math.round(n * 100) / 100;
function suggested(ex) {
  const work = ex.sets.filter((s) => !s.isWarmup);
  const last = ex.sets[ex.sets.length - 1];
  const prev = ex.previous[work.length] || ex.previous[ex.previous.length - 1];
  return {
    weight: last ? r2(toUnit(last.weightKg)) : prev ? r2(toUnit(prev.weightKg)) : barUnit,
    reps: last ? last.reps : prev ? prev.reps : ex.repsMax || ex.repsMin || 8,
  };
}

function stepper(id, label, value, step, attrs) {
  const input = h('input', { class: 'input', id, type: 'number', inputmode: attrs.decimal ? 'decimal' : 'numeric', value, min: 0, step: attrs.decimal ? 'any' : 1, 'aria-label': label, required: true });
  const bump = (d) => { const v = Math.max(attrs.min ?? 0, r2((Number(input.value) || 0) + d)); input.value = v; input.dispatchEvent(new Event('input')); };
  return {
    input,
    el: h('div', { class: 'field' }, h('label', { for: id }, label),
      h('div', { class: 'stepper' }, h('button', { type: 'button', 'aria-label': `Decrease ${label.toLowerCase()}`, onclick: () => bump(-step) }, icon('minus')), input, h('button', { type: 'button', 'aria-label': `Increase ${label.toLowerCase()}`, onclick: () => bump(step) }, icon('plus')))),
  };
}

function setRow(ex, s, i) {
  const workIndex = ex.sets.slice(0, i + 1).filter((x) => !x.isWarmup).length - 1;
  const prev = s.isWarmup ? null : ex.previous[workIndex];
  return h('tr', { class: `set-done ${s.isWarmup ? 'set-warm' : ''}` },
    h('td', { class: 'col-n', title: s.isWarmup ? 'Warm-up set' : null }, s.isWarmup ? 'W' : workIndex + 1),
    h('td', { class: 'col-prev' }, prev ? `${fmtW(prev.weightKg, false)} × ${prev.reps}` : '–'),
    h('td', {}, h('strong', {}, fmtW(s.weightKg)), prSets.has(s.id) ? h('span', { class: 'pr-flag', style: { marginLeft: '.4rem' } }, icon('trophy'), 'PR') : null),
    h('td', {}, s.reps),
    h('td', {}, s.rpe ?? '–'),
    h('td', { class: 'col-act' },
      h('button', { class: 'btn btn-ghost btn-icon btn-sm', type: 'button', 'aria-label': `Edit set ${i + 1}`, onclick: () => editSet(ex, s) }, icon('pencil')),
      h('button', { class: 'btn btn-ghost btn-icon btn-sm', type: 'button', 'aria-label': `Delete set ${i + 1}`, onclick: () => deleteSet(s) }, icon('trash-2'))));
}

function exerciseBlock(ex) {
  const sug = suggested(ex);
  const wIn = stepper(`w-${ex.id}`, `Weight (${unit})`, sug.weight, weightStep, { decimal: true });
  const rIn = stepper(`r-${ex.id}`, 'Reps', sug.reps, 1, { min: 1 });
  const rpe = h('select', { class: 'select', id: `rpe-${ex.id}`, style: { height: '46px' } }, h('option', { value: '' }, '–'), [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((v) => h('option', { value: v }, v)));
  const warm = h('input', { type: 'checkbox' });
  const platesSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  platesSvg.setAttribute('class', 'barbell');
  platesSvg.setAttribute('viewBox', '0 0 640 220');
  platesSvg.setAttribute('role', 'img');
  platesSvg.style.maxWidth = '360px';
  const platesText = h('span', { class: 'muted small' });
  const updatePlates = (animate = true) => {
    const r = computePlates(Number(wIn.input.value), barUnit, unit);
    const txt = describePlates(r, unit);
    platesText.textContent = txt;
    platesSvg.setAttribute('aria-label', `${wIn.input.value} ${unit}. ${txt}`);
    drawBarbell(platesSvg, r, { animate });
  };
  wIn.input.addEventListener('input', () => updatePlates(true));
  const logBtn = h('button', { class: 'btn btn-primary log-btn', type: 'submit', style: { height: '46px' } }, icon('check'), 'Log set');
  const form = h('form', { class: 'set-input', novalidate: true, onsubmit: (e) => { e.preventDefault(); logSet(ex, { weight: wIn.input.value, reps: rIn.input.value, rpe: rpe.value, isWarmup: warm.checked }, logBtn); } },
    wIn.el, rIn.el, h('div', { class: 'field rpe-field' }, h('label', { for: `rpe-${ex.id}` }, 'RPE'), rpe), logBtn);

  const targets = ex.targetSets ? `${ex.targetSets} × ${repRange(ex.repsMin, ex.repsMax)} · rest ${fmtRest(ex.restSeconds)}` : `Rest ${fmtRest(ex.restSeconds || 90)}`;
  const done = ex.sets.filter((s) => !s.isWarmup).length;
  const block = h('section', { class: 'ex-block', id: `ex-${ex.id}`, 'aria-labelledby': `exh-${ex.id}` },
    h('div', { class: 'ex-block-head' }, thumb(ex.name, ex.imageUrl),
      h('div', { style: { flex: '1', minWidth: '0' } }, h('h2', { id: `exh-${ex.id}` }, h('a', { href: `/exercises/${ex.slug}`, target: '_blank', rel: 'noopener' }, ex.name)), h('div', { class: 'sub num' }, targets)),
      ex.targetSets ? h('span', { class: `badge ${done >= ex.targetSets ? 'badge-success' : ''} num` }, `${done}/${ex.targetSets}`) : null,
      h('button', { class: 'btn btn-ghost btn-icon btn-sm', type: 'button', 'aria-label': `Remove ${ex.name}`, onclick: () => removeExercise(ex) }, icon('trash-2'))),
    h('div', { class: 'ex-block-body' },
      ex.sets.length || ex.previous.length
        ? h('table', { class: 'set-table' },
          h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Set'), h('th', { scope: 'col', class: 'col-prev' }, 'Last time'), h('th', { scope: 'col' }, 'Weight'), h('th', { scope: 'col' }, 'Reps'), h('th', { scope: 'col' }, 'RPE'), h('th', { scope: 'col', class: 'col-act' }, h('span', { class: 'visually-hidden' }, 'Actions')))),
          h('tbody', {}, ex.sets.length ? ex.sets.map((s, i) => setRow(ex, s, i)) : h('tr', {}, h('td', { colspan: 6, class: 'muted small' }, `Last time: ${ex.previous.map((p) => `${fmtW(p.weightKg, false)}×${p.reps}`).join(', ')}`))))
        : null,
      form,
      h('div', { class: 'row', style: { marginTop: '.5rem', justifyContent: 'space-between' } }, h('label', { class: 'check small' }, warm, 'Warm-up set'), platesText),
      h('div', { class: 'plates-box' }, platesSvg)));
  updatePlates(false);
  return block;
}

function render() {
  clearInterval(clockTimer);
  const clock = h('span', { class: 'timer-pill', 'aria-label': 'Elapsed time' }, icon('clock'), h('span', {}, fmtDuration((Date.now() - new Date(w.startedAt)) / 1000)));
  clockTimer = setInterval(() => { clock.lastChild.textContent = fmtDuration((Date.now() - new Date(w.startedAt)) / 1000); }, 1000);
  const notes = h('textarea', { class: 'textarea', id: 'w-notes', maxlength: 1000, placeholder: 'How did it go? Sleep, energy, anything to remember next time.' }, w.notes || '');
  notes.addEventListener('change', async () => {
    try { await api(`/workouts/${w.id}`, { method: 'PATCH', body: { notes: notes.value } }); toast('Notes saved.'); } catch (err) { toast(err.message, { type: 'error' }); }
  });
  const finishBtn = h('button', { class: 'btn btn-primary btn-lg', type: 'button', onclick: (e) => finish(e.currentTarget) }, icon('flag'), 'Finish workout');
  const restEl = rest.el;
  root.replaceChildren(
    h('div', { class: 'logger-head' },
      h('div', { style: { flex: '1', minWidth: '0' } },
        h('div', { class: 'row', style: { gap: '.5rem' } }, h('h1', {}, w.title), h('button', { class: 'btn btn-ghost btn-icon btn-sm', type: 'button', 'aria-label': 'Rename workout', onclick: rename }, icon('pencil'))),
        h('div', { class: 'row', style: { gap: '.75rem', marginTop: '.25rem' } }, clock, w.routineTitle ? h('span', { class: 'muted small' }, `From “${w.routineTitle}”`) : null)),
      h('button', { class: 'btn btn-secondary', type: 'button', onclick: addExercise }, icon('plus'), 'Add exercise')),
    w.exercises.length
      ? h('div', {}, w.exercises.map(exerciseBlock))
      : emptyState({ iconName: 'dumbbell', title: 'Add your first exercise', text: 'Search the library and add exercises as you go. Your sets are saved as soon as you log them.' }),
    h('button', { class: 'btn btn-secondary btn-lg btn-block', type: 'button', style: { borderStyle: 'dashed', marginTop: '.25rem' }, onclick: addExercise }, icon('plus'), 'Add exercise'),
    h('div', { class: 'field', style: { marginTop: '1.5rem' } }, h('label', { for: 'w-notes' }, 'Workout notes'), notes),
    h('div', { class: 'logger-foot' }, h('button', { class: 'btn btn-danger', type: 'button', onclick: discard }, icon('trash-2'), 'Discard workout'), h('span', { class: 'spacer' }), finishBtn));
  if (restEl) root.append(restEl);
}

function rerenderBlock(ex, focusLog = false) {
  const old = document.getElementById(`ex-${ex.id}`);
  if (!old) return render();
  const fresh = exerciseBlock(ex);
  old.replaceWith(fresh);
  if (focusLog) fresh.querySelector('.log-btn')?.focus({ preventScroll: true });
}

// ---------- Actions ----------
async function load() {
  try {
    w = (await api(`/workouts/${workoutId}`)).workout;
    if (w.finishedAt) { location.href = `/app/history/${w.id}`; return; }
    render();
    try { const r = JSON.parse(sessionStorage.getItem(REST_KEY) || 'null'); if (r && r.end > Date.now()) { rest.end = r.end; rest.total = r.total; tickRest(); } } catch { /* ignore */ }
  } catch (err) {
    root.replaceChildren(errorState(err.message, load));
  }
}

async function logSet(ex, v, btn) {
  const weight = Number(v.weight);
  const reps = Number(v.reps);
  if (!(weight >= 0) || v.weight === '') return toast('Enter a weight (0 for bodyweight).', { type: 'error' });
  if (!Number.isInteger(reps) || reps < 1 || reps > 100) return toast('Reps must be a whole number from 1 to 100.', { type: 'error' });
  try {
    const { set, pr } = await busy(btn, () => api(`/workout-exercises/${ex.id}/sets`, { method: 'POST', body: { weightKg: Math.round(toKg(weight) * 100) / 100, reps, rpe: v.rpe ? Number(v.rpe) : null, isWarmup: v.isWarmup } }));
    ex.sets.push(set);
    if (pr.weight || pr.e1rm) {
      prSets.add(set.id);
      toast(pr.weight ? `New heaviest ${ex.name}: ${fmtW(set.weightKg)}` : `New best e1RM on ${ex.name}: ${fmtW(e1rm(set.weightKg, set.reps))}`, { type: 'pr', iconName: 'trophy', timeout: 5000 });
    }
    rerenderBlock(ex, true);
    if (!set.isWarmup) startRest(ex.restSeconds || 90);
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
}

async function editSet(ex, s) {
  await formDialog({
    title: 'Edit set', submitText: 'Save set',
    fields: [
      { name: 'weight', label: `Weight (${unit})`, type: 'number', value: r2(toUnit(s.weightKg)), step: 'any', min: 0, inputmode: 'decimal' },
      { name: 'reps', label: 'Reps', type: 'number', value: s.reps, min: 1, max: 100 },
      { name: 'rpe', label: 'RPE', type: 'select', value: s.rpe ?? '', options: [{ value: '', label: '–' }, ...[6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((x) => ({ value: x, label: String(x) }))] },
      { name: 'isWarmup', label: 'Warm-up set', type: 'checkbox', value: s.isWarmup },
    ],
    onSubmit: async (v) => {
      const { set } = await api(`/sets/${s.id}`, { method: 'PATCH', body: { weightKg: Math.round(toKg(Number(v.weight)) * 100) / 100, reps: Number(v.reps), rpe: v.rpe ? Number(v.rpe) : null, isWarmup: v.isWarmup } });
      Object.assign(s, set);
      rerenderBlock(ex);
    },
  });
}

async function deleteSet(s) {
  try {
    await api(`/sets/${s.id}`, { method: 'DELETE' });
    w = (await api(`/workouts/${workoutId}`)).workout; // set numbers are renumbered on the server
    render();
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
}

async function addExercise() {
  const ex = await exercisePicker({ title: 'Add an exercise' });
  if (!ex) return;
  try {
    w = (await api(`/workouts/${w.id}/exercises`, { method: 'POST', body: { exerciseId: ex.id } })).workout;
    render();
    const last = w.exercises[w.exercises.length - 1];
    document.getElementById(`ex-${last.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
}

async function removeExercise(ex) {
  if (ex.sets.length && !(await confirmDialog(`Remove ${ex.name} and its ${ex.sets.length} logged set${ex.sets.length > 1 ? 's' : ''}?`, { title: 'Remove exercise', confirmText: 'Remove', danger: true }))) return;
  try {
    await api(`/workout-exercises/${ex.id}`, { method: 'DELETE' });
    w.exercises = w.exercises.filter((e) => e.id !== ex.id);
    render();
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
}

async function rename() {
  await formDialog({ title: 'Rename workout', fields: [{ name: 'title', label: 'Name', value: w.title, maxlength: 80 }],
    onSubmit: async (v) => { w = (await api(`/workouts/${w.id}`, { method: 'PATCH', body: { title: v.title } })).workout; render(); } });
}

async function discard() {
  if (!(await confirmDialog('All sets logged in this workout will be deleted.', { title: 'Discard workout?', confirmText: 'Discard', danger: true }))) return;
  try {
    await api(`/workouts/${w.id}`, { method: 'DELETE' });
    stopRest();
    location.href = '/app/workout';
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
}

async function finish(btn) {
  const sets = w.exercises.reduce((n, e) => n + e.sets.length, 0);
  if (!sets) return toast('Log at least one set before finishing, or discard the workout.', { type: 'error' });
  const empty = w.exercises.filter((e) => !e.sets.length).length;
  if (!(await confirmDialog(empty ? `${empty} exercise${empty > 1 ? 's have' : ' has'} no sets and will be saved empty.` : 'Save this workout to your history?', { title: 'Finish workout?', confirmText: 'Finish' }))) return;
  try {
    const res = await busy(btn, () => api(`/workouts/${w.id}/finish`, { method: 'POST' }));
    stopRest();
    clearInterval(clockTimer);
    showSummary(res);
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
}

function showSummary({ workout, records, goalsAchieved }) {
  const work = workout.exercises.flatMap((e) => e.sets.filter((s) => !s.isWarmup));
  const volume = work.reduce((n, s) => n + s.weightKg * s.reps, 0);
  const mins = Math.round((new Date(workout.finishedAt) - new Date(workout.startedAt)) / 60000);
  const e1 = records.filter((r) => r.kind === 'e1rm');
  root.replaceChildren(h('div', { class: 'card summary' },
    icon(e1.length ? 'trophy' : 'circle-check'),
    h('h2', {}, e1.length ? `${e1.length} new record${e1.length > 1 ? 's' : ''}!` : 'Workout saved'),
    h('p', { class: 'muted', style: { margin: '0 auto 1.25rem' } }, `${workout.title} · ${mins} min · ${work.length} working sets · ${fmtVol(volume)} lifted`),
    e1.length ? h('ul', { class: 'list', style: { maxWidth: '440px', margin: '0 auto 1.25rem', textAlign: 'left' } }, e1.map((r) => h('li', { class: 'list-row' },
      h('div', { class: 'list-row-main' }, h('div', { class: 'list-row-title' }, r.exerciseName), h('div', { class: 'list-row-sub' }, `${fmtW(r.weightKg)} × ${r.reps} · was ${fmtW(r.previousKg)}`)),
      h('span', { class: 'list-row-value' }, fmtW(r.valueKg))))) : null,
    goalsAchieved ? h('p', { class: 'alert alert-success', style: { maxWidth: '440px', margin: '0 auto 1.25rem' } }, icon('target'), `You reached ${goalsAchieved} goal${goalsAchieved > 1 ? 's' : ''}.`) : null,
    h('div', { class: 'row', style: { justifyContent: 'center' } }, h('a', { class: 'btn btn-primary', href: `/app/history/${workout.id}` }, 'View workout'), h('a', { class: 'btn btn-secondary', href: '/app' }, 'Back to dashboard'))));
  document.querySelectorAll('.side-cta').forEach((a) => { a.lastChild.textContent = 'Start workout'; });
}

load();
