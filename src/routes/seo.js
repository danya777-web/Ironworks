// robots.txt and a dynamic sitemap.xml.
import { Router } from 'express';
import config from '../config.js';
import * as exercises from '../models/exercises.js';
import * as routines from '../models/routines.js';

const router = Router();

router.get('/robots.txt', (_req, res) => {
  res.type('text/plain').send(
    ['User-agent: *', 'Allow: /', 'Disallow: /app', 'Disallow: /admin', 'Disallow: /api/', 'Disallow: /login', 'Disallow: /register', '', `Sitemap: ${config.baseUrl}/sitemap.xml`, ''].join('\n')
  );
});

const esc = (s) => String(s).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]);
const day = (d) => new Date(d).toISOString().slice(0, 10);

router.get('/sitemap.xml', async (_req, res) => {
  const [ex, rt] = await Promise.all([exercises.listForSitemap(), routines.listPublicForSitemap()]);
  const urls = [
    { loc: '/', p: '1.0' },
    { loc: '/exercises', p: '0.9' },
    { loc: '/about', p: '0.5' },
    { loc: '/privacy', p: '0.2' },
    ...ex.map((e) => ({ loc: `/exercises/${e.slug}`, last: day(e.updated_at), p: '0.7' })),
    ...rt.map((r) => ({ loc: `/routines/${r.slug}`, last: day(r.updated_at), p: '0.6' })),
  ];
  const body = urls.map((u) => `  <url><loc>${esc(config.baseUrl + u.loc)}</loc>${u.last ? `<lastmod>${u.last}</lastmod>` : ''}<priority>${u.p}</priority></url>`).join('\n');
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`);
});

export default router;
