// npm run wger:sync            – import/refresh the exercise library from wger
// node scripts/sync-exercises.js --if-empty   – only when the library is empty (used at deploy)
import { closePool } from '../src/db/index.js';
import { exerciseCount, syncExercises } from '../src/services/exercise-sync.js';

try {
  if (process.argv.includes('--if-empty') && (await exerciseCount()) > 0) {
    console.log('[sync] exercise library already filled – skipping');
  } else {
    const { count, pages } = await syncExercises({ log: console.log });
    console.log(`[sync] done: ${count} exercises from ${pages} pages`);
  }
} catch (err) {
  console.error(`[sync] failed: ${err.message}`);
  // Do not block the deploy: the app works, and an admin can retry the sync later.
} finally {
  await closePool();
}
