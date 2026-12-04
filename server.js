import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const baseDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(baseDir, '.env') });

const required = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_ANON_KEY'];
const missing = required.filter((name) => !process.env[name]?.trim());
if (missing.length) {
  console.error(`Faltan variables en backend/.env: ${missing.join(', ')}`);
  process.exit(1);
}

try {
  const { readPublicConfig } = await import('./src/config/publicConfig.js');
  readPublicConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const { default: app } = await import('./src/app.js');

const port = Number(process.env.PORT) || 3000;
const server = app.listen(port, () => {
  console.log(`Keke Eventos disponible en http://localhost:${port}`);
});

function shutdown(signal) {
  console.log(`Recibido ${signal}. Cerrando el servidor…`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
