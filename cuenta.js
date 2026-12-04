import { api } from './api.js';
import {
  authMessage, getSession, redirect, resendVerification, sendRecovery, signIn, signOut, signUp
} from './auth.js';
import { isStrongPassword, setupPasswordFields } from './password.js';

const RETURN_PAGES = ['alquiler.html', 'index.html'];
const RESEND_WAIT = 60;
const $ = (id) => document.getElementById(id);
const views = ['viewLoading', 'viewLogin', 'viewRegister', 'viewForgot', 'viewVerify', 'viewProfile'];
let cooldown = null;

function message(text, ok = false) {
  const error = $('authError');
  const success = $('authOk');
  error.hidden = ok || !text;
  success.hidden = !ok || !text;
  error.textContent = ok ? '' : text || '';
  success.textContent = ok ? text || '' : '';
}

function show(name) {
  views.forEach((id) => { $(id).hidden = id !== name; });
  $('authTabs').hidden = name !== 'viewLogin' && name !== 'viewRegister';
  document.querySelectorAll('#authTabs [data-view]').forEach((tab) => {
    tab.setAttribute('aria-pressed', String(tab.dataset.view === name));
  });
}

function showVerify(email) {
  if (email) $('verifyEmail').value = email;
  show('viewVerify');
}

function startCooldown() {
  const button = $('resendButton');
  let left = RESEND_WAIT;
  clearInterval(cooldown);
  const tick = () => {
    button.disabled = left > 0;
    button.textContent = left > 0 ? `Reenviar en ${left} s` : 'Reenviar correo de verificación';
    if (left <= 0) clearInterval(cooldown);
    left -= 1;
  };
  tick();
  cooldown = setInterval(tick, 1000);
}

async function showProfile(current) {
  show('viewLoading');
  try {
    const { user } = await api.me();
    $('profileName').textContent = user.name || 'Sin nombre registrado';
    $('profileEmail').textContent = user.email;
    show('viewProfile');
  } catch (err) {
    if (err.status === 403) {
      showVerify(current.user?.email);
    } else if (err.status === 401) {
      await signOut().catch(() => {});
      show('viewLogin');
    } else {
      $('profileName').textContent = '';
      $('profileEmail').textContent = current.user?.email || '';
      show('viewProfile');
    }
    message(err.message);
  }
}

function returnTarget() {
  const target = new URLSearchParams(window.location.search).get('volver');
  return RETURN_PAGES.includes(target) ? target : null;
}

function onSubmit(formId, handler) {
  const form = $(formId);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    message('');
    form.classList.add('was-validated');
    if (!form.checkValidity()) {
      form.querySelector(':invalid')?.focus();
      return;
    }
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      await handler(form);
    } catch (err) {
      message(authMessage(err));
    } finally {
      button.disabled = false;
    }
  });
}

function reset(form) {
  form.reset();
  form.classList.remove('was-validated');
}

async function init() {
  const checkPassword = setupPasswordFields($('regPassword'), $('regConfirm'), $('regRules'));

  document.querySelectorAll('[data-view]').forEach((button) => {
    button.addEventListener('click', () => {
      message('');
      show(button.dataset.view);
    });
  });

  onSubmit('loginForm', async (form) => {
    const email = $('logEmail').value.trim().toLowerCase();
    try {
      await signIn(email, $('logPassword').value);
    } catch (err) {
      if (err.code !== 'email_not_confirmed') throw err;
      showVerify(email);
      message(authMessage(err));
      return;
    }
    reset(form);
    const target = returnTarget();
    if (target) window.location.assign(target);
    else await showProfile(await getSession());
  });

  onSubmit('registerForm', async (form) => {
    const name = $('regName').value.trim().replace(/\s+/g, ' ');
    const email = $('regEmail').value.trim().toLowerCase();
    const password = $('regPassword').value;
    if (name.length < 2) {
      message('Escribe tu nombre completo.');
      return;
    }
    if (!checkPassword() || !isStrongPassword(password)) {
      message('Completa todos los requisitos de la contraseña.');
      $('regPassword').focus();
      return;
    }
    const data = await signUp(name, email, password);
    reset(form);
    checkPassword();
    if (data.session) {
      await showProfile(data.session);
      return;
    }
    showVerify(email);
    startCooldown();
    message('Revisa tu correo y abre el enlace para activar la cuenta. Si ya estabas registrado, inicia sesión o recupera tu contraseña.', true);
  });

  onSubmit('forgotForm', async (form) => {
    await sendRecovery($('forgotEmail').value.trim().toLowerCase());
    reset(form);
    message('Si ese correo tiene una cuenta, te enviamos un enlace para crear una contraseña nueva.', true);
  });

  onSubmit('verifyForm', async () => {
    await resendVerification($('verifyEmail').value.trim().toLowerCase());
    startCooldown();
    message('Si la cuenta está pendiente de confirmar, te enviamos un nuevo correo.', true);
  });

  $('logoutButton').addEventListener('click', async () => {
    try {
      await signOut();
      show('viewLogin');
      message('Cerraste sesión correctamente.', true);
    } catch (err) {
      message(authMessage(err));
    }
  });

  const hashViews = { '#registro': 'viewRegister', '#recuperar': 'viewForgot' };
  window.addEventListener('hashchange', () => {
    const view = hashViews[window.location.hash];
    if (view) {
      message('');
      show(view);
    }
  });

  if (redirect.error) {
    showVerify('');
    message('El enlace expiró o ya se usó. Pide un correo nuevo o inicia sesión si tu cuenta ya está confirmada.');
    window.history.replaceState(null, '', window.location.pathname);
    return;
  }

  const initial = hashViews[window.location.hash];
  try {
    const current = await getSession();
    if (current && initial !== 'viewForgot') {
      await showProfile(current);
      if (redirect.type === 'signup' && !$('viewProfile').hidden) message('Tu correo quedó confirmado.', true);
    } else {
      show(initial || 'viewLogin');
    }
  } catch (err) {
    show(initial || 'viewLogin');
    message(authMessage(err));
  }
}

init();
