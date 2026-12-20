// Goals ("Bench press 100 kg by 1 May") and in-app notifications.
import { one, query } from '../db/index.js';

export function listForUser(userId) {
  return query(
    `SELECT g.id, g.exercise_id, g.target_kg, g.target_date, g.created_at, g.achieved_at,
            e.name AS exercise_name, e.slug AS exercise_slug,
            (SELECT value_kg FROM personal_records pr WHERE pr.user_id = g.user_id AND pr.exercise_id = g.exercise_id AND pr.kind = 'weight') AS best_kg,
            (SELECT value_kg FROM personal_records pr WHERE pr.user_id = g.user_id AND pr.exercise_id = g.exercise_id AND pr.kind = 'e1rm') AS best_e1rm
     FROM goals g JOIN exercises e ON e.id = g.exercise_id
     WHERE g.user_id = $1 ORDER BY g.achieved_at IS NOT NULL, g.target_date NULLS LAST, g.created_at DESC`,
    [userId]
  );
}

export function create(userId, { exerciseId, targetKg, targetDate }) {
  return one('INSERT INTO goals (user_id, exercise_id, target_kg, target_date) VALUES ($1, $2, $3, $4) RETURNING *', [userId, exerciseId, targetKg, targetDate || null]);
}

export const remove = (id, userId) => query('DELETE FROM goals WHERE id = $1 AND user_id = $2 RETURNING id', [id, userId]);

/** Mark goals as achieved when the best lifted weight reaches the target. Returns newly achieved goals. */
export function markAchieved(userId) {
  return query(
    `UPDATE goals g SET achieved_at = now()
     FROM personal_records pr, exercises e
     WHERE g.user_id = $1 AND g.achieved_at IS NULL AND pr.user_id = g.user_id AND pr.exercise_id = g.exercise_id
       AND pr.kind = 'weight' AND pr.value_kg >= g.target_kg AND e.id = g.exercise_id
     RETURNING g.id, g.target_kg, e.name AS exercise_name`,
    [userId]
  );
}

// ---------- Notifications ----------

export function notify(userId, { kind, title, body = '', link = null }) {
  return one('INSERT INTO notifications (user_id, kind, title, body, link) VALUES ($1, $2, $3, $4, $5) RETURNING id', [userId, kind, title, body, link]);
}

export function notifications(userId, limit = 50) {
  return query('SELECT id, kind, title, body, link, read_at, created_at FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2', [userId, limit]);
}

export async function unreadCount(userId) {
  return (await one('SELECT COUNT(*) AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [userId])).n;
}

export const markRead = (id, userId) => query('UPDATE notifications SET read_at = now() WHERE id = $1 AND user_id = $2 AND read_at IS NULL RETURNING id', [id, userId]);
export const markAllRead = (userId) => query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [userId]);
