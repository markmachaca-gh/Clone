import {
  api, ApiError, CATEGORIES, RENTAL_STATUSES, categoryName, statusLabel, isKnownStatus, el, clear,
  formatMoney, formatDate, formatTime, formatDateTime, safeUrl, toast, emptyState
} from './api.js';
import { renderMessageList } from './chat.js';
import { authMessage, getSession, onAuthChange, signIn, signOut } from './auth.js';

const POLL_MS = 6000;
const state = { isAdmin: false, items: [], activeConv: null, timer: null };

const $ = (selector, root = document) => root.querySelector(selector);

function requireAdmin() {
  if (!state.isAdmin) {
    showLogin('Tu sesión terminó. Inicia sesión de nuevo.');
    throw new ApiError('Acción reservada para el administrador.', 403);
  }
}

function showMsg(id, text) {
  const box = document.getElementById(id);
  if (!box) return;
  box.textContent = text;
  box.hidden = false;
}

function hideMsg(id) {
  const box = document.getElementById(id);
  if (!box) return;
  box.textContent = '';
  box.hidden = true;
}

function handleError(err, msgId) {
  if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
    if (err.status === 401) signOut().catch(() => {});
    showLogin('Tu sesión terminó o no tiene permisos de administrador. Inicia sesión de nuevo.');
    return;
  }
  showMsg(msgId, err.message || 'Ocurrió un error inesperado.');
}

function stopPolling() {
  clearInterval(state.timer);
  state.timer = null;
}

function showLogin(message) {
  stopPolling();
  state.isAdmin = false;
  state.activeConv = null;
  const root = document.getElementById('adminRoot');
  clear(root);
  root.hidden = true;
  document.getElementById('loginView').hidden = false;
  const box = document.getElementById('loginMsg');
  if (message) {
    box.textContent = message;
    box.hidden = false;
  } else {
    box.hidden = true;
  }
}

function showPanel() {
  state.isAdmin = true;
  document.getElementById('loginView').hidden = true;
  const root = document.getElementById('adminRoot');
  clear(root);
  root.append(document.getElementById('adminTemplate').content.cloneNode(true));
  root.hidden = false;
  wirePanel();
}

function roleOf(data) {
  return data?.user?.role ?? data?.role ?? null;
}

function initLogin() {
  const form = document.getElementById('loginForm');
  const button = document.getElementById('loginBtn');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    form.classList.add('was-validated');
    if (!form.checkValidity()) {
      form.querySelector(':invalid')?.focus();
      return;
    }
    button.disabled = true;
    button.textContent = 'Verificando…';
    try {
      await signIn(document.getElementById('loginEmail').value.trim().toLowerCase(), document.getElementById('loginPassword').value);
      const me = await api.me();
      if (roleOf(me) !== 'admin') {
        await signOut();
        throw new ApiError('Esta cuenta no tiene permisos de administrador.', 403);
      }
      form.reset();
      form.classList.remove('was-validated');
      showPanel();
    } catch (err) {
      showLogin(err instanceof ApiError ? err.message : authMessage(err));
    } finally {
      button.disabled = false;
      button.textContent = 'Ingresar al panel';
    }
  });
}

function wirePanel() {
  $('#logoutBtn').addEventListener('click', async () => {
    showLogin('Cerraste sesión correctamente.');
    await signOut().catch(() => showLogin('No pudimos cerrar la sesión. Recarga la página e inténtalo de nuevo.'));
  });

  document.querySelectorAll('#adminRoot [data-bs-toggle="tab"]').forEach((tab) => {
    tab.addEventListener('shown.bs.tab', (ev) => {
      const target = ev.target.dataset.bsTarget;
      stopPolling();
      if (target === '#tab-items') loadItems();
      if (target === '#tab-rentals') loadRentals();
      if (target === '#tab-chat') {
        loadConversations(false);
        state.timer = setInterval(() => {
          if (document.hidden) return;
          loadConversations(true);
          if (state.activeConv) loadThread(true);
        }, POLL_MS);
      }
    });
  });

  wireItems();
  wireRentals();
  wireChat();
  loadItems();
}

