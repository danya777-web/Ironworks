// Builds the Express application (separate from server.js so tests can use it).
import path from 'node:path';
import express from 'express';
import session from 'express-session';
import compression from 'compression';
import config from './config.js';
import PgSessionStore from './db/session-store.js';
import { loadUser } from './middleware/auth.js';
import { csrfProtection } from './middleware/csrf.js';
import { apiLimiter, securityHeaders } from './middleware/security.js';
import { errorHandler, notFound } from './middleware/errors.js';
import { viewHelpers } from './utils/view-helpers.js';
import seoRoutes from './routes/seo.js';
import authRoutes from './routes/auth.js';
import accountRoutes from './routes/account.js';
import publicRoutes from './routes/public.js';
import appRoutes, { appContext } from './routes/app-pages.js';
import { requireAuth } from './middleware/auth.js';
import apiRoutes from './routes/api/index.js';

export function createApp() {
  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', path.join(config.root, 'views'));
  // Render (and most hosts) put a proxy in front of the app. Trusting it lets
  // Express see the original HTTPS protocol, which Secure cookies need.
  app.set('trust proxy', config.isProd ? 1 : false);
  app.disable('x-powered-by');

  app.use(securityHeaders);
  app.use(compression());
  const longCache = { maxAge: config.isProd ? '7d' : 0 };
  app.use(express.static(path.join(config.root, 'public'), longCache));
  app.use('/vendor/fonts', express.static(path.join(config.root, 'node_modules/@fontsource-variable/bricolage-grotesque/files'), { maxAge: config.isProd ? '365d' : 0, immutable: config.isProd }));

  app.use(
    session({
      name: 'iw.sid',
      secret: config.sessionSecret,
      store: new PgSessionStore({ cleanupIntervalMs: config.isTest ? 0 : undefined }),
      resave: false,
      saveUninitialized: false,
      rolling: true,
      proxy: config.isProd,
      cookie: { httpOnly: true, sameSite: 'lax', secure: config.isProd },
    })
  );
  app.use(loadUser);
  app.use(viewHelpers);
  app.use(express.urlencoded({ extended: false, limit: '20kb' }));
  app.use(express.json({ limit: '50kb' }));

  app.use(seoRoutes);
  app.use('/api', apiLimiter, csrfProtection, apiRoutes);
  app.use(csrfProtection);
  app.use(authRoutes);
  app.use(['/app', '/admin'], requireAuth, appContext);
  app.use(accountRoutes);
  app.use(appRoutes);
  app.use(publicRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
