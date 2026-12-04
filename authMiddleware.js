import { supabase } from '../config/supabase.js';
import { HttpError, asyncHandler, unwrap } from './errorHandler.js';

function extractToken(req) {
  const header = req.headers.authorization;
  if (!header) return null;
  const [scheme, token, extra] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token || extra) {
    throw new HttpError(401, 'El encabezado de autorización no es válido.');
  }
  return token;
}

async function loadUser(token) {
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) {
    if (error && !(error.status >= 400 && error.status < 500)) {
      console.error('[supabase auth]', error.message);
      throw new HttpError(503, 'No pudimos verificar tu sesión. Inténtalo de nuevo en unos minutos.');
    }
    throw new HttpError(401, 'Tu sesión expiró o no es válida. Inicia sesión de nuevo.');
  }
  const user = data.user;
  if (!user.email_confirmed_at) {
    throw new HttpError(403, 'Confirma tu correo electrónico para continuar.');
  }
  const profile = unwrap(
    await supabase.from('profiles').select('full_name, role').eq('id', user.id).maybeSingle()
  );
  return {
    id: user.id,
    email: String(user.email || '').toLowerCase(),
    name: profile?.full_name || '',
    role: profile?.role === 'admin' ? 'admin' : 'customer'
  };
}

async function authenticate(req) {
  const token = extractToken(req);
  req.user = token ? await loadUser(token) : null;
  req.admin = req.user?.role === 'admin' ? req.user : null;
}

export const requireAuth = asyncHandler(async (req, res, next) => {
  await authenticate(req);
  if (!req.user) throw new HttpError(401, 'Inicia sesión para continuar.');
  next();
});

export const requireAdmin = asyncHandler(async (req, res, next) => {
  await authenticate(req);
  if (!req.user) throw new HttpError(401, 'Necesitas iniciar sesión como administrador.');
  if (!req.admin) throw new HttpError(403, 'No tienes permisos de administrador para esta acción.');
  next();
});

export const optionalAdmin = asyncHandler(async (req, res, next) => {
  await authenticate(req);
  next();
});

export function rateLimit({ windowMs, max, message, skip }) {
  const hits = new Map();
  const cleaner = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) {
      if (entry.reset <= now) hits.delete(key);
    }
  }, windowMs);
  cleaner.unref();

  return (req, res, next) => {
    if (skip?.(req)) {
      next();
      return;
    }
    const key = req.ip || 'desconocido';
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || entry.reset <= now) {
      entry = { count: 0, reset: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.reset - now) / 1000)));
      next(new HttpError(429, message || 'Enviaste muchas solicitudes seguidas. Espera un momento e inténtalo otra vez.'));
      return;
    }
    next();
  };
}
