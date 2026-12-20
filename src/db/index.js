// PostgreSQL connection pool (node-postgres).
// All queries use parameter placeholders ($1, $2 …): values are sent to the
// server separately from the SQL text, so user input can never change a query
// (protection against SQL injection).
import pg from 'pg';
import config from '../config.js';

// Return NUMERIC columns (weights) as JavaScript numbers instead of strings.
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
// COUNT(*) returns BIGINT – small enough for JS numbers in this app.
pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)));

const needsSsl = /sslmode=require|neon\.tech|\.neon\./.test(config.databaseUrl);

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  max: config.isProd ? 5 : 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 15_000, // Neon may need a moment to wake up from scale-to-zero
  ssl: needsSsl ? { rejectUnauthorized: true } : undefined,
});

pool.on('error', (err) => console.error('[db] idle client error', err.message));

/** Run one query. Returns the result rows. */
export async function query(text, params = []) {
  const res = await pool.query(text, params);
  return res.rows;
}

export async function one(text, params = []) {
  return (await query(text, params))[0] ?? null;
}

/** Run several queries in one transaction: all succeed or none are saved. */
export async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const tx = {
      query: async (t, p = []) => (await client.query(t, p)).rows,
      one: async (t, p = []) => (await client.query(t, p)).rows[0] ?? null,
    };
    const result = await fn(tx);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool() {
  await pool.end();
}
