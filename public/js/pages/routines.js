// Routines list: create, start, duplicate, delete.
import { $, api, busy, confirmDialog, emptyState, errorState, h, icon, relTime, showFieldErrors, toast } from '../lib.js';

const root = $('[data-routines]');
const dialog = $('#new-routine');
const form = $('[data-new-routine-form]');

async function load() {
  try {
    const { routines } = await api('/routines');
    if (!routines.length) {
      root.replaceChildren(emptyState({ iconName: 'list-checks', title: 'Create your first routine', text: 'A routine is a list of exercises you repeat, like "Push day" or "Full body A". Start it at the gym and the logger is ready.', action: h('button', { class: 'btn btn-primary', type: 'button', onclick: openNew }, icon('plus'), 'New routine') }));
      return;
    }
    root.replaceChildren(h('ul', { class: 'card-grid' }, routines.map(card)));
  } catch (err) {
    root.replaceChildren(errorState(err.message, load));
  }
}

function card(r) {
  return h('li', { class: 'card routine-card' },
    h('div', { class: 'row', style: { gap: '.5rem', alignItems: 'flex-start' } },
      h('h3', { style: { flex: '1' } }, h('a', { href: `/app/routines/${r.id}` }, r.title)),
      r.isPublic ? h('span', { class: 'badge badge-blue' }, icon('globe'), 'Shared') : h('span', { class: 'badge' }, icon('lock'), 'Private')),
    h('p', { class: 'routine-exs' }, r.exerciseNames.length ? r.exerciseNames.join(', ') : 'No exercises yet'),
    h('div', { class: 'routine-foot' },
      h('span', { class: 'muted small num' }, `${r.exerciseCount} exercises · ${r.setCount} sets${r.lastUsed ? ` · ${relTime(r.lastUsed)}` : ''}`),
      h('span', { class: 'spacer' }),
      h('button', { class: 'btn btn-ghost btn-icon btn-sm', type: 'button', 'aria-label': `Duplicate ${r.title}`, title: 'Duplicate', onclick: (e) => duplicate(e.currentTarget, r) }, icon('copy')),
      h('button', { class: 'btn btn-ghost btn-icon btn-sm', type: 'button', 'aria-label': `Delete ${r.title}`, title: 'Delete', onclick: () => remove(r) }, icon('trash-2')),
      h('a', { class: 'btn btn-secondary btn-sm', href: `/app/routines/${r.id}` }, icon('pencil'), 'Edit'),
      h('button', { class: 'btn btn-primary btn-sm', type: 'button', disabled: !Number(r.exerciseCount), onclick: (e) => start(e.currentTarget, r) }, icon('play'), 'Start')));
}

function openNew() {
  form.reset();
  showFieldErrors(form, {});
  dialog.showModal();
}

async function start(btn, r) {
  try {
    await busy(btn, () => api('/workouts', { method: 'POST', body: { routineId: r.id } }));
  } catch (err) {
    if (err.status !== 409) return toast(err.message, { type: 'error' });
  }
  location.href = '/app/workout';
}

async function duplicate(btn, r) {
  try {
    await busy(btn, () => api(`/routines/${r.id}/duplicate`, { method: 'POST' }));
    toast(`Copied “${r.title}”.`);
    load();
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
}

async function remove(r) {
  if (!(await confirmDialog(`“${r.title}” will be deleted. Workouts you already did with it stay in your history.`, { title: 'Delete routine?', confirmText: 'Delete', danger: true }))) return;
  try {
    await api(`/routines/${r.id}`, { method: 'DELETE' });
    toast('Routine deleted.');
    load();
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
}

document.querySelectorAll('[data-new-routine]').forEach((b) => b.addEventListener('click', openNew));
form.addEventListener('submit', async (e) => {
  if (e.submitter?.value !== 'save') return; // cancel buttons close the dialog
  e.preventDefault();
  const fd = new FormData(form);
  try {
    const { routine } = await busy(form.querySelector('[data-save]'), () => api('/routines', { method: 'POST', body: { title: fd.get('title'), description: fd.get('description') } }));
    location.href = `/app/routines/${routine.id}`;
  } catch (err) {
    showFieldErrors(form, err.fields || { title: err.message });
  }
});

load();
