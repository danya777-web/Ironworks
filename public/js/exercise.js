// Exercise page (logged in): add the exercise to a routine or to the active workout.
import { api, busy, confirmDialog, formDialog, toast } from './lib.js';

const box = document.querySelector('[data-ex-actions]');
const exerciseId = Number(box.dataset.exerciseId);
const name = box.dataset.exerciseName;

box.querySelector('[data-add-routine]').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  let routines;
  try {
    routines = (await busy(btn, () => api('/routines'))).routines;
  } catch (err) {
    return toast(err.message, { type: 'error' });
  }
  let routineId = null;
  if (!routines.length) {
    const v = await formDialog({ title: 'Create a routine', submitText: 'Create and add', fields: [{ name: 'title', label: 'Routine name', value: '', placeholder: 'Push day', maxlength: 80 }],
      onSubmit: async (vals) => { routineId = (await api('/routines', { method: 'POST', body: { title: vals.title } })).routine.id; } });
    if (!v) return;
  } else {
    const v = await formDialog({ title: `Add ${name} to…`, submitText: 'Add', fields: [{ name: 'routine', label: 'Routine', type: 'select', options: routines.map((r) => ({ value: r.id, label: r.title })) }] });
    if (!v) return;
    routineId = Number(v.routine);
  }
  try {
    await api(`/routines/${routineId}/items`, { method: 'POST', body: { exerciseId } });
    toast('Added to the routine.', { action: { href: `/app/routines/${routineId}`, label: 'Open' } });
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
});

box.querySelector('[data-add-workout]').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  try {
    let { workout } = await busy(btn, () => api('/workouts/active'));
    if (!workout) {
      if (!(await confirmDialog(`You have no workout in progress. Start a new one with ${name}?`, { title: 'Start a workout', confirmText: 'Start workout' }))) return;
      workout = (await api('/workouts', { method: 'POST', body: {} })).workout;
    }
    await api(`/workouts/${workout.id}/exercises`, { method: 'POST', body: { exerciseId } });
    location.href = '/app/workout';
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
});
