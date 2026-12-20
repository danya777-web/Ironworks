// Client for the wger Workout Manager REST API (https://wger.de/api/v2/).
// Public endpoints such as the exercise list need no API key.
// Every response is validated and reduced to the fields Ironworks uses.
import config from '../config.js';
import { ExternalApiError, fetchJson } from './http.js';
import { htmlToText } from '../utils/text.js';

export const ENGLISH = 2; // wger language id for English
const PAGE_SIZE = 100;
const MAX_PAGES = 40;

const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const int = (v) => (Number.isInteger(v) && v > 0 ? v : null);

/** Only accept image links that point to the wger server itself (https). */
function safeImageUrl(url) {
  try {
    const u = new URL(url, config.wgerUrl);
    const allowed = new URL(config.wgerUrl);
    return u.protocol === 'https:' && u.host === allowed.host ? u.href : null;
  } catch {
    return null;
  }
}

function normalizeMuscle(m) {
  const id = int(m?.id);
  const name = str(m?.name_en) || str(m?.name);
  if (!id || !name) return null;
  return { wgerId: id, name, latin: str(m?.name) || null, isFront: m?.is_front !== false };
}

/** Turn one item of /exerciseinfo/ into our shape, or null if it is unusable. */
export function normalizeExercise(item) {
  const wgerId = int(item?.id);
  if (!wgerId) return null;
  // Newer API versions call the language variants "translations", older ones "exercises".
  const variants = Array.isArray(item.translations) ? item.translations : Array.isArray(item.exercises) ? item.exercises : [];
  const en = variants.find((t) => t?.language === ENGLISH && str(t?.name));
  if (!en) return null; // no English name – skip
  const name = str(en.name, 120);
  if (name.length < 2) return null;

  const images = Array.isArray(item.images) ? item.images : [];
  const main = images.find((i) => i?.is_main && safeImageUrl(i.image)) || images.find((i) => safeImageUrl(i?.image));

  const category = int(item.category?.id) && str(item.category?.name) ? { wgerId: item.category.id, name: str(item.category.name, 60) } : null;
  const list = (arr, fn) => (Array.isArray(arr) ? arr.map(fn).filter(Boolean) : []);

  return {
    wgerId,
    name,
    description: htmlToText(en.description),
    category,
    primaryMuscles: list(item.muscles, normalizeMuscle),
    secondaryMuscles: list(item.muscles_secondary, normalizeMuscle),
    equipment: list(item.equipment, (e) => (int(e?.id) && str(e?.name) ? { wgerId: e.id, name: str(e.name, 60) } : null)),
    imageUrl: main ? safeImageUrl(main.image) : null,
    imageAuthor: main ? str(main.license_author, 120) || null : null,
    licenseName: str(item.license?.short_name, 60) || str(en.license_title, 60) || null,
    licenseUrl: str(item.license?.url, 300) || null,
    licenseAuthor: str(item.license_author, 120) || str(en.license_author, 120) || null,
  };
}

/** Download all exercises page by page. Calls onPage(list) for each page. */
export async function fetchAllExercises(onPage) {
  const base = new URL(config.wgerUrl);
  let url = `${config.wgerUrl}/api/v2/exerciseinfo/?format=json&language=${ENGLISH}&limit=${PAGE_SIZE}&offset=0`;
  let pages = 0;
  let total = 0;
  while (url && pages < MAX_PAGES) {
    const data = await fetchJson('wger', url);
    if (!data || !Array.isArray(data.results)) throw new ExternalApiError('wger', 'unexpected response format');
    const list = data.results.map(normalizeExercise).filter(Boolean);
    total += list.length;
    await onPage(list);
    pages++;
    // Follow "next" only if it stays on the same server (never follow a foreign link).
    const next = typeof data.next === 'string' ? new URL(data.next, base) : null;
    url = next && next.host === base.host ? next.href : null;
  }
  return { pages, total };
}
