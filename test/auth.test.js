import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { PASSWORD, app, csrfFor, db, registerUser, request, resetDb, teardown } from './support/setup.js';

before(() => resetDb({ sync: false }));
after(teardown);

describe('registration', () => {
  test('creates an account, logs in and redirects to the dashboard', async () => {
    const agent = request.agent(app);
    const csrf = await csrfFor(agent, '/register');
    const res = await agent.post('/register').type('form').send({ _csrf: csrf, displayName: 'Anna', email: 'Anna@Example.com', password: PASSWORD, confirmPassword: PASSWORD });
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, '/app?welcome=1');
    assert.match(res.headers['set-cookie'].join(';'), /iw\.sid=.*HttpOnly.*SameSite=Lax/i);
    const me = (await agent.get('/api/me')).body.user;
    assert.equal(me.email, 'anna@example.com', 'email is stored in lower case');
    const row = await db.one('SELECT password_hash FROM users WHERE id = $1', [me.id]);
    assert.match(row.password_hash, /^\$2[aby]\$/, 'password is stored as a bcrypt hash');
    assert.ok(!row.password_hash.includes(PASSWORD));
    const n = await db.one("SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = $1 AND kind = 'welcome'", [me.id]);
    assert.equal(n.n, 1, 'a welcome notification is created');
  });

  test('rejects invalid input with field messages and keeps the values', async () => {
    const agent = request.agent(app);
    const csrf = await csrfFor(agent, '/register');
    const res = await agent.post('/register').type('form').send({ _csrf: csrf, displayName: 'A', email: 'not-an-email', password: 'short', confirmPassword: 'other' });
    assert.equal(res.status, 400);
    assert.match(res.text, /Name must be at least 2 characters/);
    assert.match(res.text, /Enter a valid email address/);
    assert.match(res.text, /Password must be at least 8 characters/);
    assert.match(res.text, /value="not-an-email"/);
  });

  test('rejects a password without a number and a duplicate email (case-insensitive)', async () => {
    const agent = request.agent(app);
    let csrf = await csrfFor(agent, '/register');
    let res = await agent.post('/register').type('form').send({ _csrf: csrf, displayName: 'Bob', email: 'bob@example.com', password: 'onlyletters', confirmPassword: 'onlyletters' });
    assert.equal(res.status, 400);
    assert.match(res.text, /at least one letter and one number/);
    csrf = await csrfFor(agent, '/register');
    res = await agent.post('/register').type('form').send({ _csrf: csrf, displayName: 'Anna 2', email: 'ANNA@example.com', password: PASSWORD, confirmPassword: PASSWORD });
    assert.equal(res.status, 409);
    assert.match(res.text, /already/i);
  });
});

