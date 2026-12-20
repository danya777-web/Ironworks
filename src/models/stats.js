// Progress statistics computed with SQL aggregates.
import { one, query } from '../db/index.js';

export async function overview(userId) {
  const [week, totals, streakRows, heat, recent, muscles] = await Promise.all([
    one(
      `SELECT COUNT(DISTINCT w.id) AS workouts,
              COALESCE(SUM(s.weight_kg * s.reps) FILTER (WHERE NOT s.is_warmup), 0) AS volume_kg,
              COUNT(s.id) FILTER (WHERE NOT s.is_warmup) AS sets
       FROM workouts w LEFT JOIN workout_exercises we ON we.workout_id = w.id LEFT JOIN workout_sets s ON s.workout_exercise_id = we.id
       WHERE w.user_id = $1 AND w.finished_at IS NOT NULL AND w.started_at >= date_trunc('week', now())`,
      [userId]
    ),
    one(
      `SELECT COUNT(*) AS workouts, MIN(started_at) AS first_at
       FROM workouts WHERE user_id = $1 AND finished_at IS NOT NULL`,
      [userId]
    ),
    // Weekly streak: consecutive weeks (up to this week) with at least one workout.
    query(
      `SELECT DISTINCT date_trunc('week', started_at)::date AS wk FROM workouts
       WHERE user_id = $1 AND finished_at IS NOT NULL ORDER BY wk DESC LIMIT 104`,
      [userId]
    ),
    // Heatmap: number of workouts per day for the last 26 weeks.
    query(
      `SELECT started_at::date AS day, COUNT(*) AS n FROM workouts
       WHERE user_id = $1 AND finished_at IS NOT NULL AND started_at >= now() - interval '182 days'
       GROUP BY day ORDER BY day`,
      [userId]
    ),
    query(
      `SELECT pr.kind, pr.value_kg, pr.weight_kg, pr.reps, pr.achieved_at, e.name AS exercise_name, e.slug, e.id AS exercise_id
       FROM personal_records pr JOIN exercises e ON e.id = pr.exercise_id
       WHERE pr.user_id = $1 AND pr.kind = 'e1rm' ORDER BY pr.achieved_at DESC LIMIT 5`,
      [userId]
    ),
    // Sets per primary muscle in the last 7 days.
    query(
      `SELECT m.name AS muscle, COUNT(s.id) AS sets
       FROM workouts w JOIN workout_exercises we ON we.workout_id = w.id JOIN workout_sets s ON s.workout_exercise_id = we.id
       JOIN exercise_muscles em ON em.exercise_id = we.exercise_id AND em.is_primary JOIN muscles m ON m.id = em.muscle_id
       WHERE w.user_id = $1 AND w.finished_at IS NOT NULL AND NOT s.is_warmup AND w.started_at >= now() - interval '7 days'
       GROUP BY m.name ORDER BY sets DESC LIMIT 8`,
      [userId]
    ),
  ]);
  return { week, totals, streakWeeks: weeklyStreak(streakRows.map((r) => r.wk)), heatmap: heat, recentRecords: recent, muscles };
}

function weeklyStreak(weeks) {
  if (!weeks.length) return 0;
  const monday = (d) => {
    const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
    return x.getTime();
  };
  const set = new Set(weeks.map((w) => monday(new Date(w))));
  let cursor = monday(new Date());
  if (!set.has(cursor)) cursor -= 7 * 86400000; // this week not trained yet – streak can still continue from last week
  let n = 0;
  while (set.has(cursor)) {
    n++;
    cursor -= 7 * 86400000;
  }
  return n;
}

/** History of one exercise: per workout best e1RM, top weight and volume. */
export async function exerciseHistory(userId, exerciseId) {
  const points = await query(
    `SELECT w.id AS workout_id, w.started_at,
            MAX(CASE WHEN s.reps = 1 THEN s.weight_kg ELSE s.weight_kg * (1 + s.reps / 30.0) END) AS e1rm,
            MAX(s.weight_kg) AS top_weight,
            SUM(s.weight_kg * s.reps) AS volume,
            COUNT(s.id) AS sets
     FROM workouts w JOIN workout_exercises we ON we.workout_id = w.id JOIN workout_sets s ON s.workout_exercise_id = we.id
     WHERE w.user_id = $1 AND we.exercise_id = $2 AND w.finished_at IS NOT NULL AND NOT s.is_warmup
     GROUP BY w.id ORDER BY w.started_at`,
    [userId, exerciseId]
  );
  const records = await query('SELECT kind, value_kg, weight_kg, reps, achieved_at FROM personal_records WHERE user_id = $1 AND exercise_id = $2', [userId, exerciseId]);
  return { points: points.map((p) => ({ ...p, e1rm: Math.round(p.e1rm * 10) / 10 })), records };
}

/** Exercises the user has trained, most frequent first (for the progress picker). */
export function trainedExercises(userId) {
  return query(
    `SELECT e.id, e.name, e.slug, COUNT(DISTINCT w.id) AS sessions, MAX(w.started_at) AS last_at
     FROM workouts w JOIN workout_exercises we ON we.workout_id = w.id JOIN exercises e ON e.id = we.exercise_id
     WHERE w.user_id = $1 AND w.finished_at IS NOT NULL AND EXISTS (SELECT 1 FROM workout_sets s WHERE s.workout_exercise_id = we.id)
     GROUP BY e.id ORDER BY sessions DESC, e.name LIMIT 50`,
    [userId]
  );
}

export async function adminStats() {
  return one(
    `SELECT (SELECT COUNT(*) FROM users) AS users,
            (SELECT COUNT(*) FROM users WHERE created_at > now() - interval '7 days') AS new_users,
            (SELECT COUNT(*) FROM workouts WHERE finished_at IS NOT NULL) AS workouts,
            (SELECT COUNT(*) FROM workout_sets) AS sets,
            (SELECT COUNT(*) FROM exercises WHERE source = 'wger') AS exercises,
            (SELECT COUNT(*) FROM routines WHERE is_public) AS public_routines`
  );
}
