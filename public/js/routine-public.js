// Shared routine page: copy it into the logged-in user's routines.
import { api, busy, toast } from './lib.js';

const btn = document.querySelector('[data-copy-routine]');
btn?.addEventListener('click', async () => {
  try {
    const { routine } = await busy(btn, () => api(`/public-routines/${encodeURIComponent(btn.dataset.copyRoutine)}/copy`, { method: 'POST' }));
    location.href = `/app/routines/${routine.id}`;
  } catch (err) {
    toast(err.message, { type: 'error' });
  }
});
