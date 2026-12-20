// Administration API (role "admin" only).
import { Router } from 'express';
import * as users from '../../models/users.js';
import * as stats from '../../models/stats.js';
import { query } from '../../db/index.js';
import { destroySessionsOf } from '../../db/session-store.js';
import { requireAdmin } from '../../middleware/auth.js';
import { heavyLimiter } from '../../middleware/security.js';
import { adminUserUpdate, parse, parseId } from '../../middleware/validate.js';
import { syncExercises } from '../../services/exercise-sync.js';
import HttpError from '../../utils/http-error.js';

const router = Router();
router.use(requireAdmin);

router.get('/stats', async (_req, res) => res.json(await stats.adminStats()));

router.get('/users', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 60) : '';
  const page = Math.max(1, Math.min(500, Number.parseInt(req.query.page, 10) || 1));
  const rows = await users.list({ q, limit: 25, offset: (page - 1) * 25 });
  res.json({
    users: rows.map((u) => ({ id: u.id, email: u.email, displayName: u.display_name, role: u.role, isBlocked: u.is_blocked, createdAt: u.created_at, lastLoginAt: u.last_login_at, workouts: u.workouts })),
    total: rows[0]?.total ?? 0, page, pages: Math.max(1, Math.ceil((rows[0]?.total ?? 0) / 25)),
  });
});

router.patch('/users/:id', async (req, res) => {
  const id = parseId(req.params.id, 'User');
  const { isBlocked } = parse(adminUserUpdate, req.body);
  if (id === req.user.id) throw HttpError.badRequest('You cannot block your own account.');
  const target = await users.findById(id);
  if (!target) throw HttpError.notFound('User not found.');
  if (target.role === 'admin') throw HttpError.forbidden('Administrators cannot be blocked here.');
  const u = await users.setBlocked(id, isBlocked);
  if (isBlocked) await destroySessionsOf(id); // log them out everywhere
  res.json({ user: { id: u.id, isBlocked: u.is_blocked } });
});

router.get('/sync-log', async (_req, res) => {
  const rows = await query(
    `SELECT l.id, l.started_at, l.finished_at, l.status, l.exercises, l.message, u.display_name AS triggered_by
     FROM api_sync_log l LEFT JOIN users u ON u.id = l.triggered_by ORDER BY l.started_at DESC LIMIT 10`
  );
  res.json({ log: rows.map((r) => ({ id: r.id, startedAt: r.started_at, finishedAt: r.finished_at, status: r.status, exercises: r.exercises, message: r.message, triggeredBy: r.triggered_by })) });
});

// POST /api/admin/sync – refresh the exercise library from wger now
router.post('/sync', heavyLimiter, async (req, res) => {
  try {
    const r = await syncExercises({ triggeredBy: req.user.id });
    res.json({ ok: true, exercises: r.count });
  } catch (err) {
    if (err.status === 409) throw err;
    throw Object.assign(new Error('wger sync failed'), { status: 502, publicMessage: `The wger API could not be reached (${err.message}). The existing library is unchanged.` });
  }
});

export default router;
