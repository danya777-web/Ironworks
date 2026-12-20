// Exercise library: wger exercises (shared) and custom exercises (private to their owner).
import { one, query } from '../db/index.js';
import { randomSuffix, slugify } from '../utils/text.js';

const LIST_FIELDS = `e.id, e.slug, e.name, e.source, e.owner_id, e.image_url, c.name AS category,
  COALESCE((SELECT array_agg(m.name ORDER BY m.name) FROM exercise_muscles em JOIN muscles m ON m.id = em.muscle_id
            WHERE em.exercise_id = e.id AND em.is_primary), '{}') AS muscles,
  COALESCE((SELECT array_agg(q.name ORDER BY q.name) FROM exercise_equipment ee JOIN equipment q ON q.id = ee.equipment_id
            WHERE ee.exercise_id = e.id), '{}') AS equipment`;

/** Who may see an exercise: everyone sees wger exercises, owners also see their own. */
const visibleTo = (paramIndex) => `(e.source = 'wger' OR e.owner_id = $${paramIndex})`;

export async function search({ q = '', muscle = '', equipment = '', category = '', userId = null, limit = 24, offset = 0 }) {
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const rows = await query(
    `SELECT ${LIST_FIELDS}, COUNT(*) OVER() AS total
     FROM exercises e LEFT JOIN categories c ON c.id = e.category_id
     WHERE ${visibleTo(1)}
       AND ($2 = '' OR e.name ILIKE $3)
       AND ($4 = '' OR EXISTS (SELECT 1 FROM exercise_muscles em JOIN muscles m ON m.id = em.muscle_id
                               WHERE em.exercise_id = e.id AND lower(m.name) = lower($4)))
       AND ($5 = '' OR EXISTS (SELECT 1 FROM exercise_equipment ee JOIN equipment q ON q.id = ee.equipment_id
                               WHERE ee.exercise_id = e.id AND lower(q.name) = lower($5)))
       AND ($6 = '' OR lower(c.name) = lower($6))
     ORDER BY (e.image_url IS NULL), lower(e.name)
     LIMIT $7 OFFSET $8`,
    [userId, q, like, muscle, equipment, category, limit, offset]
  );
  return { rows, total: rows[0]?.total ?? 0 };
}

export async function findBySlug(slug, userId = null) {
  const ex = await one(
    `SELECT e.*, c.name AS category FROM exercises e LEFT JOIN categories c ON c.id = e.category_id
     WHERE e.slug = $1 AND ${visibleTo(2)}`,
    [slug, userId]
  );
  if (!ex) return null;
  ex.muscles = await query(
    `SELECT m.name, m.latin, em.is_primary FROM exercise_muscles em JOIN muscles m ON m.id = em.muscle_id
     WHERE em.exercise_id = $1 ORDER BY em.is_primary DESC, m.name`,
    [ex.id]
  );
  ex.equipment = (await query(
    `SELECT q.name FROM exercise_equipment ee JOIN equipment q ON q.id = ee.equipment_id WHERE ee.exercise_id = $1 ORDER BY q.name`,
    [ex.id]
  )).map((r) => r.name);
  return ex;
}

export const findVisible = (id, userId) =>
  one(`SELECT e.id, e.name, e.slug, e.source, e.owner_id FROM exercises e WHERE e.id = $1 AND ${visibleTo(2)}`, [id, userId]);

export async function related(exercise, limit = 4) {
  return query(
    `SELECT ${LIST_FIELDS} FROM exercises e LEFT JOIN categories c ON c.id = e.category_id
     WHERE e.source = 'wger' AND e.id <> $1 AND e.category_id = $2
     ORDER BY (e.image_url IS NULL), random() LIMIT $3`,
    [exercise.id, exercise.category_id, limit]
  );
}

export async function filters() {
  const [muscles, equipment, categories] = await Promise.all([
    query('SELECT name FROM muscles ORDER BY name'),
    query('SELECT name FROM equipment ORDER BY name'),
    query('SELECT name FROM categories ORDER BY name'),
  ]);
  return { muscles: muscles.map((r) => r.name), equipment: equipment.map((r) => r.name), categories: categories.map((r) => r.name) };
}

export function createCustom(userId, { name, category, description }) {
  return one(
    `INSERT INTO exercises (source, owner_id, name, slug, category_id, description)
     VALUES ('custom', $1, $2, $3, (SELECT id FROM categories WHERE lower(name) = lower($4)), $5)
     RETURNING id, slug, name, source`,
    [userId, name, `${slugify(name)}-${randomSuffix()}`, category || '', description || '']
  );
}

export async function deleteCustom(id, userId) {
  const used = await one('SELECT 1 FROM workout_exercises WHERE exercise_id = $1 LIMIT 1', [id]);
  if (used) return 'in_use';
  const rows = await query("DELETE FROM exercises WHERE id = $1 AND owner_id = $2 AND source = 'custom' RETURNING id", [id, userId]);
  return rows.length ? 'deleted' : 'not_found';
}

export const listForSitemap = () => query("SELECT slug, updated_at FROM exercises WHERE source = 'wger' ORDER BY id LIMIT 5000");
