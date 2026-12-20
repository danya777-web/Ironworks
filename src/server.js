import config from './config.js';
import { createApp } from './app.js';
import { runMigrations } from './db/migrate.js';
import { pool } from './db/index.js';

// Apply pending migrations on start-up, so a fresh deploy has the right schema.
await runMigrations();

const app = createApp();
const server = app.listen(config.port, () => {
  console.log(`Ironworks running at ${config.isProd ? config.baseUrl : `http://localhost:${config.port}`} (${config.env})`);
});

// Graceful shutdown: finish open requests and close database connections.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close(() => pool.end().finally(() => process.exit(0)));
    setTimeout(() => process.exit(0), 8000).unref();
  });
}
