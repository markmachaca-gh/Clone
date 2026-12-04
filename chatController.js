import { supabase } from '../config/supabase.js';
import { HttpError, asyncHandler, unwrap } from '../middlewares/errorHandler.js';

const CLIENT_ID_REGEX = /^[A-Za-z0-9_-]{16,64}$/;
const MESSAGE_COLUMNS = 'id, client_id, client_name, sender, body, is_read, created_at';
const THREAD_LIMIT = 200;
const CONVERSATION_SCAN_LIMIT = 3000;

function requireClientId(value) {
  if (typeof value !== 'string' || !CLIENT_ID_REGEX.test(value)) {
    throw new HttpError(400, 'El identificador de la conversación no es válido.');
  }
  return value;
}

function cleanBody(value) {
  if (typeof value !== 'string') throw new HttpError(400, 'Escribe un mensaje antes de enviar.');
  const body = value.replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
  if (!body) throw new HttpError(400, 'Escribe un mensaje antes de enviar.');
  if (body.length > 1000) throw new HttpError(400, 'El mensaje no puede superar los 1000 caracteres.');
  return body;
}

function cleanName(value) {
  const name = typeof value === 'string'
    ? value.replace(/[\u0000-\u001F]/g, ' ').replace(/\s+/g, ' ').trim()
    : '';
  if (name.length < 2 || name.length > 60) {
    throw new HttpError(400, 'Escribe tu nombre (entre 2 y 60 caracteres) para que el administrador sepa con quién habla.');
  }
  return name;
}

export const getMessages = asyncHandler(async (req, res) => {
  const clientId = requireClientId(req.query.client_id);

  if (req.admin) {
    unwrap(
      await supabase
        .from('chat_messages')
        .update({ is_read: true })
        .eq('client_id', clientId)
        .eq('sender', 'client')
        .eq('is_read', false)
    );
  }

  const rows = unwrap(
    await supabase
      .from('chat_messages')
      .select(MESSAGE_COLUMNS)
      .eq('client_id', clientId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(THREAD_LIMIT)
  );
  res.json({ messages: rows.reverse() });
});

export const postMessage = asyncHandler(async (req, res) => {
  const payload = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const clientId = requireClientId(payload.client_id);
  const body = cleanBody(payload.body);

  let row;
  if (req.admin) {
    const last = unwrap(
      await supabase
        .from('chat_messages')
        .select('client_name')
        .eq('client_id', clientId)
        .eq('sender', 'client')
        .order('created_at', { ascending: false })
        .limit(1)
    );
    if (!last.length) throw new HttpError(404, 'No existe una conversación con ese cliente.');
    row = { client_id: clientId, client_name: last[0].client_name, sender: 'admin', body, is_read: true };
  } else {
    row = { client_id: clientId, client_name: cleanName(payload.client_name), sender: 'client', body, is_read: false };
  }

  const message = unwrap(await supabase.from('chat_messages').insert(row).select(MESSAGE_COLUMNS).single());
  res.status(201).json({ message });
});

export const listConversations = asyncHandler(async (req, res) => {
  const rows = unwrap(
    await supabase
      .from('chat_messages')
      .select(MESSAGE_COLUMNS)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(CONVERSATION_SCAN_LIMIT)
  );

  const threads = new Map();
  for (const row of rows) {
    let thread = threads.get(row.client_id);
    if (!thread) {
      thread = {
        client_id: row.client_id,
        client_name: row.client_name,
        last_message: row.body,
        last_at: row.created_at,
        unread: 0,
        nameLocked: false
      };
      threads.set(row.client_id, thread);
    }
    if (row.sender === 'client') {
      if (!thread.nameLocked) {
        thread.client_name = row.client_name;
        thread.nameLocked = true;
      }
      if (!row.is_read) thread.unread += 1;
    }
  }

  const conversations = [...threads.values()]
    .map(({ nameLocked, ...thread }) => thread)
    .sort((a, b) => new Date(b.last_at) - new Date(a.last_at));
  res.json({ conversations });
});