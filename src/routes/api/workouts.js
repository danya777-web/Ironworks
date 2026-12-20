import { Router } from 'express';
import * as workouts from '../../models/workouts.js';
import * as exercises from '../../models/exercises.js';
import * as goals from '../../models/goals.js';
import { requireAuth } from '../../middleware/auth.js';
import { addExerciseSchema, historyQuery, parse, parseId, setSchema, setUpdateSchema, startWorkoutSchema, workoutUpdateSchema } from '../../middleware/validate.js';
import HttpError from '../../utils/http-error.js';
import { e1rm } from '../../utils/training.js';

const router = Router();
router.use(['/workouts', '/workout-exercises', '/sets'], requireAuth);

const setOut = (s) => ({ id: s.id, setNumber: s.set_number, weightKg: s.weight_kg, reps: s.reps, rpe: s.rpe, isWarmup: s.is_warmup, e1rm: e1rm(s.weight_kg, s.reps) });
function workoutOut(w) {
  return {
    id: w.id, title: w.title, notes: w.notes, startedAt: w.started_at, finishedAt: w.finished_at, routineId: w.routine_id, routineTitle: w.routine_title ?? null,
    exercises: (w.exercises || []).map((e) => ({
      id: e.id, exerciseId: e.exercise_id, name: e.name, slug: e.slug, imageUrl: e.image_url, muscles: e.muscles, restSeconds: e.rest_seconds,
      targetSets: e.target_sets, repsMin: e.reps_min, repsMax: e.reps_max, sets: e.sets.map(setOut),
      previous: (e.previous || []).map((p) => ({ weightKg: Number(p.weight_kg), reps: p.reps })),
    })),
  };
}

async function ownedWorkout(req, { mustBeActive = false } = {}) {
  const w = await workouts.owned(parseId(req.params.id, 'Workout'), req.user.id);
  if (!w) throw HttpError.notFound('Workout not found.');
  if (mustBeActive && w.finished_at) throw HttpError.conflict('This workout is already finished.');
  return w;
}

// GET /api/workouts?q=&from=&to=&page= – finished workouts
router.get('/workouts', async (req, res) => {
  const f = parse(historyQuery, req.query);
  const { rows, total } = await workouts.history(req.user.id, { ...f, limit: 20, offset: (f.page - 1) * 20 });
  res.json({
    workouts: rows.map((w) => ({ id: w.id, title: w.title, startedAt: w.started_at, durationS: w.duration_s, setCount: w.set_count, volumeKg: w.volume_kg, exerciseNames: w.exercise_names || [], prCount: w.pr_count })),
    total, page: f.page, pages: Math.max(1, Math.ceil(total / 20)),
  });
});

router.get('/workouts/active', async (req, res) => {
  const a = await workouts.active(req.user.id);
  res.json({ workout: a ? workoutOut(await workouts.detail(a.id, req.user.id)) : null });
});

// POST /api/workouts – start (empty or from a routine)
router.post('/workouts', async (req, res) => {
  const data = parse(startWorkoutSchema, req.body);
  const r = await workouts.start(req.user.id, data);
  if (r.error === 'routine_not_found') throw HttpError.notFound('Routine not found.');
  if (r.error === 'already_active') return res.status(409).json({ error: 'You already have a workout in progress.', activeId: r.id });
  res.status(201).json({ workout: workoutOut(await workouts.detail(r.id, req.user.id)) });
});

router.get('/workouts/:id', async (req, res) => {
  const w = await ownedWorkout(req);
  res.json({ workout: workoutOut(await workouts.detail(w.id, req.user.id)) });
});

router.patch('/workouts/:id', async (req, res) => {
  const w = await ownedWorkout(req);
  await workouts.update(w.id, parse(workoutUpdateSchema, req.body));
  res.json({ workout: workoutOut(await workouts.detail(w.id, req.user.id)) });
});

router.delete('/workouts/:id', async (req, res) => {
  const w = await ownedWorkout(req);
  const detail = await workouts.detail(w.id, req.user.id);
  await workouts.remove(w.id, req.user.id);
  if (w.finished_at) for (const ex of detail.exercises) await workouts.rebuildRecords(req.user.id, ex.exercise_id);
  res.status(204).end();
});

