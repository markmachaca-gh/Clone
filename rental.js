import {
  api, el, clear, store, formatMoney, formatDate, formatTime, statusLabel, isKnownStatus,
  categoryName, todayISO, toCount, toast, emptyState
} from './api.js';
import { getSession, onAuthChange } from './auth.js';

const CART_KEY = 'keke.cart';
const EVENT_KEY = 'keke.event';

function sanitizeEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const id = String(entry.id ?? '');
  const quantity = Math.floor(Number(entry.quantity));
  const price = Number(entry.price);
  if (!id || !(quantity >= 1) || !Number.isFinite(price) || price < 0) return null;
  const max = toCount(entry.max) || null;
  return {
    id,
    name: String(entry.name ?? 'Ítem').slice(0, 120),
    category: String(entry.category ?? ''),
    price,
    quantity: max ? Math.min(quantity, max) : quantity,
    max
  };
}

export function getCart() {
  const raw = store.get(CART_KEY, []);
  return Array.isArray(raw) ? raw.map(sanitizeEntry).filter(Boolean) : [];
}

function saveCart(cart) {
  store.set(CART_KEY, cart);
  window.dispatchEvent(new CustomEvent('keke:cart'));
}

export function addToCart(item) {
  const cart = getCart();
  const id = String(item.id);
  const max = toCount(item.available) ?? toCount(item.stock);
  if (max === 0) return { ok: false, message: 'Este ítem no tiene unidades disponibles.' };
  const existing = cart.find((c) => c.id === id);
  if (existing) {
    if (max !== null && existing.quantity >= max) {
      return { ok: false, message: `Ya agregaste todas las unidades disponibles (${max}).` };
    }
    existing.quantity += 1;
    existing.max = max;
  } else {
    cart.push({
      id,
      name: String(item.name ?? 'Ítem').slice(0, 120),
      category: String(item.category ?? ''),
      price: Number(item.price) || 0,
      quantity: 1,
      max
    });
  }
  saveCart(cart);
  return { ok: true };
}

export function setQuantity(id, value) {
  const cart = getCart();
  const entry = cart.find((c) => c.id === id);
  if (!entry) return;
  let n = Math.floor(Number(value));
  if (!(n >= 1)) n = 1;
  if (entry.max) n = Math.min(n, entry.max);
  entry.quantity = n;
  saveCart(cart);
}

export function removeFromCart(id) {
  saveCart(getCart().filter((c) => c.id !== id));
}

export function clearCart() {
  saveCart([]);
}

export const cartCount = () => getCart().reduce((sum, c) => sum + c.quantity, 0);
export const cartTotal = () => getCart().reduce((sum, c) => sum + c.price * c.quantity, 0);

export function getEvent() {
  const e = store.get(EVENT_KEY, {});
  const text = (v) => (typeof v === 'string' ? v : '');
  return { date: text(e?.date), start: text(e?.start), end: text(e?.end) };
}

export function saveEvent(partial) {
  store.set(EVENT_KEY, { ...getEvent(), ...partial });
}

export function refreshCartBadges() {
  const n = cartCount();
  document.querySelectorAll('[data-cart-count]').forEach((badge) => {
    badge.textContent = String(n);
    badge.hidden = n === 0;
  });
}

window.addEventListener('keke:cart', refreshCartBadges);
window.addEventListener('storage', refreshCartBadges);
refreshCartBadges();

function renderRentals(container, rentals) {
  clear(container);
  if (!rentals.length) {
    container.append(emptyState('Todavía no tienes alquileres', 'Cuando envíes una solicitud aparecerá aquí con su estado.'));
    return;
  }
  for (const r of rentals) {
    if (!r || typeof r !== 'object') continue;
    const status = isKnownStatus(r.status) ? r.status : 'desconocido';
    const items = Array.isArray(r.items) ? r.items : [];
    const schedule = [formatTime(r.start_time), formatTime(r.end_time)].filter(Boolean).join(' a ');
    container.append(
      el('article', { class: 'rental-card' },
        el('div', { class: 'rental-card-head' },
          el('h3', { text: `Solicitud ${r.code ?? r.id ?? ''}`.trim() }),
          el('span', { class: `status status-${status}`, text: statusLabel(r.status) })
        ),
        el('p', { class: 'mb-1', text: `${formatDate(r.event_date)}${schedule ? `, de ${schedule}` : ''}` }),
        el('ul', { class: 'rental-items' },
          items.map((it) => el('li', { text: `${Number(it.quantity) || 1} × ${String(it.name ?? 'Ítem')}` }))
        ),
        r.total !== undefined && r.total !== null ? el('p', { class: 'fw-bold mb-0', text: `Total estimado: ${formatMoney(r.total)}` }) : null
      )
    );
  }
}

