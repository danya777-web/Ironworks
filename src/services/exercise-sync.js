// Imports the wger exercise library into our PostgreSQL database.
// The app then reads exercises from its own database: pages are fast and the
// library keeps working even when wger is unavailable.
import { one, query, transaction } from '../db/index.js';
import { fetchAllExercises } from './wger.js';
import { slugify } from '../utils/text.js';

async function upsertLookup(tx, table, item, extra = {}) {
  if (!item) return null;
  if (table === 'muscles') {
    const row = await tx.one(
      `INSERT INTO muscles (wger_id, name, latin, is_front) VALUES ($1, $2, $3, $4)
       ON CONFLICT (wger_id) DO UPDATE SET name = EXCLUDED.name, latin = EXCLUDED.latin, is_front = EXCLUDED.is_front
       RETURNING id`,
      [item.wgerId, item.name, item.latin, item.isFront]
    );
    return row.id;
  }
  const row = await tx.one(
    `INSERT INTO ${table} (wger_id, name) VALUES ($1, $2)
     ON CONFLICT (wger_id) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
    [item.wgerId, item.name, ...Object.values(extra)]
  );
  return row.id;
}

async function saveExercise(tx, ex) {
  const categoryId = await upsertLookup(tx, 'categories', ex.category);
  const slug = `${slugify(ex.name)}-${ex.wgerId}`;
  const row = await tx.one(
    `INSERT INTO exercises (wger_id, source, name, slug, category_id, description, image_url, image_author,
                            license_name, license_url, license_author, updated_at)
     VALUES ($1, 'wger', $2, $3, $4, $5, $6, $7, $8, $9, $10, now())
     ON CONFLICT (wger_id) DO UPDATE SET name = EXCLUDED.name, slug = EXCLUDED.slug, category_id = EXCLUDED.category_id,
       description = EXCLUDED.description, image_url = EXCLUDED.image_url, image_author = EXCLUDED.image_author,
       license_name = EXCLUDED.license_name, license_url = EXCLUDED.license_url, license_author = EXCLUDED.license_author,
       updated_at = now()
     RETURNING id`,
    [ex.wgerId, ex.name, slug, categoryId, ex.description, ex.imageUrl, ex.imageAuthor, ex.licenseName, ex.licenseUrl, ex.licenseAuthor]
  );
  await tx.query('DELETE FROM exercise_muscles WHERE exercise_id = $1', [row.id]);
  await tx.query('DELETE FROM exercise_equipment WHERE exercise_id = $1', [row.id]);
  const seen = new Set();
  for (const [list, isPrimary] of [[ex.primaryMuscles, true], [ex.secondaryMuscles, false]]) {
    for (const m of list) {
      const muscleId = await upsertLookup(tx, 'muscles', m);
      if (seen.has(muscleId)) continue;
      seen.add(muscleId);
      await tx.query('INSERT INTO exercise_muscles (exercise_id, muscle_id, is_primary) VALUES ($1, $2, $3)', [row.id, muscleId, isPrimary]);
    }
  }
  for (const e of ex.equipment) {
    const equipmentId = await upsertLookup(tx, 'equipment', e);
    await tx.query('INSERT INTO exercise_equipment (exercise_id, equipment_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [row.id, equipmentId]);
  }
}

/** Run a full sync and record it in api_sync_log. */
export async function syncExercises({ triggeredBy = null, log = () => {} } = {}) {
  const running = await one("SELECT id FROM api_sync_log WHERE status = 'running' AND started_at > now() - interval '10 minutes'");
  if (running) throw Object.assign(new Error('A sync is already running.'), { status: 409, expose: true });
  const entry = await one('INSERT INTO api_sync_log (triggered_by) VALUES ($1) RETURNING id', [triggeredBy]);
  let count = 0;
  try {
    const { pages } = await fetchAllExercises(async (list) => {
      await transaction(async (tx) => {
        for (const ex of list) await saveExercise(tx, ex);
      });
      count += list.length;
      log(`[sync] ${count} exercises saved`);
    });
    await query("UPDATE api_sync_log SET status = 'success', finished_at = now(), exercises = $2, message = $3 WHERE id = $1", [entry.id, count, `${pages} pages`]);
    return { count, pages };
  } catch (err) {
    await query("UPDATE api_sync_log SET status = 'failed', finished_at = now(), exercises = $2, message = $3 WHERE id = $1", [entry.id, count, String(err.message).slice(0, 300)]);
    throw err;
  }
}

export async function exerciseCount() {
  return (await one("SELECT COUNT(*)::int AS n FROM exercises WHERE source = 'wger'")).n;
}
