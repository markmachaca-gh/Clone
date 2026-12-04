import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

const baseDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(baseDir, '..', '.env') });

const ITEMS = [
  {
    name: 'Limusina blanca de 10 pasajeros',
    category: 'limosinas-carruajes',
    price: 650,
    stock: 1,
    description: 'Limusina blanca con chofer, tragos sin alcohol y luces interiores para bodas, quinceañeros y graduaciones. Incluye 3 horas de servicio.'
  },
  {
    name: 'Limusina clásica negra de 8 pasajeros',
    category: 'limosinas-carruajes',
    price: 480,
    stock: 2,
    description: 'Llegada elegante con chofer uniformado y tapizado en cuero. Incluye 3 horas de servicio.'
  },
  {
    name: 'Carruaje de cuento blanco',
    category: 'limosinas-carruajes',
    price: 520,
    stock: 1,
    description: 'Carruaje blanco con caballos y cochero para entradas de novios y quinceañeras. Incluye 2 horas de servicio.'
  },
  {
    name: 'Silla Tiffany blanca',
    category: 'sillas-mobiliario',
    price: 6.5,
    stock: 300,
    description: 'Silla Tiffany blanca de resina con cojín. Precio por unidad.'
  },
  {
    name: 'Mesa redonda para 10 personas',
    category: 'sillas-mobiliario',
    price: 35,
    stock: 40,
    description: 'Mesa redonda de 1.50 m de diámetro. El mantel se cotiza aparte.'
  },
  {
    name: 'Sala lounge de 6 piezas',
    category: 'sillas-mobiliario',
    price: 220,
    stock: 6,
    description: 'Sofás, pufs y mesa de centro para crear una zona de descanso en tu evento.'
  },
  {
    name: 'Toldo blanco 6 x 12 m',
    category: 'toldos-estructuras',
    price: 450,
    stock: 8,
    description: 'Toldo estructural blanco con instalación y desmontaje incluidos. Resistente al sol y a la lluvia ligera.'
  },
  {
    name: 'Pérgola de madera 3 x 3 m',
    category: 'toldos-estructuras',
    price: 280,
    stock: 6,
    description: 'Pérgola de madera con cortinas de tela y guirnaldas de luces cálidas para ceremonias y recepciones.'
  },
  {
    name: 'Escenario modular 4 x 3 m',
    category: 'toldos-estructuras',
    price: 600,
    stock: 3,
    description: 'Escenario modular con escalera y barandas, ideal para orquestas, shows y discursos.'
  },
  {
    name: 'Show infantil con botargas',
    category: 'animacion-eventos',
    price: 350,
    stock: 4,
    description: 'Dos animadores con botargas, juegos, baile y concursos durante 2 horas.'
  },
  {
    name: 'Maestro de ceremonias y coordinación',
    category: 'animacion-eventos',
    price: 500,
    stock: 3,
    description: 'Conducción del programa, coordinación de proveedores y cronograma del día del evento.'
  },
  {
    name: 'DJ y sonido profesional',
    category: 'animacion-eventos',
    price: 700,
    stock: 3,
    description: 'DJ con equipo de sonido, micrófonos inalámbricos e iluminación básica por 5 horas.'
  },
  {
    name: 'Arco de globos orgánico',
    category: 'decoracion',
    price: 180,
    stock: 10,
    description: 'Arco de globos en la paleta que elijas, con montaje en el lugar del evento.'
  },
  {
    name: 'Ambientación navideña para eventos',
    category: 'decoracion',
    price: 300,
    stock: 5,
    description: 'Árbol, luces, esferas y adornos de temporada para fiestas y reuniones de fin de año.'
  },
  {
    name: 'Ambientación de Fiestas Patrias',
    category: 'decoracion',
    price: 250,
    stock: 5,
    description: 'Banderines, globos y centros de mesa en rojo y blanco para celebraciones patrias.'
  }
].map((item) => ({ ...item, active: true, image_url: null }));

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Falta la variable ${name} en backend/.env`);
  return value;
}

async function main() {
  const url = requireEnv('SUPABASE_URL');
  const serviceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });

  const itemsResult = await supabase
    .from('rental_items')
    .upsert(ITEMS, { onConflict: 'name', ignoreDuplicates: true })
    .select('id');
  if (itemsResult.error) throw new Error(`No se pudieron insertar los ítems: ${itemsResult.error.message}`);

  console.log(`Ítems nuevos insertados: ${itemsResult.data?.length ?? 0} de ${ITEMS.length}`);
}

main().catch((err) => {
  console.error(`Seed incompleto. ${err.message}`);
  console.error('Verifica que ejecutaste schema.sql en Supabase y que las claves de backend/.env son correctas.');
  process.exit(1);
});
