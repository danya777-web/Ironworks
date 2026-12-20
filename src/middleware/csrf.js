// CSRF protection using the "synchronizer token" pattern.
// A random secret token is stored in the user's server-side session. Every
// state-changing request (POST/PUT/PATCH/DELETE) must send the same token,
// either as a hidden form field (_csrf) or an X-CSRF-Token header (fetch calls).
// A malicious site can make the browser send our cookie, but it cannot read the
// token, so its forged request is rejected. SameSite=Lax cookies add a second layer.
import crypto from 'node:crypto';
import HttpError from '../utils/http-error.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function ensureToken(req) {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  return req.session.csrfToken;
}

function tokensMatch(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

export function csrfProtection(req, res, next) {
  // Make the token available to every template as `csrfToken`.
  res.locals.csrfToken = ensureToken(req);
  if (SAFE_METHODS.has(req.method)) return next();
  const sent = req.get('x-csrf-token') || req.body?._csrf;
  if (!tokensMatch(sent, req.session.csrfToken)) {
    return next(new HttpError(403, 'Your session has expired or the form is invalid. Please reload the page and try again.'));
  }
  next();
}
