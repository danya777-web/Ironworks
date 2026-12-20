// Test helpers. Each test file runs in its own process (node --test) against the
// TEST_DATABASE_URL database, which is emptied before the file starts. The wger API
// is replaced by the local mock server (test data).
import { createMockWger } from './mock-wger.js';

process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test-secret';

// Start the mock wger API before the app reads its configuration.
export const mockWger = createMockWger();
await new Promise((resolve) => mockWger.listen(0, '127.0.0.1', resolve));
process.env.WGER_URL = `http://127.0.0.1:${mockWger.address().port}`;

const db = await import('../../src/db/index.js');
const { runMigrations } = await import('../../src/db/migrate.js');
const { createApp } = await import('../../src/app.js');
const { syncExercises } = await import('../../src/services/exercise-sync.js');
const { default: request } = await import('supertest');

export { request, db };
export const app = createApp();

/** Empty every table (keeping the schema) and import the mock exercise library. */
export async function resetDb({ sync = true } = {}) {
  await runMigrations({ log: () => {} });
  const tables = (await db.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations'")).map((t) => `"${t.tablename}"`);
  await db.query(`TRUNCATE ${tables.join(', ')} RESTART IDENTITY CASCADE`);
  if (sync) await syncExercises({ log: () => {} });
}

export async function teardown() {
  await new Promise((r) => mockWger.close(r));
  await db.closePool();
}

/** Read the CSRF token the server puts into every page's <meta> tag. */
export async function csrfFor(agent, path = '/login') {
  const res = await agent.get(path);
  const m = res.text.match(/name="csrf-token" content="([a-f0-9]+)"/);
  if (!m) throw new Error(`No CSRF token on ${path} (status ${res.status})`);
  return m[1];
}

let counter = 0;
export const PASSWORD = 'Passw0rd99';

/** Register a new user and return a logged-in agent with helpers for JSON API calls. */
export async function registerUser({ name = 'Test User', role = 'user' } = {}) {
  const agent = request.agent(app);
  const email = `user${++counter}-${Date.now()}@example.com`;
  let csrf = await csrfFor(agent, '/register');
  const res = await agent.post('/register').type('form').send({ _csrf: csrf, displayName: name, email, password: PASSWORD, confirmPassword: PASSWORD });
  if (res.status !== 302) throw new Error(`register failed: ${res.status} ${res.text.slice(0, 300)}`);
  const me = (await agent.get('/api/me')).body.user;
  if (role === 'admin') await db.query("UPDATE users SET role = 'admin' WHERE id = $1", [me.id]);
  csrf = await csrfFor(agent, '/app'); // the session was regenerated at login – fetch the new token
  const send = (method) => (path, body) => {
    const r = agent[method](`/api${path}`).set('X-CSRF-Token', csrf).set('Accept', 'application/json');
    return body === undefined ? r : r.send(body);
  };
  return { agent, csrf, email, id: me.id, get: (p) => agent.get(`/api${p}`), post: send('post'), patch: send('patch'), put: send('put'), del: send('delete') };
}

/** Find a synced exercise id by its exact name. */
export async function exerciseId(name) {
  return (await db.one('SELECT id FROM exercises WHERE name = $1', [name])).id;
}
