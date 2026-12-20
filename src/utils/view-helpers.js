// Values and helpers available in every EJS template.
import config from '../config.js';
import { fromKg } from './training.js';

export const SITE = {
  name: 'Ironworks',
  tagline: 'The strength training logbook',
  description: 'Ironworks is a free strength training logbook. Plan routines, log every set at the gym, and see your personal records and progress.',
};

/** Safely embed data as JSON inside <script type="application/json">. */
export function jsonForScript(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

const nf1 = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });

export function viewHelpers(req, res, next) {
  const unit = req.user?.unit || 'kg';
  Object.assign(res.locals, {
    site: SITE,
    baseUrl: config.baseUrl,
    currentPath: req.path,
    canonical: `${config.baseUrl}${req.path === '/' ? '/' : req.path.replace(/\/$/, '')}`,
    seo: { title: `${SITE.name} – ${SITE.tagline}`, description: SITE.description, image: `${config.baseUrl}/img/og.png`, type: 'website', noindex: false },
    csrfToken: req.session?.csrfToken || '',
    flash: req.session?.flash || null,
    unit,
    // Format a kilogram value in the user's unit: weight(102.5) -> "102.5 kg"
    weight: (kg, withUnit = true) => (kg === null || kg === undefined ? '–' : `${(unit === 'kg' ? nf2 : nf1).format(fromKg(Number(kg), unit))}${withUnit ? ` ${unit}` : ''}`),
    number: (n) => nf0.format(Number(n) || 0),
    date: (d, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => (d ? new Date(d).toLocaleDateString('en-GB', { ...opts, timeZone: 'UTC' }) : ''),
    icon: (name, cls = '') => `<svg class="icon ${cls}" aria-hidden="true" focusable="false"><use href="/img/icons.svg#${name}"></use></svg>`,
    initials: (n) => String(n || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase(),
    jsonForScript,
    paragraphs: (t) => String(t || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean),
  });
  if (req.session?.flash) delete req.session.flash;
  next();
}

export function setFlash(req, type, message) {
  req.session.flash = { type, message };
}
