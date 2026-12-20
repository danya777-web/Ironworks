// Routines: reusable workout templates owned by a user, optionally shared publicly.
import { one, query, transaction } from '../db/index.js';
import { randomSuffix, slugify } from '../utils/text.js';

const ITEM_FIELDS = `re.id, re.exercise_id, re.position, re.target_sets, re.reps_min, re.reps_max, re.rest_seconds, re.notes,
  e.name AS exercise_name, e.slug AS exercise_slug, e.image_url, e.source,
  COALESCE((SELECT array_agg(m.name ORDER BY m.name) FROM exercise_muscles em JOIN muscles m ON m.id = em.muscle_id
            WHERE em.exercise_id = e.id AND em.is_primary), '{}') AS muscles`;

export function listForUser(userId) {
  return query(
    `SELECT r.id, r.title, r.slug, r.description, r.is_public, r.updated_at,
            (SELECT COUNT(*) FROM routine_exercises re WHERE re.routine_id = r.id) AS exercise_count,
            (SELECT COALESCE(SUM(target_sets), 0) FROM routine_exercises re WHERE re.routine_id = r.id) AS set_count,
            (SELECT array_agg(e.name ORDER BY re.position) FROM routine_exercises re JOIN exercises e ON e.id = re.exercise_id
              WHERE re.routine_id = r.id) AS exercise_names,
            (SELECT MAX(w.started_at) FROM workouts w WHERE w.routine_id = r.id) AS last_used
     FROM routines r WHERE r.user_id = $1 ORDER BY r.updated_at DESC`,
    [userId]
  );
}

export async function findOwned(id, userId) {
  const r = await one('SELECT * FROM routines WHERE id = $1 AND user_id = $2', [id, userId]);
  if (r) r.items = await items(r.id);
  return r;
}

export async function findPublicBySlug(slug) {
  const r = await one(
    `SELECT r.*, u.display_name AS owner_name FROM routines r JOIN users u ON u.id = r.user_id
     WHERE r.slug = $1 AND r.is_public AND NOT u.is_blocked`,
    [slug]
  );
  if (r) r.items = await items(r.id);
  return r;
}

export const items = (routineId) =>
  query(`SELECT ${ITEM_FIELDS} FROM routine_exercises re JOIN exercises e ON e.id = re.exercise_id WHERE re.routine_id = $1 ORDER BY re.position, re.id`, [routineId]);

export function listPublic(limit = 6) {
  return query(
    `SELECT r.id, r.title, r.slug, r.description, r.updated_at, u.display_name AS owner_name,
            (SELECT COUNT(*) FROM routine_exercises re WHERE re.routine_id = r.id) AS exercise_count
     FROM routines r JOIN users u ON u.id = r.user_id
     WHERE r.is_public AND NOT u.is_blocked ORDER BY r.updated_at DESC LIMIT $1`,
    [limit]
  );
}

export const listPublicForSitemap = () => query('SELECT slug, updated_at FROM routines WHERE is_public ORDER BY updated_at DESC LIMIT 5000');

export function create(userId, { title, description = '', isPublic = false }) {
  return one(
    `INSERT INTO routines (user_id, title, slug, description, is_public) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [userId, title, `${slugify(title)}-${randomSuffix()}`, description, isPublic]
  );
}

export function update(id, userId, { title, description, isPublic }) {
  return one(
    `UPDATE routines SET title = COALESCE($3, title), description = COALESCE($4, description),
       is_public = COALESCE($5, is_public), updated_at = now()
     WHERE id = $1 AND user_id = $2 RETURNING *`,
    [id, userId, title ?? null, description ?? null, isPublic ?? null]
  );
}

export const remove = (id, userId) => query('DELETE FROM routines WHERE id = $1 AND user_id = $2 RETURNING id', [id, userId]);
export const touch = (id) => query('UPDATE routines SET updated_at = now() WHERE id = $1', [id]);

export function addItem(routineId, d) {
  return one(
    `INSERT INTO routine_exercises (routine_id, exercise_id, position, target_sets, reps_min, reps_max, rest_seconds, notes)
     VALUES ($1, $2, (SELECT COALESCE(MAX(position), -1) + 1 FROM routine_exercises WHERE routine_id = $1), $3, $4, $5, $6, $7)
     RETURNING id`,
    [routineId, d.exerciseId, d.targetSets ?? 3, d.repsMin ?? 8, d.repsMax ?? 12, d.restSeconds ?? 90, d.notes ?? '']
  );
}

/** Routine item plus the owner of its routine (for authorization). */
export const findItem = (id) =>
  one('SELECT re.*, r.user_id FROM routine_exercises re JOIN routines r ON r.id = re.routine_id WHERE re.id = $1', [id]);

export function updateItem(id, d) {
  return one(
    `UPDATE routine_exercises SET target_sets = COALESCE($2, target_sets), reps_min = COALESCE($3, reps_min),
       reps_max = COALESCE($4, reps_max), rest_seconds = COALESCE($5, rest_seconds), notes = COALESCE($6, notes)
     WHERE id = $1 RETURNING *`,
    [id, d.targetSets ?? null, d.repsMin ?? null, d.repsMax ?? null, d.restSeconds ?? null, d.notes ?? null]
  );
}

export const removeItem = (id) => query('DELETE FROM routine_exercises WHERE id = $1', [id]);

export async function reorder(routineId, ids) {
  return transaction(async (tx) => {
    const current = (await tx.query('SELECT id FROM routine_exercises WHERE routine_id = $1', [routineId])).map((r) => r.id);
    if (current.length !== ids.length || !current.every((id) => ids.includes(id))) return false;
    for (const [i, id] of ids.entries()) await tx.query('UPDATE routine_exercises SET position = $1 WHERE id = $2', [i, id]);
    return true;
  });
}

export async function duplicate(id, userId) {
  return transaction(async (tx) => {
    const src = await tx.one('SELECT * FROM routines WHERE id = $1 AND user_id = $2', [id, userId]);
    if (!src) return null;
    const title = `${src.title} (copy)`.slice(0, 80);
    const copy = await tx.one(
      'INSERT INTO routines (user_id, title, slug, description, is_public) VALUES ($1, $2, $3, $4, false) RETURNING *',
      [userId, title, `${slugify(title)}-${randomSuffix()}`, src.description]
    );
    await tx.query(
      `INSERT INTO routine_exercises (routine_id, exercise_id, position, target_sets, reps_min, reps_max, rest_seconds, notes)
       SELECT $1, exercise_id, position, target_sets, reps_min, reps_max, rest_seconds, notes FROM routine_exercises WHERE routine_id = $2`,
      [copy.id, src.id]
    );
    return copy;
  });
}

/** Copy a public routine into the current user's account. */
export async function copyPublic(slug, userId) {
  const src = await findPublicBySlug(slug);
  if (!src) return null;
  return transaction(async (tx) => {
    const copy = await tx.one(
      'INSERT INTO routines (user_id, title, slug, description, is_public) VALUES ($1, $2, $3, $4, false) RETURNING *',
      [userId, src.title, `${slugify(src.title)}-${randomSuffix()}`, src.description]
    );
    await tx.query(
      `INSERT INTO routine_exercises (routine_id, exercise_id, position, target_sets, reps_min, reps_max, rest_seconds, notes)
       SELECT $1, re.exercise_id, re.position, re.target_sets, re.reps_min, re.reps_max, re.rest_seconds, re.notes
       FROM routine_exercises re JOIN exercises e ON e.id = re.exercise_id
       WHERE re.routine_id = $2 AND e.source = 'wger'`,
      [copy.id, src.id]
    );
    return copy;
  });
}
