// Workouts (training sessions), their exercises and sets, and personal records.
import { one, query, transaction } from '../db/index.js';
import { e1rm } from '../utils/training.js';

// ---------- Reading ----------

export async function detail(id, userId) {
  const w = await one(
    `SELECT w.*, r.title AS routine_title FROM workouts w LEFT JOIN routines r ON r.id = w.routine_id
     WHERE w.id = $1 AND w.user_id = $2`,
    [id, userId]
  );
  if (!w) return null;
  const exercises = await query(
    `SELECT we.id, we.exercise_id, we.position, we.rest_seconds, we.target_sets, we.reps_min, we.reps_max,
            e.name, e.slug, e.image_url, e.source,
            COALESCE((SELECT array_agg(m.name ORDER BY m.name) FROM exercise_muscles em JOIN muscles m ON m.id = em.muscle_id
                      WHERE em.exercise_id = e.id AND em.is_primary), '{}') AS muscles
     FROM workout_exercises we JOIN exercises e ON e.id = we.exercise_id
     WHERE we.workout_id = $1 ORDER BY we.position, we.id`,
    [id]
  );
  const sets = await query(
    `SELECT s.* FROM workout_sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id
     WHERE we.workout_id = $1 ORDER BY s.set_number`,
    [id]
  );
  // The last time each exercise was trained (shown as "Previous" in the logger).
  const previous = exercises.length
    ? await query(
        `SELECT DISTINCT ON (we.exercise_id) we.exercise_id,
                (SELECT json_agg(json_build_object('weight_kg', s.weight_kg, 'reps', s.reps) ORDER BY s.set_number)
                 FROM workout_sets s WHERE s.workout_exercise_id = we.id AND NOT s.is_warmup) AS sets
         FROM workout_exercises we JOIN workouts w2 ON w2.id = we.workout_id
         WHERE w2.user_id = $1 AND w2.id <> $2 AND w2.finished_at IS NOT NULL AND we.exercise_id = ANY($3::int[])
           AND EXISTS (SELECT 1 FROM workout_sets s WHERE s.workout_exercise_id = we.id)
         ORDER BY we.exercise_id, w2.started_at DESC`,
        [userId, id, exercises.map((e) => e.exercise_id)]
      )
    : [];
  const prevMap = new Map(previous.map((p) => [p.exercise_id, p.sets || []]));
  for (const ex of exercises) {
    ex.sets = sets.filter((s) => s.workout_exercise_id === ex.id);
    ex.previous = prevMap.get(ex.exercise_id) || [];
  }
  w.exercises = exercises;
  return w;
}

export const active = (userId) => one('SELECT id, title, started_at FROM workouts WHERE user_id = $1 AND finished_at IS NULL', [userId]);

export async function history(userId, { q = '', from = null, to = null, limit = 20, offset = 0 }) {
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const rows = await query(
    `SELECT w.id, w.title, w.started_at, w.finished_at,
            EXTRACT(EPOCH FROM (w.finished_at - w.started_at))::int AS duration_s,
            (SELECT COUNT(*) FROM workout_sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id WHERE we.workout_id = w.id AND NOT s.is_warmup) AS set_count,
            (SELECT COALESCE(SUM(s.weight_kg * s.reps), 0) FROM workout_sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id WHERE we.workout_id = w.id AND NOT s.is_warmup) AS volume_kg,
            (SELECT array_agg(e.name ORDER BY we.position) FROM workout_exercises we JOIN exercises e ON e.id = we.exercise_id WHERE we.workout_id = w.id) AS exercise_names,
            (SELECT COUNT(*) FROM personal_records pr JOIN workout_sets s ON s.id = pr.set_id JOIN workout_exercises we ON we.id = s.workout_exercise_id WHERE we.workout_id = w.id) AS pr_count,
            COUNT(*) OVER() AS total
     FROM workouts w
     WHERE w.user_id = $1 AND w.finished_at IS NOT NULL
       AND ($2 = '' OR w.title ILIKE $3 OR EXISTS (SELECT 1 FROM workout_exercises we JOIN exercises e ON e.id = we.exercise_id
                                                   WHERE we.workout_id = w.id AND e.name ILIKE $3))
       AND ($4::date IS NULL OR w.started_at >= $4::date)
       AND ($5::date IS NULL OR w.started_at < $5::date + 1)
     ORDER BY w.started_at DESC LIMIT $6 OFFSET $7`,
    [userId, q, like, from, to, limit, offset]
  );
  return { rows, total: rows[0]?.total ?? 0 };
}

// ---------- Writing ----------

