import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { app, db, mockWger, registerUser, request, resetDb, teardown } from './support/setup.js';
// Imported after setup.js so the services read the mock WGER_URL.
const { normalizeExercise } = await import('../src/services/wger.js');
const { syncExercises } = await import('../src/services/exercise-sync.js');

before(() => resetDb({ sync: false }));
after(teardown);

describe('wger data normalisation', () => {
  test('keeps the English translation, converts HTML to text and only allows wger image links', () => {
    const ex = normalizeExercise({
      id: 73, category: { id: 11, name: 'Chest' },
      muscles: [{ id: 4, name: 'Pectoralis major', name_en: 'Chest', is_front: true }], muscles_secondary: [],
      equipment: [{ id: 1, name: 'Barbell' }],
      license: { short_name: 'CC-BY-SA 4', url: 'https://creativecommons.org/licenses/by-sa/4.0/' }, license_author: 'someone',
      images: [{ image: 'https://evil.example/x.png', is_main: true }, { image: 'javascript:alert(1)' }],
      translations: [{ name: 'Bankdrücken', language: 1, description: '' }, { name: 'Bench Press', language: 2, description: '<p>Lie down.</p><script>x()</script><p>Press &amp; hold.</p>' }],
    });
    assert.equal(ex.name, 'Bench Press');
    assert.equal(ex.description, 'Lie down.\n\nPress & hold.');
    assert.equal(ex.imageUrl, null, 'foreign and javascript: image URLs are dropped');
    assert.deepEqual(ex.primaryMuscles, [{ wgerId: 4, name: 'Chest', latin: 'Pectoralis major', isFront: true }]);
    assert.equal(ex.licenseName, 'CC-BY-SA 4');
  });
  test('older responses with "exercises" instead of "translations" still work; unusable items are skipped', () => {
    assert.equal(normalizeExercise({ id: 5, exercises: [{ name: 'Squat', language: 2 }] }).name, 'Squat');
    assert.equal(normalizeExercise({ id: 6, translations: [{ name: 'Nur Deutsch', language: 1 }] }), null);
    assert.equal(normalizeExercise({ translations: [{ name: 'No id', language: 2 }] }), null);
    assert.equal(normalizeExercise(null), null);
  });
});

describe('exercise import', () => {
  test('imports all pages, is idempotent and logs every run', async () => {
    const first = await syncExercises();
    assert.equal(first.count, 30, 'the item without an English name is skipped');
    const second = await syncExercises();
    assert.equal(second.count, 30);
    assert.equal((await db.one("SELECT COUNT(*)::int AS n FROM exercises WHERE source = 'wger'")).n, 30, 'no duplicates');
    const bench = await db.one("SELECT e.*, c.name AS category FROM exercises e JOIN categories c ON c.id = e.category_id WHERE e.name = 'Bench Press'");
    assert.equal(bench.category, 'Chest');
    const muscles = await db.query('SELECT m.name, em.is_primary FROM exercise_muscles em JOIN muscles m ON m.id = em.muscle_id WHERE em.exercise_id = $1 ORDER BY m.name', [bench.id]);
    assert.deepEqual(muscles.map((m) => [m.name, m.is_primary]), [['Chest', true], ['Shoulders', false], ['Triceps', false]]);
    const log = await db.query('SELECT status, exercises FROM api_sync_log ORDER BY id');
    assert.deepEqual(log.map((l) => l.status), ['success', 'success']);
  });

  test('the library page and API are served from the database', async () => {
    const page = await request(app).get('/exercises?category=Legs');
    assert.equal(page.status, 200);
    assert.match(page.text, /Romanian Deadlift/);
    assert.doesNotMatch(page.text, /Bench Press<\/a>/);
    const api = await request(app).get('/api/exercises?q=curl');
    assert.deepEqual(api.body.exercises.map((e) => e.name).sort(), ['Biceps Curls With Barbell', 'Hammer Curls', 'Leg Curl']);
  });

  test('when wger is down the admin sees a clear 502 and the library is unchanged', async () => {
    const admin = await registerUser({ role: 'admin' });
    await new Promise((r) => mockWger.close(r));
    const res = await admin.post('/admin/sync');
    assert.equal(res.status, 502);
    assert.match(res.body.error, /wger API could not be reached/);
    assert.match(res.body.error, /library is unchanged/);
    assert.equal((await db.one("SELECT COUNT(*)::int AS n FROM exercises WHERE source = 'wger'")).n, 30);
    assert.equal((await admin.get('/admin/sync-log')).body.log[0].status, 'failed');
    mockWger.listen(Number(new URL(process.env.WGER_URL).port), '127.0.0.1'); // restart for teardown
  });
});
