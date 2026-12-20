// Start a workout (empty or from a routine), then open the logger.
import { api, toast } from '../lib.js';

document.querySelectorAll('[data-start]').forEach((btn) => btn.addEventListener('click', async () => {
  btn.setAttribute('aria-busy', 'true');
  try {
    const routineId = btn.dataset.start ? Number(btn.dataset.start) : undefined;
    await api('/workouts', { method: 'POST', body: routineId ? { routineId } : {} });
  } catch (err) {
    if (err.status !== 409) { // 409 = a workout is already running: just open it
      btn.removeAttribute('aria-busy');
      return toast(err.message, { type: 'error' });
    }
  }
  location.href = '/app/workout';
}));
