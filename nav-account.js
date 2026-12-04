import { authMessage, getSession, onAuthChange, signOut } from './auth.js';
import { el, toast } from './api.js';

const RELOAD_PAGES = ['cuenta.html', 'alquiler.html'];
const page = window.location.pathname.split('/').pop() || 'index.html';

function mount() {
  const menu = document.getElementById('mainNav');
  if (!menu) return null;
  document.querySelectorAll('[data-account-link]').forEach((link) => {
    const item = link.closest('li');
    if (item) item.hidden = true;
  });
  const box = el('div', { class: 'account-actions' });
  const chatButton = menu.querySelector('button[data-bs-target="#chatPanel"]');
  menu.insertBefore(box, chatButton);
  return box;
}

const box = mount();

async function logout(button) {
  button.disabled = true;
  try {
    await signOut();
    if (RELOAD_PAGES.includes(page)) {
      window.location.reload();
      return;
    }
    paint(null);
    toast('Cerraste sesión correctamente.', 'success');
  } catch (err) {
    toast(authMessage(err), 'error');
    button.disabled = false;
  }
}

function paint(current) {
  if (!box) return;
  if (current) {
    const button = el('button', { type: 'button', class: 'btn btn-gold btn-sm', text: 'Cerrar sesión' });
    button.addEventListener('click', () => logout(button));
    box.replaceChildren(el('a', { class: 'btn btn-ghost-light btn-sm', href: 'cuenta.html', text: 'Mi cuenta' }), button);
  } else {
    box.replaceChildren(
      el('a', { class: 'btn btn-ghost-light btn-sm', href: 'cuenta.html', text: 'Iniciar sesión' }),
      el('a', { class: 'btn btn-gold btn-sm', href: 'cuenta.html#registro', text: 'Crear cuenta' })
    );
  }
}

paint(null);
getSession()
  .then((current) => {
    paint(current);
    return onAuthChange((event, next) => paint(next));
  })
  .catch(() => paint(null));
