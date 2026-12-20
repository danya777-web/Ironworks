// express-session store backed by the PostgreSQL "sessions" table.
// Only a random signed session id lives in the browser cookie; the session data
// stays on the server, so sessions survive restarts and redeploys.
import session from 'express-session';
import { query } from './index.js';

const DAY = 24 * 60 * 60 * 1000;

export default class PgSessionStore extends session.Store {
  constructor({ cleanupIntervalMs = 15 * 60 * 1000 } = {}) {
    super();
    if (cleanupIntervalMs) {
      this.timer = setInterval(() => query('DELETE FROM sessions WHERE expire < now()').catch(() => {}), cleanupIntervalMs);
      this.timer.unref();
    }
  }

  static expiryOf(sess) {
    const ms = sess?.cookie?.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + DAY;
    return new Date(ms); // browser-session cookies still expire on the server after one day
  }

  get(sid, cb) {
    query('SELECT sess FROM sessions WHERE sid = $1 AND expire > now()', [sid])
      .then((rows) => cb(null, rows[0]?.sess ?? null))
      .catch(cb);
  }

  set(sid, sess, cb = () => {}) {
    query(
      `INSERT INTO sessions (sid, sess, expire) VALUES ($1, $2, $3)
       ON CONFLICT (sid) DO UPDATE SET sess = EXCLUDED.sess, expire = EXCLUDED.expire`,
      [sid, sess, PgSessionStore.expiryOf(sess)]
    ).then(() => cb(null), cb);
  }

  touch(sid, sess, cb = () => {}) {
    query('UPDATE sessions SET expire = $2 WHERE sid = $1', [sid, PgSessionStore.expiryOf(sess)]).then(() => cb(null), cb);
  }

  destroy(sid, cb = () => {}) {
    query('DELETE FROM sessions WHERE sid = $1', [sid]).then(() => cb(null), cb);
  }
}

/** End every session of a user, optionally keeping one (e.g. after a password change). */
export function destroySessionsOf(userId, exceptSid = null) {
  return query(`DELETE FROM sessions WHERE (sess->>'userId')::int = $1 AND sid IS DISTINCT FROM $2`, [userId, exceptSid]);
}
