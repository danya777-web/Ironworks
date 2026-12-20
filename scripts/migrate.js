// npm run db:migrate
import { runMigrations } from '../src/db/migrate.js';
import { closePool } from '../src/db/index.js';

try {
  await runMigrations();
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await closePool();
}
