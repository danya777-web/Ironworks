// Demo data: a demo athlete with 8 weeks of training history, routines and goals,
// plus an administrator. Run after the exercise sync.
//   npm run db:seed              – (re)create demo data (removes the old demo users first)
//   node scripts/seed.js --if-empty – only when there are no users yet (used at deploy)
//
// The admin password comes from ADMIN_PASSWORD (required in production).
import 'dotenv/config';
import { closePool, one, query, transaction } from '../src/db/index.js';
import { hashPassword } from '../src/services/auth.js';
import { rebuildRecords } from '../src/models/workouts.js';
import { randomSuffix, slugify } from '../src/utils/text.js';

export const DEMO_EMAIL = 'demo@ironworks.app';
export const DEMO_PASSWORD = 'Demo12345';

/** Find a library exercise by name patterns, preferring exact names and ones with images. */
async function pick(patterns, fallbackName, demoId, category) {
  for (const p of patterns) {
    const row = await one(
      `SELECT id, name FROM exercises WHERE source = 'wger' AND lower(name) LIKE $1
       ORDER BY (lower(name) = $2) DESC, (image_url IS NOT NULL) DESC, length(name) LIMIT 1`,
      [`%${p}%`, p]
    );
    if (row) return row.id;
  }
  // Not in the synced library: create a custom exercise for the demo user (never pretend it came from wger).
  const row = await one(
    `INSERT INTO exercises (source, owner_id, name, slug, category_id) VALUES ('custom', $1, $2, $3, (SELECT id FROM categories WHERE name = $4)) RETURNING id`,
    [demoId, fallbackName, `${slugify(fallbackName)}-${randomSuffix()}`, category]
  );
  return row.id;
}

