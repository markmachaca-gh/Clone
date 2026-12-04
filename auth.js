const SDK_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';
const RECOVERY_KEY = 'keke.recovery';

const page = window.location.pathname.split('/').pop() || 'index.html';
const hash = new URLSearchParams(window.location.hash.slice(1));

export const redirect = { type: hash.get('type'), error: hash.get('error') || hash.get('error_code') };

export const recovery = {
  active() {
    try {
      return sessionStorage.getItem(RECOVERY_KEY) === '1';
    } catch {
      return redirect.type === 'recovery';
    }
  },
  set(value) {
    try {
      if (value) sessionStorage.setItem(RECOVERY_KEY, '1');
      else sessionStorage.removeItem(RECOVERY_KEY);
    } catch {
      return;
    }
  }
};

let leaving = false;
if (redirect.type === 'recovery' && page !== 'restablecer.html') {
  leaving = true;
  window.location.replace(`restablecer.html${window.location.hash}`);
} else if (redirect.error && page !== 'cuenta.html' && page !== 'restablecer.html') {
  leaving = true;
  window.location.replace(`cuenta.html${window.location.hash}`);
} else if (page === 'restablecer.html') {
  if (redirect.error) recovery.set(false);
  else if (redirect.type === 'recovery') recovery.set(true);
}

let clientPromise = null;

async function createAuthClient() {
  const response = await fetch('/api/config', { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error('config');
  const { supabaseUrl, supabaseAnonKey } = await response.json();
  const { createClient } = await import(SDK_URL);
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' }
  });
}

function getClient() {
  if (leaving) return new Promise(() => {});
  clientPromise ||= createAuthClient().catch(() => {
    clientPromise = null;
    throw new Error('No pudimos conectar con el servicio de cuentas. Revisa tu internet y recarga la página.');
  });
  return clientPromise;
}

const MESSAGES = {
  invalid_credentials: 'Correo o contraseña incorrectos.',
  email_not_confirmed: 'Todavía no confirmaste tu correo.',
  weak_password: 'La contraseña no cumple los requisitos de seguridad o es demasiado conocida.',
  same_password: 'La nueva contraseña debe ser distinta de la anterior.',
  over_email_send_rate_limit: 'Se enviaron demasiados correos. Espera unos minutos e inténtalo de nuevo.',
  over_request_rate_limit: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.',
  email_address_invalid: 'Ese correo electrónico no es válido.',
  email_address_not_authorized: 'El servicio de correo todavía no permite enviar mensajes a esta dirección.',
  signup_disabled: 'El registro de cuentas está desactivado.',
  user_already_exists: 'No se pudo crear la cuenta con ese correo.',
  session_not_found: 'Tu sesión expiró. Vuelve a empezar.'
};

export function authMessage(error) {
  if (error?.code && MESSAGES[error.code]) return MESSAGES[error.code];
  if (error?.status === 429) return MESSAGES.over_request_rate_limit;
  if (!error?.status && error?.message?.startsWith('No pudimos')) return error.message;
  console.error('[cuentas]', error);
  const detail = [error?.name, error?.status, error?.code].filter(Boolean).join(' · ') || 'desconocido';
  return `No se pudo completar la operación. Detalle: ${detail}`;
}

async function run(action) {
  const client = await getClient();
  const { data, error } = await action(client.auth);
  if (error) throw error;
  return data;
}

const KDF_ROUNDS = 150000;
const KDF_SALT_PREFIX = 'keke-eventos:v1:';

// La contraseña nunca sale del navegador en texto plano: se convierte en una huella
// PBKDF2-SHA256 (64 caracteres hex) ligada al correo, y esa huella es lo que recibe Supabase.
export async function hashPassword(email, password) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('No pudimos proteger tu contraseña en este navegador. Abre el sitio con https o desde localhost.');
  }
  const encoder = new TextEncoder();
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: KDF_ROUNDS, salt: encoder.encode(`${KDF_SALT_PREFIX}${String(email).trim().toLowerCase()}`) },
    material,
    256
  );
  return Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const pageUrl = (name) => new URL(name, window.location.href).href.split('#')[0];

export const getSession = () => run((auth) => auth.getSession()).then((data) => data.session);
export const getAccessToken = () => getSession().then((current) => current?.access_token ?? null);
export const signIn = async (email, password) => {
  const secret = await hashPassword(email, password);
  return run((auth) => auth.signInWithPassword({ email, password: secret }));
};
export const signOut = (scope = 'local') => run((auth) => auth.signOut({ scope }));
export const signUp = async (fullName, email, password) => {
  const secret = await hashPassword(email, password);
  return run((auth) => auth.signUp({
    email, password: secret, options: { data: { full_name: fullName }, emailRedirectTo: pageUrl('cuenta.html') }
  }));
};
export const resendVerification = (email) => run((auth) => auth.resend({
  type: 'signup', email, options: { emailRedirectTo: pageUrl('cuenta.html') }
}));
export const sendRecovery = (email) => run((auth) => auth.resetPasswordForEmail(email, { redirectTo: pageUrl('restablecer.html') }));
export const updatePassword = async (password) => {
  const current = await getSession();
  const email = current?.user?.email;
  if (!email) throw new Error('No pudimos comprobar tu sesión. Abre de nuevo el enlace del correo de recuperación.');
  const secret = await hashPassword(email, password);
  return run((auth) => auth.updateUser({ password: secret }));
};

export async function onAuthChange(callback) {
  const client = await getClient();
  client.auth.onAuthStateChange((event, current) => setTimeout(() => callback(event, current), 0));
}
