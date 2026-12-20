// Statistics, goals and notifications.
import { Router } from 'express';
import * as stats from '../../models/stats.js';
import * as goals from '../../models/goals.js';
import * as exercises from '../../models/exercises.js';
import { requireAuth } from '../../middleware/auth.js';
import { goalSchema, parse, parseId } from '../../middleware/validate.js';
import HttpError from '../../utils/http-error.js';

const router = Router();
router.use(['/stats', '/goals', '/notifications'], requireAuth);

router.get('/stats/overview', async (req, res) => {
  const o = await stats.overview(req.user.id);
  res.json({
    week: { workouts: o.week.workouts, volumeKg: o.week.volume_kg, sets: o.week.sets },
    totalWorkouts: o.totals.workouts,
    memberSince: o.totals.first_at,
    streakWeeks: o.streakWeeks,
    heatmap: o.heatmap.map((d) => ({ day: new Date(d.day).toISOString().slice(0, 10), count: d.n })),
    recentRecords: o.recentRecords.map((r) => ({ exerciseId: r.exercise_id, exercise: r.exercise_name, slug: r.slug, valueKg: r.value_kg, weightKg: r.weight_kg, reps: r.reps, achievedAt: r.achieved_at })),
    muscles: o.muscles.map((m) => ({ muscle: m.muscle, sets: m.sets })),
  });
});

router.get('/stats/exercise/:id', async (req, res) => {
  const id = parseId(req.params.id, 'Exercise');
  const ex = await exercises.findVisible(id, req.user.id);
  if (!ex) throw HttpError.notFound('Exercise not found.');
  const h = await stats.exerciseHistory(req.user.id, id);
  res.json({
    exercise: { id: ex.id, name: ex.name, slug: ex.slug },
    points: h.points.map((p) => ({ workoutId: p.workout_id, date: p.started_at, e1rm: p.e1rm, topWeight: p.top_weight, volume: p.volume, sets: p.sets })),
    records: Object.fromEntries(h.records.map((r) => [r.kind, { valueKg: r.value_kg, weightKg: r.weight_kg, reps: r.reps, achievedAt: r.achieved_at }])),
  });
});

// ---- Goals ----
router.get('/goals', async (req, res) => {
  const list = await goals.listForUser(req.user.id);
  res.json({ goals: list.map((g) => ({ id: g.id, exerciseId: g.exercise_id, exercise: g.exercise_name, slug: g.exercise_slug, targetKg: g.target_kg, targetDate: g.target_date, achievedAt: g.achieved_at, bestKg: g.best_kg, bestE1rm: g.best_e1rm, createdAt: g.created_at })) });
});

router.post('/goals', async (req, res) => {
  const d = parse(goalSchema, req.body);
  if (!(await exercises.findVisible(d.exerciseId, req.user.id))) throw HttpError.badRequest('Exercise not found.', { exerciseId: 'Choose an exercise.' });
  if (d.targetDate && d.targetDate < new Date().toISOString().slice(0, 10)) throw HttpError.badRequest('The date must be in the future.', { targetDate: 'The date must be today or later.' });
  const g = await goals.create(req.user.id, d);
  await goals.markAchieved(req.user.id); // already reached?
  res.status(201).json({ goal: { id: g.id } });
});

router.delete('/goals/:id', async (req, res) => {
  const rows = await goals.remove(parseId(req.params.id, 'Goal'), req.user.id);
  if (!rows.length) throw HttpError.notFound('Goal not found.');
  res.status(204).end();
});

// ---- Notifications ----
router.get('/notifications', async (req, res) => {
  const list = await goals.notifications(req.user.id);
  res.json({ notifications: list.map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, link: n.link, readAt: n.read_at, createdAt: n.created_at })), unread: list.filter((n) => !n.read_at).length });
});

router.post('/notifications/read-all', async (req, res) => {
  await goals.markAllRead(req.user.id);
  res.json({ ok: true });
});

router.post('/notifications/:id/read', async (req, res) => {
  await goals.markRead(parseId(req.params.id, 'Notification'), req.user.id);
  res.json({ ok: true });
});

export default router;
