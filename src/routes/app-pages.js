// Logged-in application pages. Each page is a server-rendered shell; its
// JavaScript module loads data from the REST API and shows skeletons meanwhile.
import { Router } from 'express';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import * as routines from '../models/routines.js';
import * as workouts from '../models/workouts.js';
import * as stats from '../models/stats.js';
import * as goals from '../models/goals.js';
import { parseId } from '../middleware/validate.js';
import HttpError from '../utils/http-error.js';

const router = Router();
const seo = (title) => ({ title: `${title} – Ironworks`, description: 'Ironworks training app.', noindex: true });

/** Data shared by every app page: unread notifications and the active workout. */
export async function appContext(req, res, next) {
  const [unread, activeWorkout] = await Promise.all([goals.unreadCount(req.user.id), workouts.active(req.user.id)]);
  res.locals.unread = unread;
  res.locals.activeWorkout = activeWorkout;
  res.locals.clientConfig = { unit: req.user.unit, barKg: req.user.bar_weight_kg, userId: req.user.id };
  next();
}

router.get('/app', async (req, res) => {
  res.render('app/dashboard', { seo: seo('Dashboard'), page: 'dashboard', welcome: !!req.query.welcome });
});

router.get('/app/workout', async (req, res) => {
  const active = res.locals.activeWorkout;
  if (active) return res.render('app/workout', { seo: seo('Workout'), page: 'workout', workoutId: active.id });
  res.render('app/workout-start', { seo: seo('Start a workout'), page: 'workout', routines: await routines.listForUser(req.user.id) });
});

router.get('/app/routines', (req, res) => res.render('app/routines', { seo: seo('Routines'), page: 'routines' }));

router.get('/app/routines/:id', async (req, res) => {
  const r = await routines.findOwned(parseId(req.params.id, 'Routine'), req.user.id);
  if (!r) throw HttpError.notFound('Routine not found.');
  res.render('app/routine-edit', { seo: seo(r.title), page: 'routines', routine: r });
});

router.get('/app/history', (req, res) => res.render('app/history', { seo: seo('History'), page: 'history' }));

router.get('/app/history/:id', async (req, res) => {
  const w = await workouts.detail(parseId(req.params.id, 'Workout'), req.user.id);
  if (!w || !w.finished_at) throw HttpError.notFound('Workout not found.');
  res.render('app/workout-detail', { seo: seo(w.title), page: 'history', w });
});

router.get('/app/progress', async (req, res) => {
  res.render('app/progress', { seo: seo('Progress'), page: 'progress', trained: await stats.trainedExercises(req.user.id), selected: Number(req.query.exercise) || null });
});

router.get('/app/goals', (req, res) => res.render('app/goals', { seo: seo('Goals'), page: 'goals' }));
router.get('/app/notifications', (req, res) => res.render('app/notifications', { seo: seo('Notifications'), page: 'notifications' }));

router.get('/admin', requireAdmin, (req, res) => res.render('admin/index', { seo: seo('Admin'), page: 'admin' }));

export default router;