function wireItems() {
  const select = $('#itemCategory');
  CATEGORIES.forEach((c) => select.append(el('option', { value: c.slug, text: c.name })));
  $('#itemForm').addEventListener('submit', onItemSubmit);
  $('#itemCancel').addEventListener('click', resetItemForm);
  $('#itemFilter').addEventListener('input', renderItems);
  $('#itemsReload').addEventListener('click', loadItems);
  $('#itemImage').addEventListener('input', () => {
    const value = $('#itemImage').value.trim();
    $('#itemImage').setCustomValidity(value && !safeUrl(value) ? 'La dirección de la imagen no es válida.' : '');
  });
}

async function loadItems() {
  try {
    requireAdmin();
  } catch {
    return;
  }
  hideMsg('itemsMsg');
  const body = $('#itemsBody');
  clear(body);
  body.append(el('tr', {}, el('td', { colspan: 5, class: 'text-center py-4', text: 'Cargando ítems…' })));
  try {
    state.items = await api.listAllItems();
    renderItems();
  } catch (err) {
    clear(body);
    handleError(err, 'itemsMsg');
  }
}

function renderItems() {
  const body = $('#itemsBody');
  if (!body) return;
  const term = $('#itemFilter').value.trim().toLowerCase();
  const rows = state.items.filter((i) => i && typeof i === 'object' && (!term || String(i.name ?? '').toLowerCase().includes(term)));
  clear(body);
  if (!rows.length) {
    body.append(el('tr', {}, el('td', { colspan: 5 }, emptyState(
      term ? 'Ningún ítem coincide con la búsqueda' : 'Todavía no hay ítems',
      term ? 'Prueba con otro nombre.' : 'Crea el primero con el formulario de la izquierda.'
    ))));
    return;
  }
  for (const item of rows) {
    const active = item.active !== false;
    body.append(
      el('tr', {},
        el('td', {},
          el('strong', { text: String(item.name ?? '') }),
          el('div', { class: 'small', text: categoryName(item.category) })
        ),
        el('td', { text: formatMoney(item.price) }),
        el('td', { text: String(item.stock ?? 0) }),
        el('td', {}, el('span', { class: `status ${active ? 'status-activo' : 'status-inactivo'}`, text: active ? 'Activo' : 'Inactivo' })),
        el('td', { class: 'text-nowrap' },
          el('button', {
            type: 'button', class: 'btn btn-sm btn-outline-navy me-1', text: 'Editar',
            'aria-label': `Editar ${item.name}`, onclick: () => editItem(item)
          }),
          el('button', {
            type: 'button', class: 'btn btn-sm btn-danger-keke', text: 'Eliminar',
            'aria-label': `Eliminar ${item.name}`, onclick: () => deleteItem(item)
          })
        )
      )
    );
  }
}

function resetItemForm() {
  const form = $('#itemForm');
  form.reset();
  form.classList.remove('was-validated');
  $('#itemId').value = '';
  $('#itemActive').checked = true;
  $('#itemImage').setCustomValidity('');
  $('#itemFormTitle').textContent = 'Nuevo ítem';
  $('#itemSave').textContent = 'Crear ítem';
  $('#itemCancel').hidden = true;
}

function editItem(item) {
  try {
    requireAdmin();
  } catch {
    return;
  }
  $('#itemId').value = String(item.id);
  $('#itemName').value = String(item.name ?? '');
  $('#itemCategory').value = CATEGORIES.some((c) => c.slug === item.category) ? item.category : '';
  $('#itemPrice').value = String(Number(item.price) || 0);
  $('#itemStock').value = String(Math.max(0, Math.floor(Number(item.stock) || 0)));
  $('#itemImage').value = String(item.image_url ?? '');
  $('#itemDescription').value = String(item.description ?? '');
  $('#itemActive').checked = item.active !== false;
  $('#itemFormTitle').textContent = 'Editar ítem';
  $('#itemSave').textContent = 'Guardar cambios';
  $('#itemCancel').hidden = false;
  $('#itemForm').scrollIntoView();
  $('#itemName').focus();
}

