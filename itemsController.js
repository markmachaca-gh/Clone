import { supabase } from '../config/supabase.js';
import { HttpError, asyncHandler, unwrap } from '../middlewares/errorHandler.js';

export const CATEGORY_SLUGS = [
  'limosinas-carruajes',
  'sillas-mobiliario',
  'toldos-estructuras',
  'animacion-eventos',
  'decoracion'
];

export const BLOCKING_STATUSES = ['pendiente', 'confirmada', 'en_curso'];

const ITEM_COLUMNS = 'id, name, category, price, stock, active, description, image_url';

export function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export async function getReservedMap(date, excludeRentalId = null) {
  const rentals = unwrap(
    await supabase
      .from('rentals')
      .select('id')
      .eq('event_date', date)
      .in('status', BLOCKING_STATUSES)
  );
  const rentalIds = rentals.map((r) => r.id).filter((id) => id !== excludeRentalId);
  const reserved = new Map();
  if (!rentalIds.length) return reserved;

  const details = unwrap(
    await supabase
      .from('rental_item_details')
      .select('item_id, quantity')
      .in('rental_id', rentalIds)
  );
  for (const detail of details) {
    reserved.set(detail.item_id, (reserved.get(detail.item_id) || 0) + detail.quantity);
  }
  return reserved;
}

function toItem(row, reservedMap) {
  const stock = Number(row.stock) || 0;
  const available = reservedMap ? Math.max(0, stock - (reservedMap.get(row.id) || 0)) : stock;
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    price: Number(row.price),
    stock,
    available,
    active: Boolean(row.active),
    description: row.description ?? '',
    image_url: row.image_url ?? null
  };
}

function parseId(value) {
  if (typeof value !== 'string' || !/^\d{1,15}$/.test(value)) {
    throw new HttpError(400, 'El identificador del ítem no es válido.');
  }
  return Number(value);
}

function numberFrom(value) {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') return Number(value);
  return Number.NaN;
}

function cleanImageUrl(value, errors) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') {
    errors.push('La dirección de la imagen no es válida.');
    return null;
  }
  const url = value.trim();
  if (!url) return null;
  if (url.length > 300 || /[\u0000-\u0020]/.test(url) || url.startsWith('//')) {
    errors.push('La dirección de la imagen no es válida.');
    return null;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      errors.push('La dirección de la imagen no es válida.');
      return null;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      errors.push('La imagen debe usar una dirección http, https o una ruta del sitio.');
      return null;
    }
  }
  return url;
}

function validateItem(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Envía los datos del ítem en formato JSON.');
  }
  const errors = [];

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (name.length < 2 || name.length > 120) errors.push('El nombre debe tener entre 2 y 120 caracteres.');

  if (!CATEGORY_SLUGS.includes(body.category)) errors.push('Elige una categoría válida.');

  const price = numberFrom(body.price);
  if (!Number.isFinite(price) || price < 0 || price > 1000000) errors.push('El precio debe ser un número entre 0 y 1 000 000.');

  const stock = numberFrom(body.stock);
  if (!Number.isInteger(stock) || stock < 0 || stock > 100000) errors.push('Las unidades deben ser un número entero entre 0 y 100 000.');

  if (body.active !== undefined && typeof body.active !== 'boolean') errors.push('El estado activo debe ser verdadero o falso.');

  const description = body.description === undefined || body.description === null ? '' : body.description;
  if (typeof description !== 'string' || description.trim().length > 1000) errors.push('La descripción no puede superar los 1000 caracteres.');

  const imageUrl = cleanImageUrl(body.image_url, errors);

  if (errors.length) throw new HttpError(400, errors[0], errors);

  return {
    name,
    category: body.category,
    price: Math.round(price * 100) / 100,
    stock,
    active: body.active === undefined ? true : body.active,
    description: description.trim(),
    image_url: imageUrl
  };
}

const NAME_CONFLICT = { '23505': { status: 409, message: 'Ya existe un ítem con ese nombre.' } };

export const listItems = asyncHandler(async (req, res) => {
  const text = (value) => (typeof value === 'string' ? value.trim() : '');
  const category = text(req.query.category);
  const date = text(req.query.date);
  const term = text(req.query.q)
    .slice(0, 80)
    .replace(/[^\p{L}\p{N}\s.'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const includeInactive = Boolean(req.admin) && text(req.query.include_inactive) === 'true';

  if (category && !CATEGORY_SLUGS.includes(category)) throw new HttpError(400, 'La categoría indicada no existe.');
  if (date && !isValidDate(date)) throw new HttpError(400, 'La fecha debe tener el formato AAAA-MM-DD.');

  let query = supabase
    .from('rental_items')
    .select(ITEM_COLUMNS)
    .order('category')
    .order('name')
    .limit(500);
  if (!includeInactive) query = query.eq('active', true);
  if (category) query = query.eq('category', category);
  if (term) query = query.or(`name.ilike.%${term}%,description.ilike.%${term}%`);

  const rows = unwrap(await query);
  const reserved = date ? await getReservedMap(date) : null;
  res.json({ items: rows.map((row) => toItem(row, reserved)) });
});

export const createItem = asyncHandler(async (req, res) => {
  const clean = validateItem(req.body);
  const row = unwrap(
    await supabase.from('rental_items').insert(clean).select(ITEM_COLUMNS).single(),
    NAME_CONFLICT
  );
  res.status(201).json({ item: toItem(row, null) });
});

export const updateItem = asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const clean = validateItem(req.body);
  const row = unwrap(
    await supabase
      .from('rental_items')
      .update({ ...clean, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select(ITEM_COLUMNS)
      .maybeSingle(),
    NAME_CONFLICT
  );
  if (!row) throw new HttpError(404, 'No encontramos el ítem que intentas editar.');
  res.json({ item: toItem(row, null) });
});

export const deleteItem = asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const rows = unwrap(
    await supabase.from('rental_items').delete().eq('id', id).select('id'),
    {
      '23503': {
        status: 409,
        message: 'Este ítem tiene historial de alquileres y no se puede eliminar. Desactívalo para ocultarlo del catálogo.'
      }
    }
  );
  if (!rows.length) throw new HttpError(404, 'No encontramos el ítem que intentas eliminar.');
  res.status(204).end();
});