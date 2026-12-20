// Finished workout: delete it (records are recalculated on the server).
import { api, busy, confirmDialog, toast } from '../lib.js';

const btn = document.querySelector('[data-delete-workout]');
btn?.addEventListener('click', async () => {
  if (!(await confirmDialog('This workout and its sets will be deleted. Your personal records are recalculated without it.', { title: 'Delete workout?', confirmText: 'Delete', danger: true }))) return;
  try {
    await busy(btn, () => api(`/workouts/${btn.dataset.deleteWorkout}`, { method: 'DELETE' }));
    location.href = '/app/history?deleted=1';
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
});