export async function seed({ log = console.log } = {}) {
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@ironworks.app').toLowerCase();
  let adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword) {
    // Never invent an admin password in production: without ADMIN_PASSWORD the admin is simply not created.
    if (process.env.NODE_ENV === 'production') log('[seed] ADMIN_PASSWORD is not set – skipping the admin account.');
    else adminPassword = 'Admin12345';
  }

  await query('DELETE FROM users WHERE lower(email) IN ($1, $2)', [DEMO_EMAIL, adminEmail]);
  const [demoHash, adminHash] = await Promise.all([hashPassword(DEMO_PASSWORD), adminPassword ? hashPassword(adminPassword) : null]);
  const demo = await one(
    `INSERT INTO users (email, display_name, password_hash, unit, bar_weight_kg, bodyweight_kg, created_at, last_login_at)
     VALUES ($1, 'Anna Kalniņa', $2, 'kg', 20, 64, now() - interval '60 days', now()) RETURNING id`,
    [DEMO_EMAIL, demoHash]
  );
  if (adminHash) await one(`INSERT INTO users (email, display_name, password_hash, role) VALUES ($1, 'Ironworks Admin', $2, 'admin') RETURNING id`, [adminEmail, adminHash]);

  const ex = {
    bench: await pick(['bench press'], 'Bench Press', demo.id, 'Chest'),
    incline: await pick(['incline dumbbell', 'incline bench press', 'incline'], 'Incline Dumbbell Press', demo.id, 'Chest'),
    ohp: await pick(['overhead press', 'shoulder press', 'military press'], 'Overhead Press', demo.id, 'Shoulders'),
    lateral: await pick(['lateral raise'], 'Lateral Raises', demo.id, 'Shoulders'),
    pushdown: await pick(['triceps pushdown', 'pushdown', 'triceps extension'], 'Triceps Pushdown', demo.id, 'Arms'),
    deadlift: await pick(['deadlifts', 'deadlift'], 'Deadlift', demo.id, 'Back'),
    pullup: await pick(['pull-ups', 'pull-up', 'pull up', 'chin-up'], 'Pull-ups', demo.id, 'Back'),
    row: await pick(['bent over barbell row', 'bent over row', 'barbell row', 'rowing'], 'Barbell Row', demo.id, 'Back'),
    curl: await pick(['biceps curls with barbell', 'barbell curl', 'biceps curl'], 'Barbell Curl', demo.id, 'Arms'),
    squat: await pick(['squats', 'squat'], 'Squat', demo.id, 'Legs'),
    rdl: await pick(['romanian deadlift', 'stiff-legged deadlift'], 'Romanian Deadlift', demo.id, 'Legs'),
    legpress: await pick(['leg press'], 'Leg Press', demo.id, 'Legs'),
    calf: await pick(['calf raise'], 'Calf Raises', demo.id, 'Calves'),
  };

  // Routines: [title, public?, description, [exerciseKey, sets, repsMin, repsMax, rest]]
  const plans = [
    ['Push day', true, 'Chest, shoulders and triceps. Heavy bench first, then volume work.', [['bench', 4, 5, 6, 150], ['incline', 3, 8, 10, 120], ['ohp', 3, 6, 8, 120], ['lateral', 3, 12, 15, 60], ['pushdown', 3, 10, 12, 60]]],
    ['Pull day', false, 'Back and biceps.', [['deadlift', 3, 5, 5, 180], ['pullup', 3, 6, 10, 120], ['row', 3, 8, 10, 90], ['curl', 3, 10, 12, 60]]],
    ['Leg day', true, 'Squat-focused lower body session for strength and size.', [['squat', 4, 5, 6, 180], ['rdl', 3, 8, 10, 120], ['legpress', 3, 10, 12, 90], ['calf', 4, 12, 15, 60]]],
  ];
  const routineIds = [];
  for (const [title, isPublic, description, items] of plans) {
    const r = await one('INSERT INTO routines (user_id, title, slug, description, is_public) VALUES ($1, $2, $3, $4, $5) RETURNING id', [demo.id, title, `${slugify(title)}-${randomSuffix()}`, description, isPublic]);
    routineIds.push({ id: r.id, items });
    for (const [i, [key, sets, rmin, rmax, rest]] of items.entries()) {
      await query('INSERT INTO routine_exercises (routine_id, exercise_id, position, target_sets, reps_min, reps_max, rest_seconds) VALUES ($1,$2,$3,$4,$5,$6,$7)', [r.id, ex[key], i, sets, rmin, rmax, rest]);
    }
  }

  // Starting working weights (kg) and weekly progression.
  const start = { bench: 50, incline: 16, ohp: 30, lateral: 7, pushdown: 22.5, deadlift: 80, pullup: 0, row: 40, curl: 20, squat: 65, rdl: 50, legpress: 100, calf: 0 };
  const step = { bench: 1.25, incline: 0.5, ohp: 1.25, lateral: 0.25, pushdown: 1.25, deadlift: 2.5, pullup: 0, row: 1.25, curl: 0.5, squat: 2.5, rdl: 1.25, legpress: 5, calf: 0 };
  const round = (kg) => Math.round(kg / 1.25) * 1.25;

  let workouts = 0;
  await transaction(async (tx) => {
    for (let week = 8; week >= 0; week--) {
      for (const [d, ri] of [[0, 0], [2, 1], [4, 2]]) {
        const daysAgo = week * 7 + (6 - d) - 3;
        if (daysAgo < 1) continue; // nothing in the future, keep today free for the demo
        const routine = routineIds[ri];
        const started = `now() - interval '${daysAgo} days' + interval '${17 + (ri % 2)} hours' - interval '${new Date().getUTCHours()} hours'`;
        const w = await tx.one(`INSERT INTO workouts (user_id, routine_id, title, started_at, finished_at) VALUES ($1, $2, $3, ${started}, ${started} + interval '${55 + ri * 6} minutes') RETURNING id`, [demo.id, routine.id, plans[ri][0]]);
        workouts++;
        const progress = 8 - week;
        for (const [i, [key, sets, rmin, rmax, rest]] of routine.items.entries()) {
          const we = await tx.one('INSERT INTO workout_exercises (workout_id, exercise_id, position, rest_seconds, target_sets, reps_min, reps_max) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id', [w.id, ex[key], i, rest, sets, rmin, rmax]);
          const weight = round(start[key] + step[key] * progress);
          for (let s = 1; s <= sets; s++) {
            const reps = Math.max(rmin, rmax - (s - 1) - (week % 2));
            await tx.query('INSERT INTO workout_sets (workout_exercise_id, set_number, weight_kg, reps, rpe) VALUES ($1,$2,$3,$4,$5)', [we.id, s, weight, reps, s === sets ? 8.5 : 7.5]);
          }
        }
      }
    }
  });
  for (const id of new Set(Object.values(ex))) await rebuildRecords(demo.id, id);

  await query(`INSERT INTO goals (user_id, exercise_id, target_kg, target_date) VALUES ($1, $2, 70, (now() + interval '60 days')::date), ($1, $3, 100, (now() + interval '90 days')::date), ($1, $4, 50, NULL)`, [demo.id, ex.bench, ex.squat, ex.ohp]);
  await query(`UPDATE goals SET achieved_at = now() - interval '3 days' WHERE user_id = $1 AND exercise_id = $2`, [demo.id, ex.ohp]).catch(() => {});
  await query(
    `INSERT INTO notifications (user_id, kind, title, body, link, created_at, read_at) VALUES
      ($1, 'welcome', 'Welcome to Ironworks', 'Start your first workout, or build a routine you can repeat every week.', '/app/routines', now() - interval '60 days', now() - interval '59 days'),
      ($1, 'pr', 'New PR: Squat', 'Your estimated one-rep max went up again. Keep the streak going.', '/app/progress?exercise=' || $2::text, now() - interval '4 days', NULL)`,
    [demo.id, ex.squat]
  );
  log(`[seed] demo user ${DEMO_EMAIL} with ${workouts} workouts${adminHash ? `; admin ${adminEmail}` : ''}`);
  return { demoId: demo.id };
}

if (process.argv[1]?.endsWith('seed.js')) {
  try {
    if (process.argv.includes('--if-empty') && (await one('SELECT COUNT(*)::int AS n FROM users')).n > 0) console.log('[seed] users exist – skipping');
    else await seed();
  } catch (err) {
    console.error(`[seed] failed: ${err.message}`);
    process.exitCode = 1;
  } finally {
    await closePool();
  }
}
