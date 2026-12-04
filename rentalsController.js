import { randomInt } from 'node:crypto';
import { supabase } from '../config/supabase.js';
import { HttpError, asyncHandler, unwrap } from '../middlewares/errorHandler.js';
import { BLOCKING_STATUSES, getReservedMap, isValidDate } from './itemsController.js';

const STATUSES = ['pendiente', 'confirmada', 'en_curso', 'completada', 'cancelada'];
const TIMEZONE = process.env.APP_TIMEZONE || 'America/Lima';
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const EMAIL_REGEX = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_REGEX = /^[0-9+()\s-]{7,20}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

const RENTAL_SELECT = [
  'id', 'code', 'status', 'event_date', 'start_time', 'end_time', 'notes', 'total', 'created_at',
  'customer_name', 'customer_email', 'customer_phone', 'customer_address',
  'rental_item_details(item_id, quantity, unit_price, rental_items(name))'
].join(', ');

function todayInTimezone() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
}

const displayDate = (iso) => iso.split('-').reverse().join('/');
const trimTime = (value) => (typeof value === 'string' ? value.slice(0, 5) : value);
const cleanText = (value) => value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();

function generateCode() {
  let suffix = '';
  for (let i = 0; i < 4; i += 1) suffix += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `KE-${todayInTimezone().slice(0, 4)}-${suffix}`;
}

function formatRental(row) {
  const details = Array.isArray(row.rental_item_details) ? row.rental_item_details : [];
  return {
    id: row.id,
    code: row.code,
    status: row.status,
    event_date: row.event_date,
    start_time: trimTime(row.start_time),
    end_time: trimTime(row.end_time),
    notes: row.notes ?? '',
    total: Number(row.total),
    created_at: row.created_at,
    customer: {
      name: row.customer_name,
      email: row.customer_email,
      phone: row.customer_phone,
      address: row.customer_address
    },
    items: details.map((d) => {
      const ref = Array.isArray(d.rental_items) ? d.rental_items[0] : d.rental_items;
      return {
        item_id: d.item_id,
        name: ref?.name ?? 'Ítem',
        quantity: d.quantity,
        unit_price: Number(d.unit_price)
      };
    })
  };
}

function parseId(value) {
  if (typeof value !== 'string' || !/^\d{1,15}$/.test(value)) {
    throw new HttpError(400, 'El identificador de la solicitud no es válido.');
  }
  return Number(value);
}

function validateRentalPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Envía los datos de la solicitud en formato JSON.');
  }
  const errors = [];
  const rawCustomer = body.customer && typeof body.customer === 'object' && !Array.isArray(body.customer) ? body.customer : {};

  const name = typeof rawCustomer.name === 'string' ? cleanText(rawCustomer.name).replace(/\s+/g, ' ') : '';
  if (name.length < 2 || name.length > 80) errors.push('El nombre debe tener entre 2 y 80 caracteres.');

  const email = typeof rawCustomer.email === 'string' ? rawCustomer.email.trim().toLowerCase() : '';
  if (!EMAIL_REGEX.test(email) || email.length > 120) errors.push('El correo electrónico no es válido.');

  const phone = typeof rawCustomer.phone === 'string' ? rawCustomer.phone.trim() : '';
  if (!PHONE_REGEX.test(phone) || phone.replace(/\D/g, '').length < 7) errors.push('El teléfono no es válido.');

  const address = typeof rawCustomer.address === 'string' ? cleanText(rawCustomer.address) : '';
  if (address.length < 5 || address.length > 160) errors.push('La dirección del evento debe tener entre 5 y 160 caracteres.');

  const eventDate = body.event_date;
  if (!isValidDate(eventDate)) errors.push('La fecha del evento no es válida.');
  else if (eventDate < todayInTimezone()) errors.push('La fecha del evento no puede estar en el pasado.');

  const startTime = body.start_time;
  const endTime = body.end_time;
  if (typeof startTime !== 'string' || !TIME_REGEX.test(startTime)) errors.push('La hora de inicio no es válida.');
  if (typeof endTime !== 'string' || !TIME_REGEX.test(endTime)) errors.push('La hora de fin no es válida.');
  if (TIME_REGEX.test(startTime) && TIME_REGEX.test(endTime) && endTime <= startTime) {
    errors.push('La hora de fin debe ser posterior a la hora de inicio.');
  }

  const notes = body.notes === undefined || body.notes === null ? '' : body.notes;
  if (typeof notes !== 'string' || notes.trim().length > 500) errors.push('Las notas no pueden superar los 500 caracteres.');

  const merged = new Map();
  if (!Array.isArray(body.items) || body.items.length === 0) {
    errors.push('Agrega al menos un ítem a la solicitud.');
  } else if (body.items.length > 30) {
    errors.push('Una solicitud admite hasta 30 ítems distintos.');
  } else {
    for (const entry of body.items) {
      const itemId = Number(entry?.item_id);
      const quantity = Number(entry?.quantity);
      if (!Number.isInteger(itemId) || itemId < 1 || !Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
        errors.push('Cada ítem necesita un identificador válido y una cantidad entera entre 1 y 1000.');
        break;
      }
      merged.set(itemId, (merged.get(itemId) || 0) + quantity);
    }
  }

  if (errors.length) throw new HttpError(400, errors[0], errors);

  return {
    customer: { name, email, phone, address },
    event_date: eventDate,
    start_time: startTime,
    end_time: endTime,
    notes: cleanText(notes),
    items: [...merged].map(([item_id, quantity]) => ({ item_id, quantity }))
  };
}