async function onItemSubmit(ev) {
  ev.preventDefault();
  try {
    requireAdmin();
  } catch {
    return;
  }
  const form = $('#itemForm');
  hideMsg('itemsMsg');
  form.classList.add('was-validated');
  if (!form.checkValidity()) {
    form.querySelector(':invalid')?.focus();
    return;
  }
  const id = $('#itemId').value;
  const image = $('#itemImage').value.trim();
  const payload = {
    name: $('#itemName').value.trim(),
    category: $('#itemCategory').value,
    price: Number($('#itemPrice').value),
    stock: Math.floor(Number($('#itemStock').value)),
    active: $('#itemActive').checked,
    description: $('#itemDescription').value.trim()
  };
  if (image) payload.image_url = image;
  const button = $('#itemSave');
  const label = button.textContent;
  button.disabled = true;
  button.textContent = 'Guardando…';
  try {
    if (id) await api.updateItem(id, payload);
    else await api.createItem(payload);
    toast(id ? 'Cambios guardados.' : 'Ítem creado.', 'success');
    resetItemForm();
    await loadItems();
  } catch (err) {
    handleError(err, 'itemsMsg');
    button.textContent = label;
  } finally {
    button.disabled = false;
  }
}

async function deleteItem(item) {
  try {
    requireAdmin();
  } catch {
    return;
  }
  if (!window.confirm(`¿Eliminar "${item.name}"? Esta acción no se puede deshacer.`)) return;
  try {
    await api.deleteItem(item.id);
    toast('Ítem eliminado.', 'success');
    if ($('#itemId').value === String(item.id)) resetItemForm();
    await loadItems();
  } catch (err) {
    handleError(err, 'itemsMsg');
  }
}

function wireRentals() {
  const filter = $('#rentalFilter');
  RENTAL_STATUSES.forEach((s) => filter.append(el('option', { value: s.value, text: s.label })));
  filter.addEventListener('change', loadRentals);
  $('#rentalsReload').addEventListener('click', loadRentals);
}

async function loadRentals() {
  try {
    requireAdmin();
  } catch {
    return;
  }
  hideMsg('rentalsMsg');
  const body = $('#rentalsBody');
  clear(body);
  body.append(el('tr', {}, el('td', { colspan: 6, class: 'text-center py-4', text: 'Cargando solicitudes…' })));
  try {
    const status = $('#rentalFilter').value;
    const rentals = await api.listRentals({ status });
    renderRentals(rentals);
  } catch (err) {
    clear(body);
    handleError(err, 'rentalsMsg');
  }
}

function renderRentals(rentals) {
  const body = $('#rentalsBody');
  clear(body);
  if (!rentals.length) {
    body.append(el('tr', {}, el('td', { colspan: 6 }, emptyState('No hay solicitudes', 'Cuando un cliente envíe un alquiler aparecerá aquí.'))));
    return;
  }
  for (const r of rentals) {
    if (!r || typeof r !== 'object') continue;
    const customer = r.customer && typeof r.customer === 'object' ? r.customer : {};
    const items = Array.isArray(r.items) ? r.items : [];
    const schedule = [formatTime(r.start_time), formatTime(r.end_time)].filter(Boolean).join(' a ');
    const select = el('select', { class: 'form-select form-select-sm', 'aria-label': `Estado de la solicitud ${r.code ?? r.id}` },
      RENTAL_STATUSES.map((s) => el('option', { value: s.value, text: s.label, selected: s.value === r.status }))
    );
    const saveBtn = el('button', { type: 'button', class: 'btn btn-sm btn-navy mt-1', text: 'Guardar estado' });
    saveBtn.addEventListener('click', async () => {
      try {
        requireAdmin();
      } catch {
        return;
      }
      if (select.value === 'cancelada' && !window.confirm('¿Cancelar esta solicitud?')) return;
      saveBtn.disabled = true;
      try {
        await api.updateRentalStatus(r.id, select.value);
        toast('Estado actualizado.', 'success');
        await loadRentals();
      } catch (err) {
        handleError(err, 'rentalsMsg');
        saveBtn.disabled = false;
      }
    });
    body.append(
      el('tr', {},
        el('td', {},
          el('strong', { text: String(r.code ?? r.id ?? '') }),
          el('div', { class: 'small', text: formatDateTime(r.created_at) }),
          el('span', { class: `status status-${isKnownStatus(r.status) ? r.status : 'desconocido'} mt-1`, text: statusLabel(r.status) })
        ),
        el('td', {},
          el('div', { text: String(customer.name ?? 'Sin nombre') }),
          el('div', { class: 'small', text: String(customer.email ?? '') }),
          el('div', { class: 'small', text: String(customer.phone ?? '') })
        ),
        el('td', {},
          el('div', { text: formatDate(r.event_date) }),
          schedule ? el('div', { class: 'small', text: schedule }) : null
        ),
        el('td', {}, el('ul', { class: 'rental-items' }, items.map((it) => el('li', { text: `${Number(it.quantity) || 1} × ${String(it.name ?? 'Ítem')}` })))),
        el('td', { text: r.total !== undefined && r.total !== null ? formatMoney(r.total) : '' }),
        el('td', {}, select, saveBtn)
      )
    );
  }
}