function initRental() {
  const page = document.getElementById('rentalPage');
  if (!page) return;
  const $ = (id) => document.getElementById(id);
  const list = $('cartList');
  const form = $('rentalForm');
  const submitBtn = $('submitRental');
  const errorBox = $('rentalError');
  const dateInput = $('evDate');
  const startInput = $('evStart');
  const endInput = $('evEnd');

  let user = null;
  const canSubmit = () => Boolean(user) && getCart().length > 0;

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
  }

  function hideError() {
    errorBox.hidden = true;
    errorBox.textContent = '';
  }

  function renderCart(focus) {
    const cart = getCart();
    clear(list);
    $('cartEmpty').hidden = cart.length > 0;
    list.hidden = cart.length === 0;
    submitBtn.disabled = !canSubmit();
    for (const entry of cart) {
      const input = el('input', {
        type: 'number', min: 1, max: entry.max || null, value: entry.quantity, inputmode: 'numeric',
        'aria-label': `Cantidad de ${entry.name}`, dataset: { role: 'qty' },
        onchange: (ev) => { setQuantity(entry.id, ev.target.value); renderCart({ id: entry.id, role: 'qty' }); }
      });
      list.append(
        el('li', { class: 'cart-row', dataset: { id: entry.id } },
          el('div', {},
            el('p', { class: 'cart-name', text: entry.name }),
            el('p', { class: 'cart-meta', text: categoryName(entry.category) }),
            el('p', { class: 'cart-meta', text: `${formatMoney(entry.price)} por unidad` })
          ),
          el('div', { class: 'cart-controls' },
            el('div', { class: 'qty' },
              el('button', {
                type: 'button', 'aria-label': `Quitar una unidad de ${entry.name}`, dataset: { role: 'minus' }, disabled: entry.quantity <= 1,
                onclick: () => { setQuantity(entry.id, entry.quantity - 1); renderCart({ id: entry.id, role: 'minus' }); }, text: '−'
              }),
              input,
              el('button', {
                type: 'button', 'aria-label': `Agregar una unidad de ${entry.name}`, dataset: { role: 'plus' }, disabled: Boolean(entry.max && entry.quantity >= entry.max),
                onclick: () => { setQuantity(entry.id, entry.quantity + 1); renderCart({ id: entry.id, role: 'plus' }); }, text: '+'
              })
            ),
            el('p', { class: 'cart-sub', text: formatMoney(entry.price * entry.quantity) }),
            el('button', {
              type: 'button', class: 'btn btn-sm btn-outline-navy', text: 'Quitar',
              'aria-label': `Quitar ${entry.name} del alquiler`,
              onclick: () => { removeFromCart(entry.id); renderCart(); toast('Ítem quitado del alquiler.'); }
            })
          )
        )
      );
    }
    $('cartTotal').textContent = formatMoney(cartTotal());
    if (focus) {
      const target = [...list.querySelectorAll('.cart-row')].find((row) => row.dataset.id === focus.id);
      const control = target?.querySelector(`[data-role="${focus.role}"]:not(:disabled)`) || target?.querySelector('[data-role="qty"]');
      control?.focus();
    }
  }

  function validateTimes() {
    const invalid = startInput.value && endInput.value && endInput.value <= startInput.value;
    endInput.setCustomValidity(invalid ? 'La hora de fin debe ser posterior a la de inicio.' : '');
  }

  dateInput.min = todayISO();
  const saved = getEvent();
  dateInput.value = saved.date >= todayISO() ? saved.date : '';
  startInput.value = saved.start;
  endInput.value = saved.end;
  dateInput.addEventListener('change', () => saveEvent({ date: dateInput.value }));
  startInput.addEventListener('change', () => { validateTimes(); saveEvent({ start: startInput.value }); });
  endInput.addEventListener('change', () => { validateTimes(); saveEvent({ end: endInput.value }); });
  validateTimes();

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    hideError();
    validateTimes();
    form.classList.add('was-validated');
    const cart = getCart();
    if (!user) {
      showError('Inicia sesión con una cuenta confirmada para enviar tu solicitud.');
      return;
    }
    if (!cart.length) {
      showError('Agrega al menos un ítem desde el catálogo antes de enviar la solicitud.');
      return;
    }
    if (!form.checkValidity()) {
      form.querySelector(':invalid')?.focus();
      return;
    }
    const customer = {
      name: $('cName').value.trim(),
      email: $('cEmail').value.trim(),
      phone: $('cPhone').value.trim(),
      address: $('cAddress').value.trim()
    };
    const payload = {
      customer,
      event_date: dateInput.value,
      start_time: startInput.value,
      end_time: endInput.value,
      notes: $('cNotes').value.trim(),
      items: cart.map((c) => ({ item_id: c.id, quantity: c.quantity }))
    };
    submitBtn.disabled = true;
    submitBtn.textContent = 'Enviando solicitud…';
    try {
      const data = await api.createRental(payload);
      const rental = data?.rental ?? data ?? {};
      $('successCode').textContent = String(rental.code ?? rental.id ?? 'registrada');
      $('rentalFormWrap').hidden = true;
      $('rentalSuccess').hidden = false;
      $('rentalSuccess').focus();
      clearCart();
      store.remove(EVENT_KEY);
      form.reset();
      form.classList.remove('was-validated');
      fillAccount();
      renderCart();
      loadMine();
    } catch (err) {
      showError(err.message);
    } finally {
      submitBtn.textContent = 'Enviar solicitud de alquiler';
      submitBtn.disabled = !canSubmit();
    }
  });

  const lookupResults = $('lookupResults');
  const lookupStatus = $('lookupStatus');
  const reloadBtn = $('myRentalsReload');
  let lookupId = 0;

  async function loadMine() {
    const id = ++lookupId;
    clear(lookupResults);
    reloadBtn.hidden = !user;
    if (!user) {
      lookupStatus.textContent = 'Inicia sesión para ver tus alquileres.';
      return;
    }
    lookupStatus.textContent = 'Cargando tus alquileres…';
    try {
      const rentals = await api.myRentals();
      if (id !== lookupId) return;
      lookupStatus.textContent = rentals.length ? `${rentals.length} alquiler(es) encontrado(s).` : '';
      renderRentals(lookupResults, rentals);
    } catch (err) {
      if (id !== lookupId) return;
      lookupStatus.textContent = '';
      lookupResults.append(el('div', { class: 'alert alert-keke', role: 'alert', text: err.message }));
    }
  }

  function fillAccount() {
    $('cEmail').value = user?.email || '';
    if (user && !$('cName').value) $('cName').value = String(user.user_metadata?.full_name || '').slice(0, 80);
  }

  function setUser(current) {
    const next = current?.user?.email_confirmed_at ? current.user : null;
    const changed = next?.id !== user?.id;
    user = next;
    $('authGate').hidden = Boolean(user);
    submitBtn.disabled = !canSubmit();
    if (!changed) return;
    if (!user) $('cName').value = '';
    fillAccount();
    loadMine();
  }

  reloadBtn.addEventListener('click', loadMine);

  getSession()
    .then((current) => {
      setUser(current);
      if (!user) loadMine();
      return onAuthChange((event, next) => setUser(next));
    })
    .catch((err) => {
      $('authGate').hidden = false;
      showError(err.message);
      lookupStatus.textContent = '';
    });

  window.addEventListener('keke:cart', () => renderCart());
  renderCart();
}

initRental();