/** Start a workout, optionally from a routine (copies its exercises and targets). */
export async function start(userId, { routineId = null, title = null }) {
  return transaction(async (tx) => {
    let routine = null;
    if (routineId) {
      routine = await tx.one('SELECT id, title FROM routines WHERE id = $1 AND user_id = $2', [routineId, userId]);
      if (!routine) return { error: 'routine_not_found' };
    }
    const existing = await tx.one('SELECT id FROM workouts WHERE user_id = $1 AND finished_at IS NULL', [userId]);
    if (existing) return { error: 'already_active', id: existing.id };
    const name = title || routine?.title || defaultTitle();
    const w = await tx.one('INSERT INTO workouts (user_id, routine_id, title) VALUES ($1, $2, $3) RETURNING id', [userId, routine?.id ?? null, name]);
    if (routine) {
      await tx.query(
        `INSERT INTO workout_exercises (workout_id, exercise_id, position, rest_seconds, target_sets, reps_min, reps_max)
         SELECT $1, exercise_id, position, rest_seconds, target_sets, reps_min, reps_max FROM routine_exercises WHERE routine_id = $2`,
        [w.id, routine.id]
      );
    }
    return { id: w.id };
  });
}

function defaultTitle() {
  const h = new Date().getUTCHours();
  return h < 11 ? 'Morning workout' : h < 17 ? 'Afternoon workout' : 'Evening workout';
}

export const owned = (id, userId) => one('SELECT id, user_id, finished_at, started_at, title FROM workouts WHERE id = $1 AND user_id = $2', [id, userId]);

export function update(id, { title, notes }) {
  return one('UPDATE workouts SET title = COALESCE($2, title), notes = COALESCE($3, notes) WHERE id = $1 RETURNING *', [id, title ?? null, notes ?? null]);
}

export const remove = (id, userId) => query('DELETE FROM workouts WHERE id = $1 AND user_id = $2 RETURNING id', [id, userId]);

export function addExercise(workoutId, exerciseId) {
  return one(
    `INSERT INTO workout_exercises (workout_id, exercise_id, position)
     VALUES ($1, $2, (SELECT COALESCE(MAX(position), -1) + 1 FROM workout_exercises WHERE workout_id = $1)) RETURNING id`,
    [workoutId, exerciseId]
  );
}

/** Workout exercise with its owner (for authorization). */
export const findWorkoutExercise = (id) =>
  one(`SELECT we.*, w.user_id, w.finished_at FROM workout_exercises we JOIN workouts w ON w.id = we.workout_id WHERE we.id = $1`, [id]);

export const removeWorkoutExercise = (id) => query('DELETE FROM workout_exercises WHERE id = $1', [id]);

export function addSet(workoutExerciseId, { weightKg, reps, rpe = null, isWarmup = false }) {
  return one(
    `INSERT INTO workout_sets (workout_exercise_id, set_number, weight_kg, reps, rpe, is_warmup)
     VALUES ($1, (SELECT COALESCE(MAX(set_number), 0) + 1 FROM workout_sets WHERE workout_exercise_id = $1), $2, $3, $4, $5)
     RETURNING *`,
    [workoutExerciseId, weightKg, reps, rpe, isWarmup]
  );
}

export const findSet = (id) =>
  one(
    `SELECT s.*, we.exercise_id, we.workout_id, w.user_id, w.finished_at
     FROM workout_sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id JOIN workouts w ON w.id = we.workout_id
     WHERE s.id = $1`,
    [id]
  );

export function updateSet(id, { weightKg, reps, rpe, isWarmup }) {
  return one(
    `UPDATE workout_sets SET weight_kg = COALESCE($2, weight_kg), reps = COALESCE($3, reps),
       rpe = CASE WHEN $6 THEN $4 ELSE rpe END, is_warmup = COALESCE($5, is_warmup)
     WHERE id = $1 RETURNING *`,
    [id, weightKg ?? null, reps ?? null, rpe ?? null, isWarmup ?? null, rpe !== undefined]
  );
}

export async function removeSet(id) {
  return transaction(async (tx) => {
    const s = await tx.one('DELETE FROM workout_sets WHERE id = $1 RETURNING workout_exercise_id, set_number', [id]);
    if (s) {
      await tx.query('UPDATE workout_sets SET set_number = set_number - 1 WHERE workout_exercise_id = $1 AND set_number > $2', [s.workout_exercise_id, s.set_number]);
    }
    return s;
  });
}

// ---------- Personal records ----------

export const recordsFor = (userId, exerciseId) =>
  query('SELECT kind, value_kg, weight_kg, reps, achieved_at FROM personal_records WHERE user_id = $1 AND exercise_id = $2', [userId, exerciseId]);

