export class HttpError extends Error {
  constructor(status, message, errors) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.errors = Array.isArray(errors) && errors.length ? errors : undefined;
  }
}

export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

const DB_ERRORS = {
  '23505': { status: 409, message: 'Ya existe un registro con esos datos.' },
  '23503': { status: 409, message: 'La operación entra en conflicto con datos relacionados.' },
  '23514': { status: 400, message: 'Los datos enviados no cumplen las reglas de validación.' },
  '22P02': { status: 400, message: 'Alguno de los valores enviados tiene un formato no válido.' },
  '22007': { status: 400, message: 'Alguna de las fechas u horas enviadas no es válida.' },
  '22008': { status: 400, message: 'Alguna de las fechas u horas enviadas no es válida.' }
};

export function unwrap(result, overrides = {}) {
  if (!result.error) return result.data;
  const code = result.error.code;
  const rule = overrides[code] || DB_ERRORS[code];
  if (rule) throw new HttpError(rule.status, rule.message);
  console.error('[supabase]', result.error);
  throw new HttpError(500, 'No se pudo completar la operación. Inténtalo de nuevo en unos minutos.');
}

export function notFoundHandler(req, res, next) {
  next(new HttpError(404, 'Ruta no encontrada.'));
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ message: 'El cuerpo de la solicitud no es un JSON válido.' });
    return;
  }
  if (err?.type === 'entity.too.large') {
    res.status(413).json({ message: 'La solicitud es demasiado grande.' });
    return;
  }
  if (err instanceof HttpError) {
    const body = { message: err.message };
    if (err.errors) body.errors = err.errors;
    res.status(err.status).json(body);
    return;
  }
  console.error('[error]', err);
  res.status(500).json({ message: 'Error interno del servidor.' });
}