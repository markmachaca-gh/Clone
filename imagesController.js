import { HttpError, asyncHandler } from '../middlewares/errorHandler.js';
import { CATEGORY_SLUGS } from './itemsController.js';

const PEXELS_URL = 'https://api.pexels.com/v1/search';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX = 500;
const UPSTREAM_TIMEOUT_MS = 6000;

const CATEGORY_QUERIES = {
  'limosinas-carruajes': 'white limousine wedding car',
  'sillas-mobiliario': 'event chairs tables banquet',
  'toldos-estructuras': 'event tent marquee party',
  'animacion-eventos': 'kids party entertainer',
  decoracion: 'party balloons decoration'
};

const cache = new Map();

function readCache(key) {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (hit.expires <= Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return hit.image;
}

function writeCache(key, image) {
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(key, { image, expires: Date.now() + CACHE_TTL_MS });
}

function cleanText(value) {
  if (typeof value !== 'string') return '';
  return value
    .slice(0, 80)
    .replace(/[^\p{L}\p{N}\s.'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function searchPexels(apiKey, query, locale) {
  const url = new URL(PEXELS_URL);
  url.search = new URLSearchParams({ query, per_page: '1', orientation: 'landscape', locale }).toString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  let response;
  try {
    response = await fetch(url, { headers: { Authorization: apiKey }, signal: controller.signal });
  } catch (err) {
    console.error('[imágenes]', err?.name === 'AbortError' ? 'tiempo de espera agotado' : err?.message);
    throw new HttpError(503, 'El servicio de imágenes no responde en este momento.');
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) {
    console.error('[imágenes] respuesta', response.status);
    throw new HttpError(503, 'El servicio de imágenes no está disponible en este momento.');
  }
  const data = await response.json().catch(() => null);
  const photo = data?.photos?.[0];
  if (!photo?.src?.large) return null;
  return {
    url: photo.src.large,
    wide: photo.src.large2x || photo.src.large,
    alt: String(photo.alt || '').slice(0, 200),
    credit: String(photo.photographer || '').slice(0, 80),
    credit_url: String(photo.url || '')
  };
}

export const searchImage = asyncHandler(async (req, res) => {
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const term = cleanText(req.query.q);

  if (category && !CATEGORY_SLUGS.includes(category)) throw new HttpError(400, 'La categoría indicada no existe.');
  if (!category && !term) throw new HttpError(400, 'Indica qué imagen buscar.');

  res.set('Cache-Control', 'public, max-age=86400');

  const apiKey = process.env.PEXELS_API_KEY?.trim();
  if (!apiKey) {
    res.json({ image: null });
    return;
  }

  const cacheKey = `${category}|${term}`.toLowerCase();
  const cached = readCache(cacheKey);
  if (cached !== undefined) {
    res.json({ image: cached });
    return;
  }

  let image = null;
  if (term) image = await searchPexels(apiKey, term, 'es-ES');
  if (!image && category) image = await searchPexels(apiKey, CATEGORY_QUERIES[category], 'en-US');

  writeCache(cacheKey, image);
  res.json({ image });
});
