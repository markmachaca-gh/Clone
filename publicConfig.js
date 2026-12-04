function keyRole(key = '') {
  if (key.startsWith('sb_secret_')) return 'service_role';
  if (key.startsWith('sb_publishable_')) return 'anon';
  const payload = key.split('.')[1];
  if (!payload) return null;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).role ?? null;
  } catch {
    return null;
  }
}

export function readPublicConfig(env = process.env) {
  const supabaseUrl = env.SUPABASE_URL?.trim();
  const supabaseAnonKey = env.SUPABASE_ANON_KEY?.trim();
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !supabaseAnonKey) throw new Error('Faltan SUPABASE_URL o SUPABASE_ANON_KEY en backend/.env');
  if (supabaseAnonKey === serviceKey || keyRole(supabaseAnonKey) === 'service_role') {
    throw new Error('SUPABASE_ANON_KEY debe ser la clave pública (anon o publishable) y distinta de la clave secreta.');
  }
  if (keyRole(serviceKey) === 'anon') {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY contiene la clave pública. Usa la clave secreta (service_role o secret).');
  }
  return { supabaseUrl, supabaseAnonKey };
}
