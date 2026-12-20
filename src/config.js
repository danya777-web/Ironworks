// Central configuration. Secrets come only from environment variables (.env
// locally, the hosting dashboard in production) – never from source code.
import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env.NODE_ENV || 'development';
const port = Number(process.env.PORT) || 3000;

const config = {
  env,
  isProd: env === 'production',
  isTest: env === 'test',
  root,
  port,
  // RENDER_EXTERNAL_URL is set automatically by Render.
  baseUrl: (process.env.BASE_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${port}`).replace(/\/$/, ''),
  databaseUrl: env === 'test' ? process.env.TEST_DATABASE_URL || process.env.DATABASE_URL : process.env.DATABASE_URL,
  sessionSecret: process.env.SESSION_SECRET || '',
  sessionMaxAgeMs: 1000 * 60 * 60 * 24 * 30, // "remember me": 30 days
  wgerUrl: (process.env.WGER_URL || 'https://wger.de').replace(/\/$/, ''),
  externalTimeoutMs: Number(process.env.EXTERNAL_TIMEOUT_MS) || 10000,
  userAgent: 'Ironworks/1.0 (+https://github.com/danya777-web/ironworks)',
};

if (!config.databaseUrl) {
  throw new Error('DATABASE_URL is not set. Copy .env.example to .env and add your PostgreSQL connection string.');
}
if (!config.sessionSecret) {
  if (config.isProd) throw new Error('SESSION_SECRET must be set in production.');
  config.sessionSecret = 'dev-only-insecure-secret';
  if (!config.isTest) console.warn('[config] SESSION_SECRET not set – using an insecure development secret.');
}

export default config;
