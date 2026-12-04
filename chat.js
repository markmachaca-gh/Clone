import { api, el, clear, store, formatDateTime } from './api.js';

const ID_KEY = 'keke.chatId';
const NAME_KEY = 'keke.chatName';
const POLL_MS = 5000;

function getClientId() {
  const saved = store.get(ID_KEY, '');
  if (typeof saved === 'string' && /^[\w-]{16,64}$/.test(saved)) return saved;
  const id = typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  store.set(ID_KEY, id);
  return id;
}

export function renderMessageList(container, messages, ownSender, emptyText) {
  const nearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 80;
  const firstRender = !container.dataset.ready;
  clear(container);
  if (!messages.length) {
    container.append(el('p', { class: 'chat-empty', text: emptyText }));
    container.dataset.ready = '1';
    return;
  }
  for (const m of messages) {
    if (!m || typeof m !== 'object') continue;
    const sender = m.sender === 'admin' ? 'admin' : 'client';
    const own = sender === ownSender;
    const author = own ? 'Tú' : sender === 'admin' ? 'Administrador' : String(m.client_name || 'Cliente');
    container.append(
      el('div', { class: `chat-msg ${own ? 'chat-msg-own' : 'chat-msg-other'}` },
        el('p', { class: 'chat-author', text: author }),
        el('p', { class: 'chat-text', text: String(m.body ?? '') }),
        el('p', { class: 'chat-time', text: formatDateTime(m.created_at) })
      )
    );
  }
  container.dataset.ready = '1';
  if (nearBottom || firstRender) container.scrollTop = container.scrollHeight;
}

function initChat() {
  const panel = document.getElementById('chatPanel');
  if (!panel) return;

  const log = document.getElementById('chatMessages');
  const form = document.getElementById('chatForm');
  const nameInput = document.getElementById('chatName');
  const textInput = document.getElementById('chatText');
  const sendBtn = document.getElementById('chatSend');
  const errorBox = document.getElementById('chatError');
  let timer = null;
  let lastSignature = '';

  nameInput.value = String(store.get(NAME_KEY, '')).slice(0, 60);

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
  }

  function hideError() {
    errorBox.hidden = true;
    errorBox.textContent = '';
  }

  const signature = (messages) => `${messages.length}:${messages.at(-1)?.id ?? ''}`;

  async function refresh(reportErrors) {
    try {
      const messages = await api.getChat(getClientId());
      const sig = signature(messages);
      if (sig !== lastSignature || !log.dataset.ready) {
        lastSignature = sig;
        renderMessageList(log, messages, 'client', 'Aún no hay mensajes. Cuéntanos qué fecha y qué servicio buscas y te respondemos aquí.');
      }
      hideError();
    } catch (err) {
      if (reportErrors || !log.dataset.ready) showError(err.message);
    }
  }

  panel.addEventListener('shown.bs.offcanvas', () => {
    refresh(true);
    clearInterval(timer);
    timer = setInterval(() => { if (!document.hidden) refresh(false); }, POLL_MS);
    (nameInput.value ? textInput : nameInput).focus();
  });

  panel.addEventListener('hidden.bs.offcanvas', () => {
    clearInterval(timer);
    timer = null;
  });

  textInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      form.requestSubmit();
    }
  });

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const name = nameInput.value.trim();
    const body = textInput.value.trim();
    if (name.length < 2) {
      showError('Escribe tu nombre para que el administrador sepa con quién habla.');
      nameInput.focus();
      return;
    }
    if (!body) {
      showError('Escribe un mensaje antes de enviar.');
      textInput.focus();
      return;
    }
    sendBtn.disabled = true;
    sendBtn.textContent = 'Enviando…';
    try {
      await api.sendChat({ client_id: getClientId(), client_name: name, body });
      store.set(NAME_KEY, name);
      textInput.value = '';
      lastSignature = '';
      await refresh(true);
    } catch (err) {
      showError(err.message);
    } finally {
      sendBtn.disabled = false;
      sendBtn.textContent = 'Enviar mensaje';
      textInput.focus();
    }
  });
}

initChat();