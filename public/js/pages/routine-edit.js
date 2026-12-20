// Routine editor: details, sharing, exercises with targets, order.
import { $, api, busy, confirmDialog, errorState, exercisePicker, h, icon, showFieldErrors, thumb, toast } from '../lib.js';

const root = $('[data-routine-editor]');
const id = Number(root.dataset.routineId);
let r = null;

const restOptions = [0, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300];
const restLabel = (s) => (s === 0 ? 'No rest' : s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`);

async function load() {
  try {
    r = (await api(`/routines/${id}`)).routine;
    render();
  } catch (err) {
    root.replaceChildren(errorState(err.message, load));
  }
}

function num(item, key, label, min, max) {
  const input = h('input', { class: 'input', type: 'number', min, max, value: item[key], 'aria-label': `${label} for ${item.exercise.name}`, inputmode: 'numeric' });
  input.addEventListener('change', () => saveItem(item, { [key]: Number(input.value) }, input));
  return h('label', { class: 'mini' }, label, input);
}

function itemRow(item, i) {
  const rest = h('select', { class: 'select', style: { height: '32px', width: 'auto', padding: '0 .4rem' }, 'aria-label': `Rest time for ${item.exercise.name}` },
    [...new Set([...restOptions, item.restSeconds])].sort((a, b) => a - b).map((s) => h('option', { value: s, selected: s === item.restSeconds }, restLabel(s))));
  rest.addEventListener('change', () => saveItem(item, { restSeconds: Number(rest.value) }, rest));
  const notes = h('input', { class: 'input', style: { height: '32px', marginTop: '.5rem', fontSize: '.88rem' }, value: item.notes || '', maxlength: 300, placeholder: 'Note, e.g. "pause at the bottom"', 'aria-label': `Note for ${item.exercise.name}` });
  notes.addEventListener('change', () => saveItem(item, { notes: notes.value }, notes));
  return h('li', { class: 'item' },
    thumb(item.exercise.name, item.exercise.imageUrl),
    h('div', { style: { minWidth: '0' } },
      h('div', { class: 'item-title' }, h('a', { href: `/exercises/${item.exercise.slug}`, style: { color: 'inherit' } }, item.exercise.name)),
      h('div', { class: 'item-targets' }, num(item, 'targetSets', 'Sets', 1, 20), num(item, 'repsMin', 'Reps', 1, 100), num(item, 'repsMax', 'to', 1, 100), h('label', { class: 'mini' }, 'Rest', rest)),
      notes),
    h('div', { class: 'item-actions' },
      h('button', { class: 'btn btn-ghost btn-icon btn-sm', type: 'button', 'aria-label': `Move ${item.exercise.name} up`, disabled: i === 0, onclick: () => move(i, -1) }, icon('arrow-up')),
      h('button', { class: 'btn btn-ghost btn-icon btn-sm', type: 'button', 'aria-label': `Move ${item.exercise.name} down`, disabled: i === r.items.length - 1, onclick: () => move(i, 1) }, icon('arrow-down')),
      h('button', { class: 'btn btn-ghost btn-icon btn-sm', type: 'button', 'aria-label': `Remove ${item.exercise.name}`, onclick: () => removeItem(item) }, icon('trash-2'))));
}

function render() {
  const title = h('input', { class: 'input', id: 'r-title', name: 'title', value: r.title, maxlength: 80, required: true });
  const desc = h('textarea', { class: 'textarea', id: 'r-desc', name: 'description', maxlength: 1000, placeholder: 'What is this routine for?' }, r.description || '');
  const pub = h('input', { type: 'checkbox', name: 'isPublic', checked: r.isPublic });
  const shareUrl = `${location.origin}/routines/${r.slug}`;
  const details = h('form', { class: 'card', novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    try {
      r = { ...(await busy(e.submitter, () => api(`/routines/${id}`, { method: 'PATCH', body: { title: title.value, description: desc.value, isPublic: pub.checked } }))).routine, items: r.items };
      toast('Routine saved.');
      render();
    } catch (err) {
      showFieldErrors(details, err.fields || { title: err.message });
    }
  } },
    h('div', { class: 'field' }, h('label', { for: 'r-title' }, 'Name'), title, h('span', { class: 'field-error', 'data-err': 'title' })),
    h('div', { class: 'field' }, h('label', { for: 'r-desc' }, 'Description'), desc, h('span', { class: 'field-error', 'data-err': 'description' })),
    h('label', { class: 'check', style: { marginBottom: '.5rem' } }, pub, 'Share with a public link'),
    r.isPublic ? h('div', { class: 'row', style: { marginBottom: '1rem', gap: '.5rem' } }, h('input', { class: 'input', readonly: true, value: shareUrl, 'aria-label': 'Public link', style: { flex: '1', minWidth: '0' }, onfocus: (e) => e.target.select() }),
      h('button', { class: 'btn btn-secondary', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(shareUrl); toast('Link copied.'); } catch { toast('Copy the link from the field.', { type: 'error' }); } } }, icon('copy'), 'Copy')) : h('p', { class: 'hint', style: { marginTop: '0' } }, 'Anyone with the link can view and copy a shared routine. Your workouts stay private.'),
    h('button', { class: 'btn btn-secondary', type: 'submit' }, 'Save details'));

  root.replaceChildren(
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, r.title), h('p', {}, `${r.items.length} exercise${r.items.length === 1 ? '' : 's'} · ${r.items.reduce((n, i) => n + i.targetSets, 0)} sets`)),
      h('span', { class: 'spacer' }),
      h('button', { class: 'btn btn-danger', type: 'button', onclick: removeRoutine }, icon('trash-2'), 'Delete'),
      h('button', { class: 'btn btn-primary', type: 'button', disabled: !r.items.length, onclick: (e) => start(e.currentTarget) }, icon('play'), 'Start workout')),
    h('div', { class: 'dash-grid', style: { marginTop: '0', alignItems: 'start' } },
      h('section', { 'aria-labelledby': 'r-ex' },
        h('h2', { id: 'r-ex' }, 'Exercises'),
        r.items.length ? h('ol', { class: 'item-list' }, r.items.map(itemRow)) : h('p', { class: 'muted' }, 'No exercises yet. Add the first one below.'),
        h('button', { class: 'btn btn-secondary btn-lg btn-block', type: 'button', style: { borderStyle: 'dashed', marginTop: '.75rem' }, onclick: addItem }, icon('plus'), 'Add exercise')),
      h('section', { 'aria-label': 'Routine details' }, details)));
}

async function saveItem(item, patch, el) {
  try {
    await api(`/routine-items/${item.id}`, { method: 'PATCH', body: patch });
    Object.assign(item, patch);
    el.style.borderColor = 'var(--success)';
    setTimeout(() => { el.style.borderColor = ''; }, 900);
  } catch (err) {
    toast(err.message, { type: 'error' });
    el.value = item[Object.keys(patch)[0]] ?? '';
  }
}

async function move(i, dir) {
  const items = [...r.items];
  [items[i], items[i + dir]] = [items[i + dir], items[i]];
  try {
    await api(`/routines/${id}/order`, { method: 'PUT', body: { ids: items.map((x) => x.id) } });
    r.items = items;
    render();
    root.querySelectorAll('.item')[i + dir]?.querySelector(`[aria-label^="Move"][aria-label$="${dir < 0 ? 'up' : 'down'}"]:not([disabled])`)?.focus();
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
}

async function addItem() {
  const ex = await exercisePicker({ title: 'Add to routine' });
  if (!ex) return;
  try {
    r.items = (await api(`/routines/${id}/items`, { method: 'POST', body: { exerciseId: ex.id } })).items;
    render();
    toast(`Added ${ex.name}.`);
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
}

async function removeItem(item) {
  try {
    await api(`/routine-items/${item.id}`, { method: 'DELETE' });
    r.items = r.items.filter((x) => x.id !== item.id);
    render();
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
}

async function removeRoutine() {
  if (!(await confirmDialog(`“${r.title}” will be deleted. Workouts you already did with it stay in your history.`, { title: 'Delete routine?', confirmText: 'Delete', danger: true }))) return;
  try {
    await api(`/routines/${id}`, { method: 'DELETE' });
    location.href = '/app/routines';
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
}

async function start(btn) {
  try {
    await busy(btn, () => api('/workouts', { method: 'POST', body: { routineId: id } }));
  } catch (err) {
    if (err.status !== 409) return toast(err.message, { type: 'error' });
  }
  location.href = '/app/workout';
}

load();
