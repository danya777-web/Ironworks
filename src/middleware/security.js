// HTTP security headers (helmet) and rate limiting.
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import config from '../config.js';

// Content-Security-Policy: the browser only runs scripts from our own origin.
// There are no inline scripts in the templates, so even if an attacker managed
// to inject HTML, an injected <script> would not execute (defence against XSS).
export const securityHeaders = helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      'default-src': ["'self'"],
      'script-src': ["'self'"],
      'style-src': ["'self'"],
      'img-src': ["'self'", 'data:', 'https://wger.de'], // exercise images come from wger
      'connect-src': ["'self'"],
      'font-src': ["'self'"],
      'object-src': ["'none'"],
      'frame-ancestors': ["'none'"],
      'form-action': ["'self'"],
      'base-uri': ["'self'"],
      'upgrade-insecure-requests': config.isProd ? [] : null,
    },
  },
  // Exercise images are cross-origin (wger.de); allow them to load.
  crossOriginEmbedderPolicy: false,
  strictTransportSecurity: config.isProd,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
});

const json429 = (message) => (req, res, _next, options) => {
  if (req.path.startsWith('/api') || req.accepts(['html', 'json']) === 'json') {
    return res.status(options.statusCode).json({ error: message });
  }
  res.status(options.statusCode).render('error', { status: 429, title: 'Too many attempts', message });
};

const skip = () => config.isTest && process.env.RATE_LIMIT_IN_TESTS !== '1';

/** Brute-force protection for login and registration. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true, // only failed attempts count
  skip,
  handler: json429('Too many attempts. Please wait 15 minutes and try again.'),
});

/** General API limit per IP. */
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip,
  handler: json429('Too many requests. Please slow down.'),
});

/** Stricter limit for expensive endpoints (search, admin sync). */
export const heavyLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => (req.session?.userId ? `user:${req.session.userId}` : `ip:${req.ip}`),
  validate: { keyGeneratorIpFallback: false },
  skip,
  handler: json429('Too many requests. Please wait a minute.'),
});