/** Would this set beat the user's stored records? (Used for the live "PR" badge.) */
export async function wouldBeRecord(userId, exerciseId, weightKg, reps) {
  const recs = await recordsFor(userId, exerciseId);
  const best = Object.fromEntries(recs.map((r) => [r.kind, r.value_kg]));
  // Only an improvement on an existing record counts (the first session for an exercise is not a "PR").
  return { weight: best.weight !== undefined && weightKg > best.weight, e1rm: best.e1rm !== undefined && e1rm(weightKg, reps) > best.e1rm };
}

/**
 * Finish a workout: set finished_at and update personal records from its sets.
 * Returns the list of new records, so the caller can create notifications.
 */
export async function finish(id, userId) {
  return transaction(async (tx) => {
    const w = await tx.one('SELECT * FROM workouts WHERE id = $1 AND user_id = $2 FOR UPDATE', [id, userId]);
    if (!w) return null;
    if (w.finished_at) return { workout: w, records: [], alreadyFinished: true };
    const finished = await tx.one('UPDATE workouts SET finished_at = now() WHERE id = $1 RETURNING *', [id]);
    const sets = await tx.query(
      `SELECT s.id, s.weight_kg, s.reps, we.exercise_id, e.name AS exercise_name
       FROM workout_sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id JOIN exercises e ON e.id = we.exercise_id
       WHERE we.workout_id = $1 AND NOT s.is_warmup AND s.weight_kg > 0`,
      [id]
    );
    const records = [];
    const byExercise = new Map();
    for (const s of sets) {
      const list = byExercise.get(s.exercise_id) || [];
      list.push(s);
      byExercise.set(s.exercise_id, list);
    }
    for (const [exerciseId, list] of byExercise) {
      const bestWeight = list.reduce((a, b) => (b.weight_kg > a.weight_kg || (b.weight_kg === a.weight_kg && b.reps > a.reps) ? b : a));
      const bestE1rm = list.reduce((a, b) => (e1rm(b.weight_kg, b.reps) > e1rm(a.weight_kg, a.reps) ? b : a));
      for (const [kind, s, value] of [['weight', bestWeight, bestWeight.weight_kg], ['e1rm', bestE1rm, e1rm(bestE1rm.weight_kg, bestE1rm.reps)]]) {
        const current = await tx.one('SELECT value_kg FROM personal_records WHERE user_id = $1 AND exercise_id = $2 AND kind = $3', [userId, exerciseId, kind]);
        if (current && current.value_kg >= value) continue;
        await tx.query(
          `INSERT INTO personal_records (user_id, exercise_id, kind, value_kg, weight_kg, reps, set_id, achieved_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (user_id, exercise_id, kind) DO UPDATE SET value_kg = EXCLUDED.value_kg, weight_kg = EXCLUDED.weight_kg,
             reps = EXCLUDED.reps, set_id = EXCLUDED.set_id, achieved_at = EXCLUDED.achieved_at`,
          [userId, exerciseId, kind, value, s.weight_kg, s.reps, s.id, finished.started_at]
        );
        records.push({ kind, exerciseId, exerciseName: s.exercise_name, valueKg: value, weightKg: s.weight_kg, reps: s.reps, previousKg: current?.value_kg ?? null });
      }
    }
    return { workout: finished, records };
  });
}

/** Rebuild one user's records for one exercise from all finished workouts (after edits/deletes). */
export async function rebuildRecords(userId, exerciseId) {
  return transaction(async (tx) => {
    await tx.query('DELETE FROM personal_records WHERE user_id = $1 AND exercise_id = $2', [userId, exerciseId]);
    const sets = await tx.query(
      `SELECT s.id, s.weight_kg, s.reps, w.started_at FROM workout_sets s
       JOIN workout_exercises we ON we.id = s.workout_exercise_id JOIN workouts w ON w.id = we.workout_id
       WHERE w.user_id = $1 AND we.exercise_id = $2 AND w.finished_at IS NOT NULL AND NOT s.is_warmup AND s.weight_kg > 0`,
      [userId, exerciseId]
    );
    if (!sets.length) return;
    const bw = sets.reduce((a, b) => (b.weight_kg > a.weight_kg || (b.weight_kg === a.weight_kg && b.reps > a.reps) ? b : a));
    const be = sets.reduce((a, b) => (e1rm(b.weight_kg, b.reps) > e1rm(a.weight_kg, a.reps) ? b : a));
    for (const [kind, s, value] of [['weight', bw, bw.weight_kg], ['e1rm', be, e1rm(be.weight_kg, be.reps)]]) {
      await tx.query(
        `INSERT INTO personal_records (user_id, exercise_id, kind, value_kg, weight_kg, reps, set_id, achieved_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [userId, exerciseId, kind, value, s.weight_kg, s.reps, s.id, s.started_at]
      );
    }
  });
}
