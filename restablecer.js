import { authMessage, getSession, recovery, signOut, updatePassword } from './auth.js';
import { isStrongPassword, setupPasswordFields } from './password.js';

const $ = (id) => document.getElementById(id);

function show(name) {
  ['viewLoading', 'viewReset', 'viewInvalid', 'viewDone'].forEach((id) => { $(id).hidden = id !== name; });
}

function message(text) {
  const box = $('authError');
  box.textContent = text || '';
  box.hidden = !text;
}

async function init() {
  const form = $('resetForm');
  const check = setupPasswordFields($('newPassword'), $('newConfirm'), $('newRules'));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    message('');
    if (!check() || !isStrongPassword($('newPassword').value)) {
      message('Completa todos los requisitos de la contraseña.');
      $('newPassword').focus();
      return;
    }
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      await updatePassword($('newPassword').value);
      recovery.set(false);
      form.reset();
      await signOut('global').catch(() => signOut());
      show('viewDone');
    } catch (err) {
      message(authMessage(err));
    } finally {
      button.disabled = false;
    }
  });

  try {
    const current = await getSession();
    show(current && recovery.active() ? 'viewReset' : 'viewInvalid');
    if (current) window.history.replaceState(null, '', window.location.pathname);
  } catch (err) {
    show('viewInvalid');
    message(authMessage(err));
  }
}

init();
