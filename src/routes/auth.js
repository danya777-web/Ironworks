// Registration, login and logout (server-rendered forms).
import { Router } from 'express';
import config from '../config.js';
import * as auth from '../services/auth.js';
import * as users from '../models/users.js';
import * as goals from '../models/goals.js';
import { guestOnly, safeNext } from '../middleware/auth.js';
import { authLimiter } from '../middleware/security.js';
import { fieldErrors, loginSchema, registerSchema } from '../middleware/validate.js';

const router = Router();
const seo = (title) => ({ seo: { title: `${title} – Ironworks`, description: `${title} to Ironworks, the strength training logbook.`, noindex: true } });

/** regenerate() gives a NEW session id after login (prevents session fixation). */
function startSession(req, userId, remember) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.userId = userId;
      if (remember) req.session.cookie.maxAge = config.sessionMaxAgeMs;
      else req.session.cookie.expires = false;
      req.session.save((e) => (e ? reject(e) : resolve()));
    });
  });
}

router.get('/register', guestOnly, (req, res) => {
  res.render('auth/register', { ...seo('Create your account'), values: {}, errors: {}, next: safeNext(req.query.next) });
});

router.post('/register', guestOnly, authLimiter, async (req, res) => {
  const next = safeNext(req.body.next);
  const values = { displayName: req.body.displayName, email: req.body.email };
  const r = registerSchema.safeParse(req.body);
  if (!r.success) return res.status(400).render('auth/register', { ...seo('Create your account'), values, errors: fieldErrors(r.error), next });
  try {
    const user = await auth.register(r.data);
    await goals.notify(user.id, { kind: 'welcome', title: 'Welcome to Ironworks', body: 'Start your first workout, or build a routine you can repeat every week.', link: '/app/routines' });
    await startSession(req, user.id, true);
    await users.touchLogin(user.id);
    res.redirect(next === '/app' ? '/app?welcome=1' : next);
  } catch (err) {
    if (err.status === 409) return res.status(409).render('auth/register', { ...seo('Create your account'), values, errors: { email: err.message }, next });
    throw err;
  }
});

router.get('/login', guestOnly, (req, res) => {
  res.render('auth/login', { ...seo('Log in'), values: {}, errors: {}, next: safeNext(req.query.next) });
});

router.post('/login', guestOnly, authLimiter, async (req, res) => {
  const next = safeNext(req.body.next);
  const values = { email: req.body.email };
  const r = loginSchema.safeParse(req.body);
  if (!r.success) return res.status(400).render('auth/login', { ...seo('Log in'), values, errors: fieldErrors(r.error), next });
  const result = await auth.verifyCredentials(r.data.email, r.data.password);
  if (!result) return res.status(401).render('auth/login', { ...seo('Log in'), values, errors: { _form: 'Incorrect email or password.' }, next });
  if (result.blocked) return res.status(403).render('auth/login', { ...seo('Log in'), values, errors: { _form: 'This account has been blocked. Contact the administrator.' }, next });
  await startSession(req, result.user.id, !!r.data.remember);
  await users.touchLogin(result.user.id);
  res.redirect(next);
});

router.post('/logout', (req, res, nextFn) => {
  req.session.destroy((err) => {
    if (err) return nextFn(err);
    res.clearCookie('iw.sid');
    res.redirect('/?loggedOut=1');
  });
});

export default router;
