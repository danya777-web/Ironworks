// Session-based authentication and role-based authorization.
// The session stores only the user id. On every request the user is loaded from
// the database, so blocked or deleted accounts lose access immediately.
import * as users from '../models/users.js';
import HttpError from '../utils/http-error.js';

export async function loadUser(req, res, next) {
  req.user = null;
  const id = req.session?.userId;
  if (id) {
    const user = await users.findById(id);
    if (user && !user.is_blocked) req.user = user;
    else delete req.session.userId;
  }
  res.locals.currentUser = req.user;
  res.locals.user = req.user;
  next();
}

const wantsJson = (req) => req.originalUrl.startsWith('/api/');

export function requireAuth(req, res, next) {
  if (req.user) return next();
  if (wantsJson(req)) return next(HttpError.unauthorized());
  res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
}

export function requireAdmin(req, res, next) {
  if (!req.user) return requireAuth(req, res, next);
  if (req.user.role !== 'admin') return next(HttpError.forbidden('This area is only for administrators.'));
  next();
}

export function guestOnly(req, res, next) {
  if (req.user) return res.redirect('/app');
  next();
}

/** Only allow redirects to our own paths (prevents open redirects). */
export function safeNext(value, fallback = '/app') {
  return typeof value === 'string' && /^\/(?!\/|\\)/.test(value) ? value : fallback;
}
