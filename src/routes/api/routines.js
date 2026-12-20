import { Router } from 'express';
import * as routines from '../../models/routines.js';
import * as exercises from '../../models/exercises.js';
import { requireAuth } from '../../middleware/auth.js';
import { parse, parseId, reorderSchema, routineItemSchema, routineItemUpdateSchema, routineSchema, routineUpdateSchema } from '../../middleware/validate.js';
import HttpError from '../../utils/http-error.js';

const router = Router();
router.use(['/routines', '/routine-items', '/public-routines'], requireAuth);

async function owned(req) {
  const r = await routines.findOwned(parseId(req.params.id, 'Routine'), req.user.id);
  if (!r) throw HttpError.notFound('Routine not found.'); // 404 also for other users' routines
  return r;
}

const itemOut = (i) => ({
  id: i.id, exerciseId: i.exercise_id, position: i.position, targetSets: i.target_sets, repsMin: i.reps_min, repsMax: i.reps_max,
  restSeconds: i.rest_seconds, notes: i.notes, exercise: { name: i.exercise_name, slug: i.exercise_slug, imageUrl: i.image_url, muscles: i.muscles },
});
const routineOut = (r) => ({ id: r.id, title: r.title, slug: r.slug, description: r.description, isPublic: r.is_public, updatedAt: r.updated_at, items: r.items?.map(itemOut) });

router.get('/routines', async (req, res) => {
  const list = await routines.listForUser(req.user.id);
  res.json({ routines: list.map((r) => ({ ...routineOut(r), exerciseCount: r.exercise_count, setCount: r.set_count, exerciseNames: r.exercise_names || [], lastUsed: r.last_used })) });
});

router.post('/routines', async (req, res) => {
  const r = await routines.create(req.user.id, parse(routineSchema, req.body));
  res.status(201).json({ routine: routineOut(r) });
});

router.get('/routines/:id', async (req, res) => res.json({ routine: routineOut(await owned(req)) }));

router.patch('/routines/:id', async (req, res) => {
  const r = await owned(req);
  const updated = await routines.update(r.id, req.user.id, parse(routineUpdateSchema, req.body));
  res.json({ routine: routineOut(updated) });
});

router.delete('/routines/:id', async (req, res) => {
  const r = await owned(req);
  await routines.remove(r.id, req.user.id);
  res.status(204).end();
});

router.post('/routines/:id/duplicate', async (req, res) => {
  const copy = await routines.duplicate(parseId(req.params.id, 'Routine'), req.user.id);
  if (!copy) throw HttpError.notFound('Routine not found.');
  res.status(201).json({ routine: routineOut(copy) });
});

router.post('/routines/:id/items', async (req, res) => {
  const r = await owned(req);
  const data = parse(routineItemSchema, req.body);
  if (!(await exercises.findVisible(data.exerciseId, req.user.id))) throw HttpError.badRequest('Exercise not found.', { exerciseId: 'Choose an exercise from the library.' });
  if (r.items.length >= 30) throw HttpError.badRequest('A routine can have at most 30 exercises.');
  await routines.addItem(r.id, data);
  await routines.touch(r.id);
  res.status(201).json({ items: (await routines.items(r.id)).map(itemOut) });
});

router.put('/routines/:id/order', async (req, res) => {
  const r = await owned(req);
  const { ids } = parse(reorderSchema, req.body);
  if (!(await routines.reorder(r.id, ids))) throw HttpError.badRequest('The list must contain exactly the exercises of this routine.');
  await routines.touch(r.id);
  res.json({ ok: true });
});

async function ownedItem(req) {
  const item = await routines.findItem(parseId(req.params.id, 'Item'));
  if (!item || item.user_id !== req.user.id) throw HttpError.notFound('Item not found.');
  return item;
}

router.patch('/routine-items/:id', async (req, res) => {
  const item = await ownedItem(req);
  const data = parse(routineItemUpdateSchema, req.body);
  const repsMin = data.repsMin ?? item.reps_min;
  const repsMax = data.repsMax ?? item.reps_max;
  if (repsMax < repsMin) throw HttpError.badRequest('Maximum reps must be at least the minimum.', { repsMax: 'Maximum reps must be at least the minimum.' });
  await routines.updateItem(item.id, data);
  await routines.touch(item.routine_id);
  res.json({ ok: true });
});

router.delete('/routine-items/:id', async (req, res) => {
  const item = await ownedItem(req);
  await routines.removeItem(item.id);
  await routines.touch(item.routine_id);
  res.status(204).end();
});

// POST /api/public-routines/:slug/copy – save someone's public routine to my account
router.post('/public-routines/:slug/copy', async (req, res) => {
  const copy = await routines.copyPublic(String(req.params.slug).slice(0, 100), req.user.id);
  if (!copy) throw HttpError.notFound('Routine not found.');
  res.status(201).json({ routine: routineOut(copy) });
});

export default router;
