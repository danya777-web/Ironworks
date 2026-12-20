import { Router } from 'express';
import * as exercises from '../../models/exercises.js';
import { requireAuth } from '../../middleware/auth.js';
import { heavyLimiter } from '../../middleware/security.js';
import { customExerciseSchema, exerciseQuery, parse, parseId } from '../../middleware/validate.js';
import HttpError from '../../utils/http-error.js';

const router = Router();
const PAGE = 24;

const out = (e) => ({
  id: e.id, slug: e.slug, name: e.name, source: e.source, category: e.category ?? null,
  imageUrl: e.image_url ?? null, muscles: e.muscles ?? [], equipment: e.equipment ?? [], isOwn: e.source === 'custom',
});

// GET /api/exercises?q=&muscle=&equipment=&category=&page= – public
router.get('/exercises', heavyLimiter, async (req, res) => {
  const f = parse(exerciseQuery, req.query);
  const { rows, total } = await exercises.search({ ...f, userId: req.user?.id ?? null, limit: PAGE, offset: (f.page - 1) * PAGE });
  res.json({ exercises: rows.map(out), total, page: f.page, pages: Math.max(1, Math.ceil(total / PAGE)) });
});

router.get('/exercises/filters', async (_req, res) => res.json(await exercises.filters()));

// POST /api/exercises – create a private custom exercise
router.post('/exercises', requireAuth, async (req, res) => {
  const data = parse(customExerciseSchema, req.body);
  res.status(201).json({ exercise: await exercises.createCustom(req.user.id, data) });
});

// DELETE /api/exercises/:id – only own custom exercises that were never logged
router.delete('/exercises/:id', requireAuth, async (req, res) => {
  const result = await exercises.deleteCustom(parseId(req.params.id, 'Exercise'), req.user.id);
  if (result === 'in_use') throw HttpError.conflict('This exercise is used in your workout history, so it cannot be deleted.');
  if (result === 'not_found') throw HttpError.notFound('Exercise not found.');
  res.status(204).end();
});

export default router;
