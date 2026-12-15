// Menú guardado por el dashboard.
//
// El dashboard escribe el archivo `menu-datos.js` en la misma carpeta que
// kiosco.html y kiosco2.html. Los dos kioscos lo leen al abrir y lo vuelven a
// leer cada pocos segundos, así un cambio de precio o una pausa por falta de
// stock llega a los dos sin servidor ni internet.
//
// Formato del archivo (JavaScript, para que abra con doble clic sin servidor):
//
//   window.FATBOY_MENU = { "version": 1, "savedAt": "...", "burgers": [...], ... };
//
// Si el archivo no existe o está roto, el kiosco usa el menú de src/menu.js.

import { MISSING_PRICE } from './menu.js';
import { cleanMusic } from './music.js';
import { cleanRemoteLock } from './remote-lock.js';

export const MENU_FILE = 'menu-datos.js';
export const MENU_GLOBAL = 'FATBOY_MENU';
export const NONE_IDS = { sides: 'ninguno', drinks: 'ninguna', sauces: 'sin-salsa' };
// Categorías de precio único (todas menos burgers).
export const SIMPLE_CATEGORIES = ['sides', 'sauces', 'drinks', 'extras'];
export const CATEGORIES = ['burgers', ...SIMPLE_CATEGORIES];
export const DEFAULT_STATS = { queso: 3, bacon: 0, crunch: 3 };

/** Precio en pesos enteros. Vacío, negativo o inválido = 99999. */
export function cleanPrice(value) {
  if (value === '' || value == null) return MISSING_PRICE;
  const n = typeof value === 'number' ? value : Number(String(value).replace(/[$.\s]/g, '').replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return MISSING_PRICE;
  return Math.round(n);
}

/** % de recargo. Vacío o inválido = 0 %. */
export function cleanPercent(value) {
  if (value === '' || value == null) return 0;
  const n = typeof value === 'number' ? value : Number(String(value).replace('%', '').replace(',', '.').trim());
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100) / 100;
}

function cleanText(value, fallback = '') {
  return typeof value === 'string' ? value.trim().slice(0, 120) : fallback;
}

function cleanImage(value) {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Stock: vacío = sin límite (null); si no, unidades enteras >= 0. */
export function cleanStock(value) {
  if (value === '' || value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

function withStock(out, item) {
  const stock = cleanStock(item.stock);
  if (stock == null) return out;
  return { ...out, stock, stockSetAt: typeof item.stockSetAt === 'string' ? item.stockSetAt : '' };
}

function cleanColor(value) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : '#ff3fa4';
}

function cleanStats(stats) {
  const out = {};
  for (const key of Object.keys(DEFAULT_STATS)) {
    const v = Number(stats?.[key]);
    out[key] = Number.isFinite(v) ? Math.max(0, Math.min(5, Math.round(v))) : DEFAULT_STATS[key];
  }
  return out;
}

export function cleanBurger(b) {
  const base = {
    id: cleanText(b.id),
    name: cleanText(b.name, 'Sin nombre') || 'Sin nombre',
    tagline: cleanText(b.tagline),
    color: cleanColor(b.color),
    stats: cleanStats(b.stats),
    image: cleanImage(b.image),
    available: b.available !== false,
  };
  // Precio único (como los nuggets): sin simple / doble / triple.
  if (b.price != null && b.basePrice == null) return withStock({ ...base, price: cleanPrice(b.price) }, b);
  return withStock(
    {
      ...base,
      basePrice: cleanPrice(b.basePrice),
      upcharge: { doble: cleanPercent(b.upcharge?.doble), triple: cleanPercent(b.upcharge?.triple) },
    },
    b,
  );
}

export function cleanSimple(item, noneId) {
  if (item.id === noneId) return { id: noneId, name: cleanText(item.name) || 'Ninguno', price: 0, image: null, available: true };
  return withStock(
    {
      id: cleanText(item.id),
      name: cleanText(item.name, 'Sin nombre') || 'Sin nombre',
      price: cleanPrice(item.price),
      image: cleanImage(item.image),
      available: item.available !== false,
    },
    item,
  );
}

function uniqueIds(items) {
  const seen = new Set();
  return items.map((item) => {
    let id = item.id || slugify(item.name) || 'item';
    let candidate = id;
    for (let n = 2; seen.has(candidate); n++) candidate = `${id}-${n}`;
    seen.add(candidate);
    return candidate === item.id ? item : { ...item, id: candidate };
  });
}

/**
 * Deja un menú listo para el kiosco: precios faltantes en 99999, ids únicos y
 * siempre la opción "Ninguno" / "Ninguna" al final. Si falta una categoría
 * entera se toma de `fallback`.
 */
export function normalizeMenu(data, fallback) {
  const src = data && typeof data === 'object' ? data : {};
  const pick = (key) => (Array.isArray(src[key]) && src[key].length > 0 ? src[key] : fallback[key]);

  const burgers = uniqueIds(pick('burgers').filter(Boolean).map(cleanBurger));

  const simple = (key) => {
    const noneId = NONE_IDS[key];
    // Extras: no hay opción "ninguno" (se termina con LISTO).
    if (!noneId) {
      const items = Array.isArray(src[key]) ? src[key] : fallback[key];
      return uniqueIds(items.filter(Boolean).map((i) => cleanSimple(i, null)));
    }
    const fromFallback = fallback[key].find((i) => i.id === noneId) ?? { id: noneId };
    const items = pick(key).filter(Boolean).map((i) => cleanSimple(i, noneId));
    const none = items.find((i) => i.id === noneId) ?? cleanSimple(fromFallback, noneId);
    const rest = uniqueIds(items.filter((i) => i.id !== noneId)).map((i) => (i.id === noneId ? { ...i, id: `${noneId}-2` } : i));
    return [...rest, none];
  };

  return { burgers, ...Object.fromEntries(SIMPLE_CATEGORIES.map((key) => [key, simple(key)])) };
}

export function slugify(name) {
  return String(name ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

/**
 * Texto completo de `menu-datos.js`. `settings.orderReset` (fecha) le avisa a
 * los kioscos que reinicien la numeración de pedidos.
 */
export function serializeMenu(menu, savedAt = new Date().toISOString(), settings = {}) {
  const data = { version: 1, savedAt, orderReset: settings.orderReset ?? null, music: cleanMusic(settings.music), ...menu };
  // Bloqueo a distancia (ver remote-lock.js). Solo se escribe si está cargado.
  const remoteLock = cleanRemoteLock(settings.remoteLock);
  if (remoteLock) data.remoteLock = remoteLock;
  return (
    '// Menú del kiosco FATBOY. Lo escribe dashboard.html: no hace falta editarlo a mano.\n' +
    `window.${MENU_GLOBAL} = ${JSON.stringify(data, null, 1)};\n`
  );
}

/** Lee el texto de `menu-datos.js`. Devuelve null si no se puede leer. */
export function parseMenuFile(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

/** Huella del contenido, para saber si el menú cambió (sin la fecha). */
export function menuFingerprint(menu) {
  return JSON.stringify(CATEGORIES.map((key) => menu[key]));
}

/** Ajustes guardados junto al menú. */
export function readSettings(data) {
  return {
    orderReset: typeof data?.orderReset === 'string' ? data.orderReset : null,
    music: cleanMusic(data?.music),
    remoteLock: cleanRemoteLock(data?.remoteLock),
  };
}
