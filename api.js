import { getAccessToken } from './auth.js';

export const API_BASE = '/api';
export const REQUEST_TIMEOUT_MS = 15000;

export const CATEGORIES = [
  { slug: 'limosinas-carruajes', name: 'Limosinas y carruajes' },
  { slug: 'sillas-mobiliario', name: 'Sillas y mobiliario' },
  { slug: 'toldos-estructuras', name: 'Toldos, pérgolas y estructuras' },
  { slug: 'animacion-eventos', name: 'Animación y desarrollo de eventos' },
  { slug: 'decoracion', name: 'Decoración de fiestas y temporada' }
];

export const RENTAL_STATUSES = [
  { value: 'pendiente', label: 'Pendiente' },
  { value: 'confirmada', label: 'Confirmada' },
  { value: 'en_curso', label: 'En curso' },
  { value: 'completada', label: 'Completada' },
  { value: 'cancelada', label: 'Cancelada' }
];

export const categoryName = (slug) => CATEGORIES.find((c) => c.slug === slug)?.name ?? 'Otros servicios';
export const statusLabel = (value) => RENTAL_STATUSES.find((s) => s.value === value)?.label ?? 'Sin estado';
export const isKnownStatus = (value) => RENTAL_STATUSES.some((s) => s.value === value);

export const store = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      return;
    }
  }
};

export function safeUrl(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  if (!v || /[\u0000-\u0020]/.test(v) || v.startsWith('//')) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) return v;
  try {
    const url = new URL(v);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key.startsWith('on')) {
      if (typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'href' || key === 'src') {
      const safe = safeUrl(value);
      if (safe) node.setAttribute(key, safe);
    } else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function clear(node) {
  node.replaceChildren();
  return node;
}

const moneyFormat = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' });
export const formatMoney = (value) => moneyFormat.format(Number(value) || 0);

export function parseLocalDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

export function formatDate(iso) {
  const d = parseLocalDate(iso);
  if (!d) return 'Fecha por confirmar';
  return new Intl.DateTimeFormat('es-PE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}

export const formatTime = (t) => (/^\d{2}:\d{2}/.test(t || '') ? t.slice(0, 5) : '');

export function formatDateTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d);
}

export function todayISO() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function toCount(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : null;
}

export function debounce(fn, ms = 300) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

export function toast(message, type = 'info') {
  const kind = ['info', 'success', 'error'].includes(type) ? type : 'info';
  let stack = document.getElementById('toasts');
  if (!stack) {
    stack = el('div', { id: 'toasts', class: 'toast-stack' });
    document.body.append(stack);
  }
  const node = el('div', { class: `keke-toast keke-toast-${kind}`, role: kind === 'error' ? 'alert' : 'status', text: message });
  stack.append(node);
  setTimeout(() => node.remove(), 4500);
}

export function emptyState(title, text, action) {
  return el('div', { class: 'empty-state' }, el('h3', { text: title }), text ? el('p', { text }) : null, action || null);
}

const ICONS = {
  'limosinas-carruajes': '<path d="M4 38h56v-6l-9-3-5-9H20l-7 9-9 3z"/><circle cx="18" cy="42" r="5"/><circle cx="46" cy="42" r="5"/>',
  'sillas-mobiliario': '<path d="M20 8h24v22H20z"/><path d="M16 30h32v8H16z"/><path d="M20 38v18M44 38v18"/>',
  'toldos-estructuras': '<path d="M6 28 32 8l26 20z"/><path d="M6 28q6.5 8 13 0q6.5 8 13 0q6.5 8 13 0q6.5 8 13 0"/><path d="M10 36v20M54 36v20"/>',
  'animacion-eventos': '<polygon points="32,6 39,24 58,25 43,37 48,56 32,45 16,56 21,37 6,25 25,24"/>',
  decoracion: '<ellipse cx="24" cy="24" rx="12" ry="15"/><ellipse cx="42" cy="30" rx="11" ry="14"/><path d="M24 39q-3 10 4 20M42 44q3 8-3 15"/>'
};

const THEMES = {
  'limosinas-carruajes': ['#103F79', '#FAE0A9'],
  'sillas-mobiliario': ['#F3B229', '#1E1E24'],
  'toldos-estructuras': ['#E2E8EF', '#103F79'],
  'animacion-eventos': ['#1E1E24', '#F3B229'],
  decoracion: ['#FAE0A9', '#103F79']
};

export function placeholderImage(slug) {
  const [bg, fg] = THEMES[slug] || ['#E2E8EF', '#1E1E24'];
  const icon = ICONS[slug] || ICONS.decoracion;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="${bg}"/><g transform="translate(136 86) scale(2)" fill="none" stroke="${fg}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${icon}</g></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function safeImage(url, slug) {
  const safe = safeUrl(url);
  return safe || placeholderImage(slug);
}

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const DEFAULT_MESSAGES = {
  400: 'Revisa los datos enviados e inténtalo de nuevo.',
  401: 'Tu sesión no es válida. Inicia sesión de nuevo.',
  403: 'No tienes permisos para realizar esta acción.',
  404: 'No encontramos lo que buscabas.',
  409: 'La información entra en conflicto con otra existente, por ejemplo por falta de unidades disponibles.',
  422: 'Algunos datos no son válidos. Revísalos e inténtalo de nuevo.',
  429: 'Enviaste muchas solicitudes seguidas. Espera un momento e inténtalo otra vez.'
};

function messageFor(status, data) {
  if (Array.isArray(data?.errors) && data.errors.length) {
    const list = data.errors.map((e) => (typeof e === 'string' ? e : e?.message || e?.msg || '')).filter(Boolean);
    if (list.length) return list.slice(0, 3).join(' ').slice(0, 300);
  }
  const fromServer = typeof data?.message === 'string' ? data.message : typeof data?.error === 'string' ? data.error : '';
  if (fromServer) return fromServer.slice(0, 300);
  if (DEFAULT_MESSAGES[status]) return DEFAULT_MESSAGES[status];
  if (status >= 500) return 'El servidor tuvo un problema. Inténtalo de nuevo en unos minutos.';
  return `No se pudo completar la solicitud (código ${status}).`;
}

export async function request(path, { method = 'GET', params, body, auth = false } = {}) {
  const url = new URL(`${API_BASE}${path}`, window.location.origin);
  for (const [key, value] of Object.entries(params || {})) {
    if (value !== undefined && value !== null && String(value).trim() !== '') url.searchParams.set(key, String(value).trim());
  }
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth) {
    const token = await getAccessToken().catch((err) => { throw new ApiError(err.message, 0); });
    if (!token) throw new ApiError('Inicia sesión para continuar.', 401);
    headers.Authorization = `Bearer ${token}`;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response;
  try {
    response = await fetch(url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: controller.signal });
  } catch (err) {
    if (err?.name === 'AbortError') throw new ApiError('El servidor tardó demasiado en responder. Inténtalo de nuevo.', 0);
    throw new ApiError('No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.', 0);
  } finally {
    clearTimeout(timer);
  }
  const type = response.headers.get('content-type') || '';
  let data = null;
  if (response.status !== 204 && type.includes('application/json')) data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(messageFor(response.status, data), response.status);
  }
  return data;
}