describe('login and logout', () => {
  test('wrong password shows a generic error; right password regenerates the session', async () => {
    const agent = request.agent(app);
    let csrf = await csrfFor(agent, '/login');
    let res = await agent.post('/login').type('form').send({ _csrf: csrf, email: 'anna@example.com', password: 'Wrong1234' });
    assert.equal(res.status, 401);
    assert.match(res.text, /Incorrect email or password/);
    res = await agent.post('/login').type('form').send({ _csrf: csrf, email: 'nobody@example.com', password: 'Wrong1234' });
    assert.match(res.text, /Incorrect email or password/, 'same message for unknown emails (no account enumeration)');
    csrf = await csrfFor(agent, '/login');
    res = await agent.post('/login').type('form').send({ _csrf: csrf, email: 'anna@example.com', password: PASSWORD, next: '/app/history' });
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, '/app/history');
    assert.ok(res.headers['set-cookie'], 'a new session cookie is issued after login');
    assert.equal((await agent.get('/app')).status, 200);
    csrf = await csrfFor(agent, '/app');
    res = await agent.post('/logout').type('form').send({ _csrf: csrf });
    assert.equal(res.status, 302);
    assert.equal((await agent.get('/app')).status, 302, 'logged out users are redirected');
  });

  test('ignores external redirect targets (open redirect protection)', async () => {
    const agent = request.agent(app);
    for (const next of ['https://evil.example', '//evil.example', '/\\evil.example']) {
      const csrf = await csrfFor(agent, '/login');
      const res = await agent.post('/login').type('form').send({ _csrf: csrf, email: 'anna@example.com', password: PASSWORD, next });
      assert.equal(res.headers.location, '/app', `next=${next}`);
      const t = await csrfFor(agent, '/app');
      await agent.post('/logout').type('form').send({ _csrf: t });
    }
  });

  test('protected pages redirect guests to login and APIs answer 401', async () => {
    const res = await request(app).get('/app/routines');
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, '/login?next=%2Fapp%2Froutines');
    const api = await request(app).get('/api/routines');
    assert.equal(api.status, 401);
    assert.ok(api.body.error);
  });

  test('a blocked user is logged out immediately and cannot log in', async () => {
    const u = await registerUser();
    await db.query('UPDATE users SET is_blocked = true WHERE id = $1', [u.id]);
    assert.equal((await u.get('/routines')).status, 401, 'existing session stops working');
    const agent = request.agent(app);
    const csrf = await csrfFor(agent, '/login');
    const res = await agent.post('/login').type('form').send({ _csrf: csrf, email: u.email, password: PASSWORD });
    assert.equal(res.status, 403);
    assert.match(res.text, /blocked/);
  });

  test('too many failed logins are rate limited', async () => {
    process.env.RATE_LIMIT_IN_TESTS = '1';
    try {
      const agent = request.agent(app);
      const csrf = await csrfFor(agent, '/login');
      let last;
      for (let i = 0; i < 11; i++) last = await agent.post('/login').type('form').send({ _csrf: csrf, email: 'limit@example.com', password: 'Wrong1234' });
      assert.equal(last.status, 429);
    } finally {
      delete process.env.RATE_LIMIT_IN_TESTS;
    }
  });
});

describe('account settings', () => {
  test('changing the unit converts entered values to kilograms', async () => {
    const u = await registerUser();
    const res = await u.agent.post('/app/settings/profile').type('form').send({ _csrf: u.csrf, displayName: 'Pound Person', unit: 'lb', barWeight: '45', bodyweight: '180' });
    assert.equal(res.status, 302);
    const row = await db.one('SELECT unit, bar_weight_kg, bodyweight_kg FROM users WHERE id = $1', [u.id]);
    assert.equal(row.unit, 'lb');
    assert.equal(row.bar_weight_kg, 20.41);
    assert.equal(row.bodyweight_kg, 81.65);
  });

  test('password change needs the current password and logs out other devices', async () => {
    const u = await registerUser();
    const other = request.agent(app);
    const otherCsrf = await csrfFor(other, '/login');
    await other.post('/login').type('form').send({ _csrf: otherCsrf, email: u.email, password: PASSWORD });
    assert.equal((await other.get('/app')).status, 200);
    let res = await u.agent.post('/app/settings/password').type('form').send({ _csrf: u.csrf, currentPassword: 'Wrong1234', newPassword: 'NewPass123', confirmPassword: 'NewPass123' });
    assert.equal(res.status, 400);
    assert.match(res.text, /current password is incorrect/);
    res = await u.agent.post('/app/settings/password').type('form').send({ _csrf: u.csrf, currentPassword: PASSWORD, newPassword: 'NewPass123', confirmPassword: 'NewPass123' });
    assert.equal(res.status, 302);
    assert.equal((await u.agent.get('/app')).status, 200, 'this device stays logged in');
    assert.equal((await other.get('/app')).status, 302, 'the other device is logged out');
  });

  test('deleting the account removes the user and all their data', async () => {
    const u = await registerUser();
    await u.post('/routines', { title: 'To be deleted' });
    let res = await u.agent.post('/app/settings/delete').type('form').send({ _csrf: u.csrf, password: 'Wrong1234' });
    assert.equal(res.status, 400);
    res = await u.agent.post('/app/settings/delete').type('form').send({ _csrf: u.csrf, password: PASSWORD });
    assert.equal(res.status, 302);
    assert.equal(res.headers.location, '/?deleted=1');
    assert.equal((await db.one('SELECT COUNT(*)::int AS n FROM users WHERE id = $1', [u.id])).n, 0);
    assert.equal((await db.one('SELECT COUNT(*)::int AS n FROM routines WHERE user_id = $1', [u.id])).n, 0);
  });
});