function shortageMessage(name, free, date) {
  return free <= 0
    ? `No quedan unidades de "${name}" para el ${displayDate(date)}.`
    : `Solo quedan ${free} unidades de "${name}" para el ${displayDate(date)}.`;
}

async function discardRental(id) {
  const result = await supabase.from('rentals').delete().eq('id', id);
  if (result.error) console.error('[supabase] No se pudo descartar la solicitud', id, result.error);
}

export const createRental = asyncHandler(async (req, res) => {
  const data = validateRentalPayload({
    ...req.body,
    customer: { ...req.body?.customer, email: req.user.email }
  });

  const rows = unwrap(
    await supabase
      .from('rental_items')
      .select('id, name, price, stock, active')
      .in('id', data.items.map((i) => i.item_id))
  );
  const byId = new Map(rows.map((row) => [row.id, row]));
  for (const item of data.items) {
    const row = byId.get(item.item_id);
    if (!row || !row.active) {
      throw new HttpError(400, 'Uno o más ítems ya no están disponibles en el catálogo. Actualiza tu lista e inténtalo de nuevo.');
    }
  }

  const reserved = await getReservedMap(data.event_date);
  let totalCents = 0;
  for (const item of data.items) {
    const row = byId.get(item.item_id);
    const free = row.stock - (reserved.get(row.id) || 0);
    if (item.quantity > free) throw new HttpError(409, shortageMessage(row.name, free, data.event_date));
    totalCents += Math.round(Number(row.price) * 100) * item.quantity;
  }

  let rental = null;
  for (let attempt = 0; attempt < 5 && !rental; attempt += 1) {
    const result = await supabase
      .from('rentals')
      .insert({
        code: generateCode(),
        status: 'pendiente',
        event_date: data.event_date,
        start_time: data.start_time,
        end_time: data.end_time,
        notes: data.notes,
        customer_name: data.customer.name,
        customer_email: data.customer.email,
        customer_phone: data.customer.phone,
        customer_address: data.customer.address,
        total: totalCents / 100
      })
      .select('id, code')
      .single();
    if (!result.error) {
      rental = result.data;
    } else if (result.error.code !== '23505') {
      unwrap(result);
    }
  }
  if (!rental) throw new HttpError(500, 'No se pudo generar un código único para la solicitud. Inténtalo de nuevo.');

  const detailResult = await supabase.from('rental_item_details').insert(
    data.items.map((item) => ({
      rental_id: rental.id,
      item_id: item.item_id,
      quantity: item.quantity,
      unit_price: Number(byId.get(item.item_id).price)
    }))
  );
  if (detailResult.error) {
    await discardRental(rental.id);
    unwrap(detailResult);
  }

  const after = await getReservedMap(data.event_date);
  const overbooked = data.items.find((item) => (after.get(item.item_id) || 0) > byId.get(item.item_id).stock);
  if (overbooked) {
    await discardRental(rental.id);
    throw new HttpError(409, `Otra solicitud reservó "${byId.get(overbooked.item_id).name}" al mismo tiempo. Revisa la disponibilidad e inténtalo de nuevo.`);
  }

  const full = unwrap(await supabase.from('rentals').select(RENTAL_SELECT).eq('id', rental.id).maybeSingle());
  res.status(201).json({ rental: formatRental(full) });
});

export const listRentals = asyncHandler(async (req, res) => {
  const text = (value) => (typeof value === 'string' ? value.trim() : '');

  if (req.admin && text(req.query.mine) !== 'true') {
    const status = text(req.query.status);
    if (status && !STATUSES.includes(status)) throw new HttpError(400, 'El estado indicado no es válido.');
    let query = supabase.from('rentals').select(RENTAL_SELECT).order('created_at', { ascending: false }).limit(300);
    if (status) query = query.eq('status', status);
    const rows = unwrap(await query);
    res.json({ rentals: rows.map(formatRental) });
    return;
  }

  const rows = unwrap(
    await supabase
      .from('rentals')
      .select(RENTAL_SELECT)
      .eq('customer_email', req.user.email)
      .order('created_at', { ascending: false })
      .limit(50)
  );
  res.json({ rentals: rows.map(formatRental) });
});

export const updateRentalStatus = asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const status = req.body?.status;
  if (!STATUSES.includes(status)) throw new HttpError(400, 'El estado indicado no es válido.');

  const current = unwrap(
    await supabase
      .from('rentals')
      .select('id, status, event_date, rental_item_details(item_id, quantity, rental_items(name, stock))')
      .eq('id', id)
      .maybeSingle()
  );
  if (!current) throw new HttpError(404, 'No encontramos la solicitud indicada.');

  const reopening = !BLOCKING_STATUSES.includes(current.status) && BLOCKING_STATUSES.includes(status);
  if (reopening) {
    const reserved = await getReservedMap(current.event_date, current.id);
    for (const detail of current.rental_item_details || []) {
      const ref = Array.isArray(detail.rental_items) ? detail.rental_items[0] : detail.rental_items;
      const free = (ref?.stock ?? 0) - (reserved.get(detail.item_id) || 0);
      if (detail.quantity > free) {
        throw new HttpError(409, `No se puede reactivar: ${shortageMessage(ref?.name ?? 'Ítem', free, current.event_date)}`);
      }
    }
  }

  const updated = unwrap(
    await supabase.from('rentals').update({ status }).eq('id', id).select(RENTAL_SELECT).maybeSingle()
  );
  if (!updated) throw new HttpError(404, 'No encontramos la solicitud indicada.');
  res.json({ rental: formatRental(updated) });
});
