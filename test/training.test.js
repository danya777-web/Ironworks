import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { db, exerciseId, registerUser, resetDb, teardown } from './support/setup.js';
import { e1rm, fromKg, toKg } from '../src/utils/training.js';

let u;
let bench;
let squat;
before(async () => {
  await resetDb();
  u = await registerUser({ name: 'Lifter' });
  bench = await exerciseId('Bench Press');
  squat = await exerciseId('Squats');
});
after(teardown);

describe('training maths', () => {
  test('Epley e1RM and unit conversion', () => {
    assert.equal(e1rm(100, 1), 100);
    assert.equal(e1rm(100, 5), 116.7);
    assert.equal(e1rm(0, 10), 0);
    assert.equal(toKg(100, 'lb'), 45.36);
    assert.equal(fromKg(20, 'lb'), 44.1);
    assert.equal(toKg(100, 'kg'), 100);
  });
});

describe('routines', () => {
  let routineId;
  test('create, add exercises with targets, reorder, update and validate', async () => {
    let res = await u.post('/routines', { title: '' });
    assert.equal(res.status, 400);
    assert.ok(res.body.fields.title);
    res = await u.post('/routines', { title: 'Upper A', description: 'Bench focus' });
    assert.equal(res.status, 201);
    routineId = res.body.routine.id;
    assert.equal((await u.post(`/routines/${routineId}/items`, { exerciseId: bench, targetSets: 4, repsMin: 5, repsMax: 6, restSeconds: 150 })).status, 201);
    res = await u.post(`/routines/${routineId}/items`, { exerciseId: squat });
    const items = res.body.items;
    assert.deepEqual(items.map((i) => i.exercise.name), ['Bench Press', 'Squats']);
    assert.equal((await u.post(`/routines/${routineId}/items`, { exerciseId: squat, repsMin: 10, repsMax: 5 })).status, 400, 'min reps above max is rejected');
    assert.equal((await u.post(`/routines/${routineId}/items`, { exerciseId: 999999 })).status, 400, 'unknown exercise');
    assert.equal((await u.put(`/routines/${routineId}/order`, { ids: [items[1].id, items[0].id] })).status, 200);
    assert.equal((await u.put(`/routines/${routineId}/order`, { ids: [items[1].id] })).status, 400, 'order must contain every item');
    assert.equal((await u.patch(`/routine-items/${items[0].id}`, { targetSets: 5 })).status, 200);
    const r = (await u.get(`/routines/${routineId}`)).body.routine;
    assert.deepEqual(r.items.map((i) => i.exercise.name), ['Squats', 'Bench Press']);
    assert.equal(r.items[1].targetSets, 5);
  });

  test('sharing publishes the routine page and another user can copy it', async () => {
    const r = (await u.patch(`/routines/${routineId}`, { isPublic: true })).body.routine;
    const page = await u.agent.get(`/routines/${r.slug}`);
    assert.equal(page.status, 200);
    assert.match(page.text, /Upper A/);
    const other = await registerUser();
    const copy = await other.post(`/public-routines/${r.slug}/copy`);
    assert.equal(copy.status, 201);
    assert.equal(copy.body.routine.isPublic, false, 'the copy is private');
    assert.equal((await other.get(`/routines/${copy.body.routine.id}`)).body.routine.items.length, 2);
    await u.patch(`/routines/${routineId}`, { isPublic: false });
    assert.equal((await u.agent.get(`/routines/${r.slug}`)).status, 404, 'unshared routines are not public');
  });

  test('duplicate and delete', async () => {
    const dup = await u.post(`/routines/${routineId}/duplicate`);
    assert.equal(dup.status, 201);
    assert.match(dup.body.routine.title, /copy/i);
    assert.equal((await u.del(`/routines/${dup.body.routine.id}`)).status, 204);
    assert.equal((await u.get(`/routines/${dup.body.routine.id}`)).status, 404);
  });
});

