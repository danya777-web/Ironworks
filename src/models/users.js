// Users. Every query is parameterised ($1, $2 …) – never string-concatenated.
import { one, query } from '../db/index.js';

const PUBLIC = `id, email, display_name, role, is_blocked, unit, bar_weight_kg, bodyweight_kg, created_at, last_login_at`;

export const findById = (id) => one(`SELECT ${PUBLIC} FROM users WHERE id = $1`, [id]);
export const findByEmail = (email) => one(`SELECT ${PUBLIC} FROM users WHERE lower(email) = lower($1)`, [email]);
export const findAuthByEmail = (email) => one(`SELECT ${PUBLIC}, password_hash FROM users WHERE lower(email) = lower($1)`, [email]);
export const findAuthById = (id) => one('SELECT id, password_hash FROM users WHERE id = $1', [id]);

export function create({ email, displayName, passwordHash, role = 'user' }) {
  return one(
    `INSERT INTO users (email, display_name, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING ${PUBLIC}`,
    [email, displayName, passwordHash, role]
  );
}

export function updateProfile(id, { displayName, unit, barWeightKg, bodyweightKg }) {
  return one(
    `UPDATE users SET display_name = $2, unit = $3, bar_weight_kg = $4, bodyweight_kg = $5 WHERE id = $1 RETURNING ${PUBLIC}`,
    [id, displayName, unit, barWeightKg, bodyweightKg]
  );
}

export const updatePassword = (id, hash) => query('UPDATE users SET password_hash = $2 WHERE id = $1', [id, hash]);
export const touchLogin = (id) => query('UPDATE users SET last_login_at = now() WHERE id = $1', [id]);
export const remove = (id) => query('DELETE FROM users WHERE id = $1', [id]);

// ---- Admin ----
export function list({ q = '', limit = 25, offset = 0 }) {
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return query(
    `SELECT u.id, u.email, u.display_name, u.role, u.is_blocked, u.created_at, u.last_login_at,
            (SELECT COUNT(*) FROM workouts w WHERE w.user_id = u.id AND w.finished_at IS NOT NULL) AS workouts,
            COUNT(*) OVER() AS total
     FROM users u
     WHERE $1 = '' OR u.email ILIKE $2 OR u.display_name ILIKE $2
     ORDER BY u.created_at DESC LIMIT $3 OFFSET $4`,
    [q, like, limit, offset]
  );
}

export function setBlocked(id, blocked) {
  return one(`UPDATE users SET is_blocked = $2 WHERE id = $1 RETURNING ${PUBLIC}`, [id, blocked]);
}