const unwrap = (data, key) => {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.[key])) return data[key];
  if (Array.isArray(data?.data)) return data.data;
  return [];
};

const seg = (value) => encodeURIComponent(String(value));

export const api = {
  listItems: (params) => request('/items', { params }).then((d) => unwrap(d, 'items')),
  listAllItems: () => request('/items', { params: { include_inactive: 'true' }, auth: true }).then((d) => unwrap(d, 'items')),
  createItem: (body) => request('/items', { method: 'POST', body, auth: true }),
  updateItem: (id, body) => request(`/items/${seg(id)}`, { method: 'PUT', body, auth: true }),
  deleteItem: (id) => request(`/items/${seg(id)}`, { method: 'DELETE', auth: true }),

  createRental: (body) => request('/rentals', { method: 'POST', body, auth: true }),
  myRentals: () => request('/rentals', { params: { mine: 'true' }, auth: true }).then((d) => unwrap(d, 'rentals')),
  listRentals: (params) => request('/rentals', { params, auth: true }).then((d) => unwrap(d, 'rentals')),
  updateRentalStatus: (id, status) => request(`/rentals/${seg(id)}`, { method: 'PATCH', body: { status }, auth: true }),

  me: () => request('/auth/me', { auth: true }),

  searchImage: (params) => request('/images/search', { params }).then((d) => d?.image ?? null),

  getChat: (clientId) => request('/chat', { params: { client_id: clientId } }).then((d) => unwrap(d, 'messages')),
  sendChat: (body) => request('/chat', { method: 'POST', body }),
  adminConversations: () => request('/chat/conversations', { auth: true }).then((d) => unwrap(d, 'conversations')),
  adminGetChat: (clientId) => request('/chat', { params: { client_id: clientId }, auth: true }).then((d) => unwrap(d, 'messages')),
  adminSendChat: (clientId, body) => request('/chat', { method: 'POST', body: { client_id: clientId, body }, auth: true })
};

const IMAGE_CACHE_PREFIX = 'keke.img:';
const IMAGE_CONCURRENCY = 4;
const imageInflight = new Map();
const imageQueue = [];
let imageActive = 0;

function acquireImageSlot() {
  return new Promise((resolve) => {
    const start = () => { imageActive += 1; resolve(); };
    if (imageActive < IMAGE_CONCURRENCY) start();
    else imageQueue.push(start);
  });
}

function releaseImageSlot() {
  imageActive -= 1;
  imageQueue.shift()?.();
}

/**
 * Pide una imagen a la API (/api/images/search). Devuelve { url, wide, alt, credit, credit_url } o null.
 * Guarda el resultado en sessionStorage y limita las peticiones en paralelo.
 * Nunca lanza: si falla, devuelve null y la página usa la imagen de reemplazo.
 */
export function fetchImage({ q = '', category = '' } = {}) {
  const key = `${category}|${q}`.toLowerCase();
  try {
    const saved = sessionStorage.getItem(IMAGE_CACHE_PREFIX + key);
    if (saved !== null) return Promise.resolve(JSON.parse(saved));
  } catch {
    /* sin caché: se pide de nuevo */
  }
  if (imageInflight.has(key)) return imageInflight.get(key);

  const job = (async () => {
    await acquireImageSlot();
    try {
      const image = await api.searchImage({ q, category });
      if (image && !safeUrl(image.url)) return null;
      try {
        sessionStorage.setItem(IMAGE_CACHE_PREFIX + key, JSON.stringify(image));
      } catch {
        /* sin caché */
      }
      return image;
    } catch {
      return null;
    } finally {
      releaseImageSlot();
      imageInflight.delete(key);
    }
  })();
  imageInflight.set(key, job);
  return job;
}
