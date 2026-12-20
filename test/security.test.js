import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { app, db, exerciseId, registerUser, request, resetDb, teardown } from './support/setup.js';

let alice;
let bob;
let admin;
before(async () => {
  await resetDb();
  [alice, bob, admin] = [await registerUser({ name: 'Alice' }), await registerUser({ name: 'Bob' }), await registerUser({ name: 'Admin', role: 'admin' })];
});
after(teardown);

describe('CSRF protection', () => {
  test('state-changing API calls without the token are rejected', async () => {
    const res = await alice.agent.post('/api/routines').send({ title: 'No token' });
    assert.equal(res.status, 403);
    const wrong = await alice.agent.post('/api/routines').set('X-CSRF-Token', 'a'.repeat(64)).send({ title: 'Wrong token' });
    assert.equal(wrong.status, 403);
    assert.equal((await db.one('SELECT COUNT(*)::int AS n FROM routines')).n, 0);
  });
  test('form posts without the token are rejected', async () => {
    const res = await alice.agent.post('/app/settings/profile').type('form').send({ displayName: 'Hacked', unit: 'kg', barWeight: 20 });
    assert.equal(res.status, 403);
  });
});

describe('access control between users (IDOR)', () => {
  test("a user cannot see or change another user's routines, workouts, sets or goals", async () => {
    const bench = await exerciseId('Bench Press');
    const r = (await alice.post('/routines', { title: 'Alice private' })).body.routine;
    const item = (await alice.post(`/routines/${r.id}/items`, { exerciseId: bench })).body.items[0];
    const w = (await alice.post('/workouts', { routineId: r.id })).body.workout;
    const set = (await alice.post(`/workout-exercises/${w.exercises[0].id}/sets`, { weightKg: 50, reps: 5 })).body.set;
    const goal = (await alice.post('/goals', { exerciseId: bench, targetKg: 100 })).body.goal;
    const attempts = [
      bob.get(`/routines/${r.id}`), bob.patch(`/routines/${r.id}`, { title: 'Mine now' }), bob.del(`/routines/${r.id}`),
      bob.patch(`/routine-items/${item.id}`, { targetSets: 9 }), bob.post(`/routines/${r.id}/items`, { exerciseId: bench }),
      bob.get(`/workouts/${w.id}`), bob.post(`/workouts/${w.id}/finish`), bob.del(`/workouts/${w.id}`),
      bob.post(`/workout-exercises/${w.exercises[0].id}/sets`, { weightKg: 1, reps: 1 }),
      bob.patch(`/sets/${set.id}`, { reps: 99 }), bob.del(`/sets/${set.id}`), bob.del(`/goals/${goal.id}`),
      bob.post(`/public-routines/${r.slug}/copy`),
    ];
    for (const res of await Promise.all(attempts)) assert.equal(res.status, 404, `${res.req.method} ${res.req.path}`);
    assert.equal((await bob.agent.get(`/app/routines/${r.id}`)).status, 404);
    assert.equal((await alice.get(`/routines/${r.id}`)).body.routine.title, 'Alice private', 'nothing changed');
    assert.equal((await db.one('SELECT reps FROM workout_sets WHERE id = $1', [set.id])).reps, 5);
  });

  test("custom exercises are only visible to their owner", async () => {
    const ex = (await alice.post('/exercises', { name: 'Alice Secret Press' })).body.exercise;
    assert.equal((await alice.get('/exercises?q=secret')).body.total, 1);
    assert.equal((await bob.get('/exercises?q=secret')).body.total, 0);
    assert.equal((await request(app).get(`/exercises/${ex.slug}`)).status, 404);
    assert.equal((await bob.del(`/exercises/${ex.id}`)).status, 404);
  });
});

describe('admin role', () => {
  test('normal users get 403 on admin pages and APIs', async () => {
    assert.equal((await alice.agent.get('/admin')).status, 403);
    assert.equal((await alice.get('/admin/users')).status, 403);
    assert.equal((await alice.post('/admin/sync')).status, 403);
  });
  test('admins can list and block users, but not themselves', async () => {
    const list = (await admin.get('/admin/users?q=bob')).body;
    assert.equal(list.total, 1);
    assert.equal((await admin.patch(`/admin/users/${bob.id}`, { isBlocked: true })).status, 200);
    assert.equal((await bob.get('/routines')).status, 401, 'blocked user is logged out');
    assert.equal((await admin.patch(`/admin/users/${admin.id}`, { isBlocked: true })).status, 400);
    assert.equal((await admin.patch(`/admin/users/${bob.id}`, { isBlocked: false })).status, 200);
    assert.equal((await admin.get('/admin/stats')).body.users, 3);
  });
});

describe('output escaping and headers', () => {
  test('user text is HTML-escaped on public pages', async () => {
    const r = (await alice.post('/routines', { title: '<script>alert(1)</script>', description: '<img src=x onerror=alert(1)>' })).body.routine;
    await alice.post(`/routines/${r.id}/items`, { exerciseId: await exerciseId('Squats') });
    await alice.patch(`/routines/${r.id}`, { isPublic: true });
    const page = await request(app).get(`/routines/${r.slug}`);
    assert.equal(page.status, 200);
    assert.ok(!page.text.includes('<script>alert(1)</script>'));
    assert.ok(page.text.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(!page.text.includes('<img src=x'));
  });

  test('security headers and a strict content security policy are sent', async () => {
    const res = await request(app).get('/');
    const csp = res.headers['content-security-policy'];
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /script-src 'self'/);
    assert.doesNotMatch(csp, /unsafe-inline/);
    assert.match(csp, /img-src[^;]*https:\/\/wger\.de/);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.ok(res.headers['x-frame-options'] || /frame-ancestors/.test(csp));
    assert.equal(res.headers['x-powered-by'], undefined);
  });

  test('malicious search input is treated as text (parameterised SQL)', async () => {
    const res = await request(app).get('/api/exercises').query({ q: "' OR 1=1; DROP TABLE users; --" });
    assert.equal(res.status, 200);
    assert.equal(res.body.total, 0);
    assert.ok((await db.one('SELECT COUNT(*)::int AS n FROM users')).n >= 3);
  });

  test('invalid ids and malformed JSON give clean 400 errors without internals', async () => {
    const bad = await alice.get('/routines/abc');
    assert.equal(bad.status, 404, 'a non-numeric id simply does not exist');
    assert.equal(bad.body.error, 'Routine not found.');
    const res = await alice.agent.post('/api/routines').set('X-CSRF-Token', alice.csrf).set('Content-Type', 'application/json').send('{"title":');
    assert.equal(res.status, 400);
    assert.doesNotMatch(JSON.stringify(res.body), /stack|SyntaxError|at /);
  });
});