function wireChat() {
  $('#convReload').addEventListener('click', () => loadConversations(false));
  $('#adminChatText').addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      $('#adminChatForm').requestSubmit();
    }
  });
  $('#adminChatForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      requireAdmin();
    } catch {
      return;
    }
    const input = $('#adminChatText');
    const text = input.value.trim();
    if (!state.activeConv || !text) return;
    const button = $('#adminChatSend');
    button.disabled = true;
    try {
      await api.adminSendChat(state.activeConv, text);
      input.value = '';
      hideMsg('chatMsg');
      await loadThread(false);
      await loadConversations(true);
    } catch (err) {
      handleError(err, 'chatMsg');
    } finally {
      button.disabled = false;
      input.focus();
    }
  });
}

async function loadConversations(silent) {
  try {
    requireAdmin();
  } catch {
    return;
  }
  try {
    const list = await api.adminConversations();
    renderConversations(list);
    if (!silent) hideMsg('chatMsg');
  } catch (err) {
    if (!silent || (err instanceof ApiError && err.status !== 0)) handleError(err, 'chatMsg');
  }
}

function renderConversations(list) {
  const box = $('#convList');
  if (!box) return;
  clear(box);
  if (!list.length) {
    box.append(emptyState('Sin conversaciones', 'Los mensajes de los clientes aparecerán aquí.'));
    return;
  }
  for (const c of list) {
    if (!c || typeof c !== 'object' || !c.client_id) continue;
    const unread = Number(c.unread) || 0;
    const preview = String(c.last_message ?? '').slice(0, 80);
    box.append(
      el('button', {
        type: 'button', class: 'conv-item', 'aria-current': String(state.activeConv === c.client_id),
        onclick: () => selectConversation(c)
      },
        el('span', { class: 'conv-name', text: String(c.client_name || 'Cliente') }),
        unread > 0 ? el('span', { class: 'unread', text: `${unread} sin leer` }) : null,
        el('span', { class: 'conv-preview', text: preview }),
        el('span', { class: 'conv-time', text: formatDateTime(c.last_at) })
      )
    );
  }
}

function selectConversation(conversation) {
  state.activeConv = String(conversation.client_id);
  const thread = $('#adminThread');
  delete thread.dataset.ready;
  $('#adminChatTitle').textContent = `Conversación con ${String(conversation.client_name || 'Cliente')}`;
  $('#adminChatText').disabled = false;
  $('#adminChatSend').disabled = false;
  document.querySelectorAll('#convList .conv-item').forEach((b) => b.setAttribute('aria-current', 'false'));
  loadConversations(true);
  loadThread(false);
  $('#adminChatText').focus();
}

async function loadThread(silent) {
  try {
    requireAdmin();
  } catch {
    return;
  }
  const id = state.activeConv;
  if (!id) return;
  try {
    const messages = await api.adminGetChat(id);
    if (id !== state.activeConv) return;
    renderMessageList($('#adminThread'), messages, 'admin', 'Esta conversación aún no tiene mensajes.');
  } catch (err) {
    if (!silent) handleError(err, 'chatMsg');
  }
}

async function init() {
  initLogin();
  try {
    const current = await getSession();
    await onAuthChange((event) => {
      if (event === 'SIGNED_OUT' && state.isAdmin) showLogin('Tu sesión terminó. Inicia sesión de nuevo.');
    });
    if (!current) {
      showLogin();
      return;
    }
    const me = await api.me();
    if (roleOf(me) !== 'admin') {
      showLogin('La cuenta con la que iniciaste sesión no es de administrador.');
      return;
    }
    showPanel();
  } catch (err) {
    showLogin(err instanceof ApiError ? err.message : authMessage(err));
  }
}

if (document.getElementById('adminRoot')) init();
