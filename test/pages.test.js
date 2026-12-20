import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { app, db, registerUser, request, resetDb, teardown } from './support/setup.js';

before(() => resetDb());
after(teardown);

describe('public pages and SEO', () => {
  test('home page has title, description, canonical, Open Graph and JSON-LD', async () => {
    const res = await request(app).get('/');
    assert.equal(res.status, 200);
    assert.match(res.text, /<html lang="en">/);
    assert.match(res.text, /<title>Ironworks – The strength training logbook<\/title>/);
    assert.match(res.text, /<meta name="description" content="[^"]{50,}">/);
    assert.match(res.text, /<link rel="canonical" href="http:\/\/[^"]+\/">/);
    assert.match(res.text, /property="og:image"/);
    assert.match(res.text, /"@type":"WebApplication"/);
    assert.equal((res.text.match(/<h1[ >]/g) || []).length, 1, 'exactly one h1');
    assert.match(res.text, /30<\/strong><span>exercises in the library/, 'counts come from the database');
  });

  test('exercise pages are indexable with their own title; filtered search pages are noindex', async () => {
    const { slug } = await db.one("SELECT slug FROM exercises WHERE name = 'Bench Press'");
    const res = await request(app).get(`/exercises/${slug}`);
    assert.equal(res.status, 200);
    assert.match(res.text, /<title>Bench Press – Chest exercise – Ironworks<\/title>/);
    assert.match(res.text, /"@type":"ExercisePlan"/);
    assert.match(res.text, /Similar exercises/);
    assert.doesNotMatch(res.text, /name="robots"/);
    assert.match((await request(app).get('/exercises?q=press')).text, /<meta name="robots" content="noindex">/);
  });

  test('robots.txt and sitemap.xml', async () => {
    const robots = await request(app).get('/robots.txt');
    assert.match(robots.text, /Disallow: \/app/);
    assert.match(robots.text, /Sitemap: http/);
    const sm = await request(app).get('/sitemap.xml');
    assert.match(sm.headers['content-type'], /xml/);
    assert.equal((sm.text.match(/<loc>[^<]*\/exercises\//g) || []).length, 30);
  });

  test('unknown pages return a styled 404; unknown API routes return JSON', async () => {
    const page = await request(app).get('/does-not-exist');
    assert.equal(page.status, 404);
    assert.match(page.text, /Page not found/);
    const api = await request(app).get('/api/nope');
    assert.equal(api.status, 404);
    assert.equal(api.body.error, 'Endpoint not found.');
  });

  test('static assets: stylesheet, icon sprite, self-hosted font, health check', async () => {
    assert.equal((await request(app).get('/css/app.css')).status, 200);
    const sprite = await request(app).get('/img/icons.svg').buffer(true).parse((res, cb) => { let d = ''; res.on('data', (c) => { d += c; }); res.on('end', () => cb(null, d)); });
    assert.match(sprite.body, /<symbol id="trophy"/);
    const font = await request(app).get('/vendor/fonts/bricolage-grotesque-latin-standard-normal.woff2');
    assert.equal(font.status, 200);
    assert.deepEqual((await request(app).get('/api/health')).body, { status: 'ok' });
  });
});

describe('app pages', () => {
  test('every app page renders for a new user and is marked noindex', async () => {
    const u = await registerUser();
    for (const path of ['/app', '/app/workout', '/app/routines', '/app/history', '/app/progress', '/app/goals', '/app/notifications', '/app/settings']) {
      const res = await u.agent.get(path);
      assert.equal(res.status, 200, path);
      assert.match(res.text, /<meta name="robots" content="noindex">/, path);
    }
  });
  test('the workout page shows the logger once a workout is running', async () => {
    const u = await registerUser();
    const w = (await u.post('/workouts', {})).body.workout;
    const res = await u.agent.get('/app/workout');
    assert.match(res.text, new RegExp(`data-workout-id="${w.id}"`));
    assert.match((await u.agent.get('/app')).text, /in progress/);
  });
});