// POST /api/workouts/:id/finish – saves PRs, notifies, checks goals
router.post('/workouts/:id/finish', async (req, res) => {
  const w = await ownedWorkout(req);
  const detail = await workouts.detail(w.id, req.user.id);
  const logged = detail.exercises.reduce((n, e) => n + e.sets.length, 0);
  if (!logged) throw HttpError.badRequest('Log at least one set before finishing, or discard the workout.');
  const result = await workouts.finish(w.id, req.user.id);
  const beaten = result.records.filter((r) => r.previousKg !== null); // only real improvements, not first-ever sessions
  for (const r of beaten.filter((x) => x.kind === 'e1rm')) {
    await goals.notify(req.user.id, { kind: 'pr', title: `New PR: ${r.exerciseName}`, body: `Estimated 1RM ${r.valueKg} kg (${r.weightKg} kg × ${r.reps}), up from ${r.previousKg} kg.`, link: `/app/progress?exercise=${r.exerciseId}` });
  }
  const achieved = await goals.markAchieved(req.user.id);
  for (const g of achieved) {
    await goals.notify(req.user.id, { kind: 'goal', title: `Goal reached: ${g.exercise_name}`, body: `You lifted ${g.target_kg} kg. Set a new goal to keep progressing.`, link: '/app/goals' });
  }
  res.json({ workout: workoutOut(await workouts.detail(w.id, req.user.id)), records: beaten, goalsAchieved: achieved.length });
});

router.post('/workouts/:id/exercises', async (req, res) => {
  const w = await ownedWorkout(req);
  const { exerciseId } = parse(addExerciseSchema, req.body);
  if (!(await exercises.findVisible(exerciseId, req.user.id))) throw HttpError.badRequest('Exercise not found.');
  await workouts.addExercise(w.id, exerciseId);
  res.status(201).json({ workout: workoutOut(await workouts.detail(w.id, req.user.id)) });
});

async function ownedWorkoutExercise(req) {
  const we = await workouts.findWorkoutExercise(parseId(req.params.id, 'Exercise'));
  if (!we || we.user_id !== req.user.id) throw HttpError.notFound('Exercise not found.');
  return we;
}

router.delete('/workout-exercises/:id', async (req, res) => {
  const we = await ownedWorkoutExercise(req);
  await workouts.removeWorkoutExercise(we.id);
  if (we.finished_at) await workouts.rebuildRecords(req.user.id, we.exercise_id);
  res.status(204).end();
});

// POST /api/workout-exercises/:id/sets – log a set; tells the client if it beats a record
router.post('/workout-exercises/:id/sets', async (req, res) => {
  const we = await ownedWorkoutExercise(req);
  const data = parse(setSchema, req.body);
  const count = (await workouts.detail(we.workout_id, req.user.id)).exercises.find((e) => e.id === we.id).sets.length;
  if (count >= 50) throw HttpError.badRequest('At most 50 sets per exercise.');
  const set = await workouts.addSet(we.id, data);
  const pr = data.isWarmup ? { weight: false, e1rm: false } : await workouts.wouldBeRecord(req.user.id, we.exercise_id, data.weightKg, data.reps);
  if (we.finished_at) await workouts.rebuildRecords(req.user.id, we.exercise_id);
  res.status(201).json({ set: setOut(set), pr });
});

async function ownedSet(req) {
  const s = await workouts.findSet(parseId(req.params.id, 'Set'));
  if (!s || s.user_id !== req.user.id) throw HttpError.notFound('Set not found.');
  return s;
}

router.patch('/sets/:id', async (req, res) => {
  const s = await ownedSet(req);
  const updated = await workouts.updateSet(s.id, parse(setUpdateSchema, req.body));
  if (s.finished_at) await workouts.rebuildRecords(req.user.id, s.exercise_id);
  res.json({ set: setOut(updated) });
});

router.delete('/sets/:id', async (req, res) => {
  const s = await ownedSet(req);
  await workouts.removeSet(s.id);
  if (s.finished_at) await workouts.rebuildRecords(req.user.id, s.exercise_id);
  res.status(204).end();
});

export default router;
