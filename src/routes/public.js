// Public, server-rendered pages (indexable by search engines).
import { Router } from 'express';
import config from '../config.js';
import * as exercises from '../models/exercises.js';
import * as routines from '../models/routines.js';
import { one } from '../db/index.js';
import { exerciseQuery } from '../middleware/validate.js';
import HttpError from '../utils/http-error.js';

const router = Router();
const PAGE = 24;

router.get('/', async (req, res) => {
  const [counts, featured, publicRoutines] = await Promise.all([
    one(`SELECT (SELECT COUNT(*) FROM exercises WHERE source = 'wger') AS exercises,
                (SELECT COUNT(*) FROM muscles) AS muscles, (SELECT COUNT(*) FROM equipment) AS equipment`),
    exercises.search({ limit: 6 }),
    routines.listPublic(3),
  ]);
  res.render('home', {
    jsonLd: { '@context': 'https://schema.org', '@type': 'WebApplication', name: 'Ironworks', url: `${config.baseUrl}/`, applicationCategory: 'HealthApplication', operatingSystem: 'Any', offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' } },
    counts,
    featured: featured.rows,
    publicRoutines,
    notice: req.query.loggedOut ? 'You have been logged out.' : req.query.deleted ? 'Your account and all its data have been deleted.' : null,
  });
});

router.get('/exercises', async (req, res) => {
  const r = exerciseQuery.safeParse(req.query);
  const f = r.success ? r.data : { q: '', muscle: '', equipment: '', category: '', page: 1 };
  const [{ rows, total }, filters] = await Promise.all([
    exercises.search({ ...f, userId: req.user?.id ?? null, limit: PAGE, offset: (f.page - 1) * PAGE }),
    exercises.filters(),
  ]);
  const filtered = f.q || f.muscle || f.equipment || f.category;
  const label = f.muscle || f.category || f.equipment;
  const single = [['category', f.category], ['muscle', f.muscle], ['equipment', f.equipment]].filter(([, v]) => v);
  res.render('exercises', {
    canonical: single.length === 1 && !f.q && f.page === 1 ? `${config.baseUrl}/exercises?${single[0][0]}=${encodeURIComponent(single[0][1])}` : `${config.baseUrl}/exercises`,
    seo: {
      ...res.locals.seo,
      title: label ? `${label} exercises – Exercise library – Ironworks` : 'Exercise library – 800+ strength exercises – Ironworks',
      description: 'Browse strength training exercises with the muscles they work, the equipment you need and step-by-step instructions.',
      noindex: !!(f.q || f.page > 1 || [f.muscle, f.equipment, f.category].filter(Boolean).length > 1),
    },
    exercises: rows,
    total,
    filters,
    f,
    filtered,
    pages: Math.max(1, Math.ceil(total / PAGE)),
  });
});

router.get('/exercises/:slug', async (req, res) => {
  const ex = await exercises.findBySlug(req.params.slug, req.user?.id ?? null);
  if (!ex) throw HttpError.notFound('We could not find that exercise.');
  const primary = ex.muscles.filter((m) => m.is_primary).map((m) => m.name);
  const related = ex.category_id ? await exercises.related(ex) : [];
  const desc = (ex.description || '').replace(/\s+/g, ' ').slice(0, 140);
  res.render('exercise', {
    seo: {
      ...res.locals.seo,
      title: `${ex.name}${primary.length ? ` – ${primary.slice(0, 2).join(' & ')} exercise` : ''} – Ironworks`,
      description: desc || `How to do ${ex.name}: muscles worked, equipment and how to track your progress.`,
      image: ex.image_url || res.locals.seo.image,
      type: 'article',
      noindex: ex.source === 'custom',
    },
    ex,
    primary,
    related,
    jsonLd: ex.source === 'wger' ? { '@context': 'https://schema.org', '@type': 'ExercisePlan', name: ex.name, exerciseType: ex.category || 'Strength', ...(ex.image_url ? { image: ex.image_url } : {}), description: desc || undefined } : null,
  });
});

router.get('/routines/:slug', async (req, res) => {
  const r = await routines.findPublicBySlug(req.params.slug);
  if (!r) throw HttpError.notFound('This routine does not exist or is no longer shared.');
  res.render('routine-public', {
    seo: { ...res.locals.seo, title: `${r.title} – ${r.items.length}-exercise routine – Ironworks`, description: (r.description || `A ${r.items.length}-exercise strength routine shared on Ironworks.`).slice(0, 160), type: 'article' },
    r,
  });
});

router.get('/about', (_req, res) => res.render('about', { seo: { ...res.locals.seo, title: 'About Ironworks – how it works', description: 'How Ironworks helps you plan routines, log sets and track personal records.' } }));
router.get('/privacy', (_req, res) => res.render('privacy', { seo: { ...res.locals.seo, title: 'Privacy and cookies – Ironworks', description: 'What data Ironworks stores and how to delete it.' } }));

export default router;
