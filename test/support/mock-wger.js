// A small local stand-in for the wger API, used ONLY for offline development and
// automated tests (the development sandbox could not reach wger.de).
// The response shape follows wger's ExerciseInfoSerializer (wger/exercises/api/serializers.py).
// The exercise list below is test data, not a copy of the wger database.
//
//   node test/support/mock-wger.js 4020
//   WGER_URL=http://localhost:4020 npm run wger:sync
import http from 'node:http';

const CATEGORIES = { Arms: 8, Legs: 9, Abs: 10, Chest: 11, Back: 12, Shoulders: 13, Calves: 14 };
const MUSCLES = {
  Biceps: [1, 'Biceps brachii', true], Shoulders: [2, 'Anterior deltoid', true], Chest: [4, 'Pectoralis major', true],
  Triceps: [5, 'Triceps brachii', false], Abs: [6, 'Rectus abdominis', true], Calves: [7, 'Gastrocnemius', false],
  Glutes: [8, 'Gluteus maximus', false], Trapezius: [9, 'Trapezius', false], Quads: [10, 'Quadriceps femoris', true],
  Hamstrings: [11, 'Biceps femoris', false], Lats: [12, 'Latissimus dorsi', false], Obliques: [14, 'Obliquus externus abdominis', true],
};
const EQUIPMENT = { Barbell: 1, 'SZ-Bar': 2, Dumbbell: 3, 'Gym mat': 4, 'Pull-up bar': 6, 'none (bodyweight exercise)': 7, Bench: 8, 'Incline bench': 9, Kettlebell: 10, Cable: 11 };

// [name, category, primary muscles, secondary muscles, equipment]
const LIST = [
  ['Bench Press', 'Chest', ['Chest'], ['Triceps', 'Shoulders'], ['Barbell', 'Bench']],
  ['Incline Dumbbell Press', 'Chest', ['Chest'], ['Shoulders', 'Triceps'], ['Dumbbell', 'Incline bench']],
  ['Dumbbell Flyes', 'Chest', ['Chest'], [], ['Dumbbell', 'Bench']],
  ['Push-Ups', 'Chest', ['Chest'], ['Triceps'], ['none (bodyweight exercise)']],
  ['Dips', 'Arms', ['Triceps'], ['Chest'], ['none (bodyweight exercise)']],
  ['Squats', 'Legs', ['Quads'], ['Glutes', 'Hamstrings'], ['Barbell']],
  ['Front Squats', 'Legs', ['Quads'], ['Glutes'], ['Barbell']],
  ['Leg Press', 'Legs', ['Quads'], ['Glutes'], []],
  ['Romanian Deadlift', 'Legs', ['Hamstrings'], ['Glutes'], ['Barbell']],
  ['Leg Curl', 'Legs', ['Hamstrings'], [], []],
  ['Walking Lunges', 'Legs', ['Quads'], ['Glutes'], ['Dumbbell']],
  ['Standing Calf Raises', 'Calves', ['Calves'], [], ['none (bodyweight exercise)']],
  ['Deadlifts', 'Back', ['Hamstrings', 'Glutes'], ['Lats', 'Trapezius'], ['Barbell']],
  ['Pull-ups', 'Back', ['Lats'], ['Biceps'], ['Pull-up bar']],
  ['Bent Over Barbell Row', 'Back', ['Lats'], ['Biceps', 'Trapezius'], ['Barbell']],
  ['Lat Pull Down', 'Back', ['Lats'], ['Biceps'], ['Cable']],
  ['Seated Cable Rows', 'Back', ['Lats'], ['Biceps'], ['Cable']],
  ['Shrugs', 'Back', ['Trapezius'], [], ['Dumbbell']],
  ['Overhead Press', 'Shoulders', ['Shoulders'], ['Triceps'], ['Barbell']],
  ['Lateral Raises', 'Shoulders', ['Shoulders'], [], ['Dumbbell']],
  ['Face Pull', 'Shoulders', ['Shoulders'], ['Trapezius'], ['Cable']],
  ['Biceps Curls With Barbell', 'Arms', ['Biceps'], [], ['Barbell']],
  ['Hammer Curls', 'Arms', ['Biceps'], [], ['Dumbbell']],
  ['Triceps Pushdown', 'Arms', ['Triceps'], [], ['Cable']],
  ['Skull Crushers', 'Arms', ['Triceps'], [], ['SZ-Bar', 'Bench']],
  ['Crunches', 'Abs', ['Abs'], [], ['Gym mat']],
  ['Plank', 'Abs', ['Abs'], ['Obliques'], ['Gym mat']],
  ['Hanging Leg Raises', 'Abs', ['Abs'], [], ['Pull-up bar']],
  ['Russian Twist', 'Abs', ['Obliques'], ['Abs'], ['Gym mat']],
  ['Kettlebell Swings', 'Legs', ['Glutes', 'Hamstrings'], [], ['Kettlebell']],
];

const muscle = (k) => { const [id, latin, front] = MUSCLES[k]; return { id, name: latin, name_en: k, is_front: front, image_url_main: null, image_url_secondary: null }; };

function item(row, i) {
  const [name, cat, prim, sec, eq] = row;
  const id = 100 + i;
  return {
    id, uuid: `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`, created: '2024-01-01T00:00:00Z', last_update: '2024-01-01T00:00:00Z', last_update_global: '2024-01-01T00:00:00Z',
    category: { id: CATEGORIES[cat], name: cat },
    muscles: prim.map(muscle), muscles_secondary: sec.map(muscle),
    equipment: eq.map((e) => ({ id: EQUIPMENT[e], name: e })),
    license: { id: 2, full_name: 'Creative Commons Attribution Share Alike 4', short_name: 'CC-BY-SA 4', url: 'https://creativecommons.org/licenses/by-sa/4.0/deed.en' },
    license_author: 'test data',
    images: [],
    translations: [
      { id: id * 10, uuid: null, name, exercise: id, description: `<p>Test description for ${name}.</p><p>Keep a neutral spine &amp; control the weight.</p>`, created: '2024-01-01T00:00:00Z', language: 2, aliases: [], notes: [], license: 2, license_author: 'test data' },
      { id: id * 10 + 1, uuid: null, name: `${name} (DE)`, exercise: id, description: '<p>Deutsch</p>', created: '2024-01-01T00:00:00Z', language: 1, aliases: [], notes: [] },
    ],
    variation_group: null, videos: [], author_history: [], total_authors_history: [],
  };
}

// One extra item without an English translation – the importer must skip it.
const ALL = [...LIST.map(item), { id: 999, category: { id: 8, name: 'Arms' }, muscles: [], muscles_secondary: [], equipment: [], images: [], translations: [{ name: 'Nur Deutsch', language: 1, description: '' }] }];

export function createMockWger() {
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/api/v2/exerciseinfo/') { res.writeHead(404).end(); return; }
    const limit = Number(url.searchParams.get('limit')) || 20;
    const offset = Number(url.searchParams.get('offset')) || 0;
    const page = ALL.slice(offset, offset + limit);
    const host = `http://${req.headers.host}`;
    const next = offset + limit < ALL.length ? `${host}/api/v2/exerciseinfo/?format=json&language=2&limit=${limit}&offset=${offset + limit}` : null;
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ count: ALL.length, next, previous: null, results: page }));
  });
}

if (process.argv[1]?.endsWith('mock-wger.js')) {
  const port = Number(process.argv[2]) || 4020;
  createMockWger().listen(port, () => console.log(`Mock wger API (test data) on http://localhost:${port}`));
}