describe('workouts, sets and personal records', () => {
  let workout;
  test('starting from a routine copies its exercises; only one active workout', async () => {
    const routineId = (await u.get('/routines')).body.routines.find((r) => r.title === 'Upper A').id;
    const res = await u.post('/workouts', { routineId });
    assert.equal(res.status, 201);
    workout = res.body.workout;
    assert.deepEqual(workout.exercises.map((e) => e.name), ['Squats', 'Bench Press']);
    assert.equal(workout.exercises[1].targetSets, 5);
    const again = await u.post('/workouts', {});
    assert.equal(again.status, 409);
    assert.equal(again.body.activeId, workout.id);
    assert.equal((await u.get('/workouts/active')).body.workout.id, workout.id);
  });

  test('sets are validated; the first session never shows a PR badge', async () => {
    const we = workout.exercises[1].id;
    for (const bad of [{ weightKg: -5, reps: 5 }, { weightKg: 50, reps: 0 }, { weightKg: 50, reps: 2.5 }, { weightKg: 50, reps: 5, rpe: 11 }, { weightKg: 1001, reps: 1 }]) {
      assert.equal((await u.post(`/workout-exercises/${we}/sets`, bad)).status, 400, JSON.stringify(bad));
    }
    const res = await u.post(`/workout-exercises/${we}/sets`, { weightKg: 60, reps: 5, rpe: 8 });
    assert.equal(res.status, 201);
    assert.deepEqual(res.body.pr, { weight: false, e1rm: false });
    assert.equal(res.body.set.e1rm, 70);
    await u.post(`/workout-exercises/${we}/sets`, { weightKg: 40, reps: 10, isWarmup: true });
    await u.post(`/workout-exercises/${we}/sets`, { weightKg: 62.5, reps: 3 });
  });

  test('finishing needs a set and stores records', async () => {
    const res = await u.post(`/workouts/${workout.id}/finish`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.records.filter((r) => r.previousKg !== null), [], 'no "beaten" records on the first session');
    const recs = await db.query('SELECT kind, value_kg, weight_kg, reps FROM personal_records WHERE user_id = $1 AND exercise_id = $2 ORDER BY kind', [u.id, bench]);
    assert.deepEqual(recs.map((r) => [r.kind, r.value_kg]), [['e1rm', 70], ['weight', 62.5]], 'warm-up set (40×10 = 53.3) is ignored');
    assert.equal((await db.one("SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = $1 AND kind = 'pr'", [u.id])).n, 0);
  });

  test('an empty workout cannot be finished', async () => {
    const w = (await u.post('/workouts', {})).body.workout;
    const res = await u.post(`/workouts/${w.id}/finish`);
    assert.equal(res.status, 400);
    assert.match(res.body.error, /at least one set/);
    assert.equal((await u.del(`/workouts/${w.id}`)).status, 204);
  });

  test('beating a record flags the set live and notifies after finishing; goals are reached', async () => {
    assert.equal((await u.post('/goals', { exerciseId: bench, targetKg: 65 })).status, 201);
    assert.equal((await u.post('/goals', { exerciseId: bench, targetKg: 70, targetDate: '2000-01-01' })).status, 400, 'past dates are rejected');
    const w = (await u.post('/workouts', { title: 'Heavy bench' })).body.workout;
    const added = (await u.post(`/workouts/${w.id}/exercises`, { exerciseId: bench })).body.workout;
    const we = added.exercises[0].id;
    assert.deepEqual(added.exercises[0].previous, [{ weightKg: 60, reps: 5 }, { weightKg: 62.5, reps: 3 }], 'last session (without warm-ups) is shown');
    const s = await u.post(`/workout-exercises/${we}/sets`, { weightKg: 65, reps: 5 });
    assert.deepEqual(s.body.pr, { weight: true, e1rm: true });
    const fin = await u.post(`/workouts/${w.id}/finish`);
    assert.equal(fin.body.goalsAchieved, 1);
    const e1 = fin.body.records.find((r) => r.kind === 'e1rm');
    assert.equal(e1.valueKg, 75.8);
    assert.equal(e1.previousKg, 70);
    const notes = (await u.get('/notifications')).body.notifications;
    assert.deepEqual(notes.map((n) => n.kind).sort(), ['goal', 'pr', 'welcome']);
    const goals = (await u.get('/goals')).body.goals;
    assert.ok(goals[0].achievedAt);
    assert.equal((await u.post('/notifications/read-all')).status, 200);
    assert.equal((await u.get('/notifications')).body.unread, 0);
  });

  test('editing or deleting a finished workout rebuilds the records', async () => {
    const hist = (await u.get('/workouts')).body;
    assert.equal(hist.total, 2);
    const heavy = hist.workouts.find((w) => w.title === 'Heavy bench');
    assert.equal(heavy.prCount, 2);
    assert.equal((await u.get('/workouts?q=heavy')).body.total, 1, 'search by title');
    assert.equal((await u.get('/workouts?q=squats')).body.total, 1, 'search by exercise name');
    assert.equal((await u.get('/workouts?from=2000-01-01&to=2000-12-31')).body.total, 0, 'date filter');
    assert.equal((await u.del(`/workouts/${heavy.id}`)).status, 204);
    const rec = await db.one("SELECT value_kg FROM personal_records WHERE user_id = $1 AND exercise_id = $2 AND kind = 'weight'", [u.id, bench]);
    assert.equal(rec.value_kg, 62.5, 'record falls back to the remaining workout');
  });

  test('statistics, progress and CSV export', async () => {
    const o = (await u.get('/stats/overview')).body;
    assert.equal(o.totalWorkouts, 1);
    assert.ok(o.streakWeeks >= 1);
    assert.equal(o.heatmap.length, 1);
    const p = (await u.get(`/stats/exercise/${bench}`)).body;
    assert.equal(p.points.length, 1);
    assert.equal(p.points[0].e1rm, 70);
    assert.equal(p.records.weight.valueKg, 62.5);
    await db.query("UPDATE workouts SET title = '=HYPERLINK(\"x\")' WHERE user_id = $1", [u.id]);
    const csv = await u.agent.get('/app/settings/export.csv');
    assert.equal(csv.status, 200);
    assert.match(csv.headers['content-type'], /text\/csv/);
    assert.match(csv.text, /"'=HYPERLINK\(""x""\)"/, 'formula cells are neutralised');
    assert.match(csv.text, /"60","5","8","no"/);
  });
});
