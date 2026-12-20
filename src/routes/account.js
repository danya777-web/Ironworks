// Settings page forms: profile and units, password, data export, account deletion.
import { Router } from 'express';
import * as users from '../models/users.js';
import * as auth from '../services/auth.js';
import { query } from '../db/index.js';
import { destroySessionsOf } from '../db/session-store.js';
import { requireAuth } from '../middleware/auth.js';
import { fieldErrors, passwordChangeSchema, profileSchema } from '../middleware/validate.js';
import { setFlash } from '../utils/view-helpers.js';
import { fromKg, toKg } from '../utils/training.js';

const router = Router();
const seo = { title: 'Settings – Ironworks', description: 'Your Ironworks account settings.', noindex: true };

function render(res, status, extra = {}) {
  res.status(status).render('app/settings', { seo, page: 'settings', errors: {}, values: null, ...extra });
}

router.get('/app/settings', requireAuth, (req, res) => render(res, 200));

router.post('/app/settings/profile', requireAuth, async (req, res) => {
  const r = profileSchema.safeParse(req.body);
  if (!r.success) return render(res, 400, { errors: fieldErrors(r.error), values: req.body });
  const { displayName, unit, barWeight, bodyweight } = r.data;
  // Values are entered in the chosen unit and stored in kilograms.
  await users.updateProfile(req.user.id, {
    displayName,
    unit,
    barWeightKg: Math.min(50, toKg(barWeight, unit)),
    bodyweightKg: bodyweight === null || bodyweight === undefined ? null : toKg(bodyweight, unit),
  });
  setFlash(req, 'success', 'Settings saved.');
  res.redirect('/app/settings');
});

router.post('/app/settings/password', requireAuth, async (req, res) => {
  const r = passwordChangeSchema.safeParse(req.body);
  if (!r.success) return render(res, 400, { errors: fieldErrors(r.error) });
  if (!(await auth.checkPassword(req.user.id, r.data.currentPassword))) {
    return render(res, 400, { errors: { currentPassword: 'Your current password is incorrect.' } });
  }
  await users.updatePassword(req.user.id, await auth.hashPassword(r.data.newPassword));
  await destroySessionsOf(req.user.id, req.sessionID); // log out other devices
  setFlash(req, 'success', 'Password changed. Other devices have been logged out.');
  res.redirect('/app/settings');
});

/** Download all logged sets as CSV (data portability). */
router.get('/app/settings/export.csv', requireAuth, async (req, res) => {
  const rows = await query(
    `SELECT w.started_at, w.title AS workout, e.name AS exercise, s.set_number, s.weight_kg, s.reps, s.rpe, s.is_warmup
     FROM workouts w JOIN workout_exercises we ON we.workout_id = w.id JOIN exercises e ON e.id = we.exercise_id
     JOIN workout_sets s ON s.workout_exercise_id = we.id
     WHERE w.user_id = $1 AND w.finished_at IS NOT NULL ORDER BY w.started_at, we.position, s.set_number`,
    [req.user.id]
  );
  const unit = req.user.unit;
  // Quote every field and neutralise spreadsheet formulas (CSV injection).
  const cell = (v) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const lines = [['date', 'workout', 'exercise', 'set', `weight_${unit}`, 'reps', 'rpe', 'warmup'].map(cell).join(',')];
  for (const r of rows) {
    lines.push([new Date(r.started_at).toISOString().slice(0, 16).replace('T', ' '), r.workout, r.exercise, r.set_number, fromKg(r.weight_kg, unit), r.reps, r.rpe ?? '', r.is_warmup ? 'yes' : 'no'].map(cell).join(','));
  }
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="ironworks-workouts.csv"');
  res.send(`\uFEFF${lines.join('\r\n')}\r\n`);
});

router.post('/app/settings/delete', requireAuth, async (req, res, next) => {
  if (!(await auth.checkPassword(req.user.id, req.body.password || ''))) {
    return render(res, 400, { errors: { deletePassword: 'Password is incorrect.' } });
  }
  const id = req.user.id;
  await users.remove(id); // cascades to routines, workouts, sets, goals, notifications
  await destroySessionsOf(id);
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('iw.sid');
    res.redirect('/?deleted=1');
  });
});

export default router;
