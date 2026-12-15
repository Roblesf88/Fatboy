// Bloqueo a distancia de una sucursal.
//
// El dueño tiene una planilla de Google con una fila por sucursal:
//
//   SUCURSAL | BLOQUEADA | MENSAJE
//   CENTRO   |    ☐      |
//   PARQUE   |    ☑      | Llamar a Fabián
//   TODAS    |    ☐      |
//
// Cada PC sabe qué sucursal es (lo carga el dueño en el dashboard, con su PIN
// maestro) y revisa la planilla cada minuto. Si su fila (o TODAS) está
// tildada, el dashboard y los kioscos de esa sucursal se traban. Desde el
// celular, con la app de Google Sheets, se tilda o destilda la casilla.
//
// La planilla se lee con la "Visualization API" de Google, cargándola como
// <script> (así funciona abriendo el .html con doble clic, sin servidor).
// Tiene que estar compartida como "Cualquier persona con el enlace: lector".
//
// Si no hay internet, cada PC se queda con el último estado que vio: cortar
// el cable no destraba nada.
//
// PC autorizada: el PIN maestro vive solo en el script de la planilla
// (planilla/ventas.gs), nunca en la carpeta del kiosco. Cada dashboard pide
// alta con ese PIN y recibe una llave secreta que guarda en el navegador de
// esa PC. Una carpeta copiada a otra PC no trae la llave: su dashboard se
// traba hasta que el dueño ponga el PIN maestro, y al hacerlo la PC anterior
// queda afuera (una sola PC por sucursal).

export const LOCK_CHECK_MS = 60_000;
export const LOCK_TIMEOUT_MS = 15_000;
export const LOCK_ALL = 'TODAS';
const LOCK_CONFIG_KEY = 'fatboy.bloqueo.config';
const LOCK_STATE_KEY = 'fatboy.bloqueo.estado';

/** Nombre de sucursal comparable: sin acentos, mayúsculas, espacios simples. */
export function lockPlaceKey(name) {
  return String(name ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
}

/** Saca el id (y la pestaña) del link de la planilla. */
export function parseSheetLink(link) {
  const text = String(link ?? '').trim();
  const m = text.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/) || text.match(/^([a-zA-Z0-9_-]{30,})$/);
  if (!m) return null;
  const gid = text.match(/[#&?]gid=(\d+)/);
  return { sheet: m[1], gid: gid ? gid[1] : '' };
}

/**
 * Ajustes del bloqueo guardados en menu-datos.js. `null` = el archivo no dice
 * nada (se usa el último conocido); `{ place: '' }` = desactivado a propósito.
 */
export function cleanRemoteLock(value) {
  if (!value || typeof value !== 'object') return null;
  const sheet = typeof value.sheet === 'string' && /^[a-zA-Z0-9_-]{20,}$/.test(value.sheet) ? value.sheet : '';
  const gid = typeof value.gid === 'string' && /^\d*$/.test(value.gid) ? value.gid : '';
  const salesUrl = cleanSalesUrl(value.salesUrl);
  const place = sheet || salesUrl ? lockPlaceKey(value.place) : '';
  // El PIN maestro ya no viaja en la carpeta (ver arriba).
  return { sheet: place ? sheet : '', gid: place ? gid : '', place, salesUrl: place ? salesUrl : '' };
}

export function remoteLockActive(cfg) {
  return Boolean(cfg?.sheet && cfg?.place);
}

// ---------- ventas del mes a la planilla ----------
// El dueño pega en la planilla el script de planilla/ventas.gs y lo publica
// como "aplicación web". El dashboard le manda cada hora el acumulado de
// ventas brutas del mes (lo mismo que muestra la pestaña Ventas) y el script
// lo anota en la fila de la sucursal, debajo del mes.

export const SALES_REPORT_MS = 60 * 60_000;
const SALES_SENT_KEY = 'fatboy.ventas.enviadas';

/** Link del script publicado (https://script.google.com/macros/s/…/exec). */
export function cleanSalesUrl(value) {
  const text = String(value ?? '').trim();
  return /^https:\/\/script\.google\.com\/(a\/[\w.-]+\/)?macros\/s\/[\w-]{20,}\/exec$/.test(text) ? text : '';
}

export function salesReportActive(cfg) {
  return Boolean(cfg?.salesUrl && cfg?.place);
}

function monthOf(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * "2026-12:150000" con el total bruto del mes (pedidos con `at` y `total`).
 * Los primeros 3 días del mes manda también el mes anterior, para que quede
 * cerrado con las ventas del último día.
 */
export function salesPayload(orders, now = new Date()) {
  const months = [monthOf(now)];
  if (now.getDate() <= 3) months.push(monthOf(new Date(now.getFullYear(), now.getMonth() - 1, 1)));
  const totals = Object.fromEntries(months.map((m) => [m, 0]));
  for (const o of orders) {
    const m = monthOf(new Date(o.at));
    if (m in totals) totals[m] += Number(o.total) || 0;
  }
  return months.map((m) => `${m}:${Math.round(totals[m])}`).join(',');
}

export function scriptUrl(url, params, callback, now = Date.now()) {
  const query = Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return `${url}?${query}&callback=${callback}&t=${now}`;
}

/** Llama al script de la planilla (como <script>, sin servidor). Devuelve su respuesta. */
export function callScript(url, params, timeoutMs = 30_000) {
  return new Promise((resolve, reject) => {
    const name = `__fatboyScript${++lockCallbacks}`;
    const script = document.createElement('script');
    let done = false;
    let timer = null;
    const finish = (fn, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      delete window[name];
      script.remove();
      fn(value);
    };
    window[name] = (res) => finish(resolve, res && typeof res === 'object' ? res : { ok: false });
    script.onerror = () => finish(reject, new Error('No se pudo llegar al script de la planilla.'));
    script.onload = () => {
      if (done) return;
      clearTimeout(timer);
      timer = setTimeout(() => finish(reject, new Error('El script no respondió. ¿Está publicado con acceso "Cualquier persona" y con la versión nueva?')), 1500);
    };
    timer = setTimeout(() => finish(reject, new Error('El script tardó demasiado.')), timeoutMs);
    script.src = scriptUrl(url, params, name);
    document.head.appendChild(script);
  });
}

/** Pide alta de esta PC con el PIN maestro. Devuelve { ok, llave, error, motivo }. */
export function registerDevice(cfg, pin) {
  return callScript(cfg.salesUrl, { accion: 'alta', sucursal: cfg.place, pin });
}

/** Manda las ventas con la llave de esta PC. Devuelve { ok, error, motivo }. */
export function sendSalesReport(cfg, key, payload) {
  return callScript(cfg.salesUrl, { accion: 'ventas', sucursal: cfg.place, llave: key, ventas: payload });
}

// Alta de esta PC: { place, url, key, master (hash local, para destrabar sin internet), at }.
const OWNER_AUTH_KEY = 'fatboy.dueno.alta';

export function storedOwnerAuth() {
  const a = readStored(OWNER_AUTH_KEY);
  return a && typeof a === 'object' && typeof a.key === 'string' && a.key ? a : null;
}

export function storeOwnerAuth(auth) {
  if (auth) writeStored(OWNER_AUTH_KEY, auth);
  else {
    try {
      localStorage.removeItem(OWNER_AUTH_KEY);
    } catch {}
  }
}

/** ¿Esta PC tiene alta para la sucursal que dice la carpeta? */
export function deviceAuthorized(cfg, auth) {
  // Sin sucursal o sin script (ajustes viejos, solo bloqueo) no hay a quién pedir alta.
  if (!cfg?.place || !cfg.salesUrl) return true;
  return Boolean(auth?.key && auth.place === cfg.place && auth.url === cfg.salesUrl);
}

/** Último envío: { at, ok, error, payload }. */
export function storedSalesSent() {
  const s = readStored(SALES_SENT_KEY);
  return s && typeof s === 'object' ? s : {};
}

export function storeSalesSent(value) {
  writeStored(SALES_SENT_KEY, value);
}

/** Dirección de la planilla para leerla como <script>. */
export function lockSheetUrl(cfg, callback, now = Date.now()) {
  const gid = cfg.gid ? `&gid=${cfg.gid}` : '';
  return `https://docs.google.com/spreadsheets/d/${cfg.sheet}/gviz/tq?tqx=out:json;responseHandler:${callback}&headers=1${gid}&t=${now}`;
}

function cellText(cell) {
  if (!cell) return '';
  if (typeof cell.v === 'string') return cell.v;
  if (cell.v == null) return typeof cell.f === 'string' ? cell.f : '';
  return String(cell.v);
}

function isTicked(cell) {
  if (!cell) return false;
  if (cell.v === true || cell.v === 1) return true;
  return ['SI', 'S', 'X', 'TRUE', 'VERDADERO', '1', 'BLOQUEADA', 'BLOQUEADO', 'BLOQUEAR'].includes(lockPlaceKey(cellText(cell)));
}

/**
 * Lee la tabla que devuelve Google y dice si `place` está bloqueada.
 * `found` = false si la sucursal no tiene fila (ni hay TODAS tildada).
 */
export function lockFromTable(table, place) {
  const key = lockPlaceKey(place);
  let found = false;
  let locked = false;
  let message = '';
  for (const row of table?.rows ?? []) {
    const cells = row?.c ?? [];
    const name = lockPlaceKey(cellText(cells[0]));
    if (!name || (name !== key && name !== LOCK_ALL && name !== 'TODOS')) continue;
    if (name === key) found = true;
    if (isTicked(cells[1])) {
      locked = true;
      message = message || cellText(cells[2]).trim().slice(0, 140);
    }
  }
  return { locked, message, found: found || locked };
}

/** Explica en criollo por qué Google no dejó leer la planilla. */
export function lockSheetError(response) {
  const err = response?.errors?.[0] ?? {};
  const reason = String(err.reason ?? '');
  if (/access_denied|not_authenticated|forbidden|unauthorized|permission/i.test(reason)) {
    return 'Google no deja leer la planilla porque no está compartida. En la planilla: Compartir → Acceso general → "Cualquier persona con el enlace" → Lector.';
  }
  const detail = String(err.detailed_message || err.message || reason || '').replace(/<[^>]*>/g, '').trim().slice(0, 160);
  return `Google no dejó leer la planilla${detail ? ` (${detail})` : ''}. Revisá que esté compartida con "Cualquier persona con el enlace" como Lector.`;
}

/** Pide la planilla a Google (como <script>, sin servidor). */
let lockCallbacks = 0;
export function fetchLockTable(cfg, timeoutMs = LOCK_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const name = `__fatboyBloqueo${++lockCallbacks}`;
    const script = document.createElement('script');
    let timer = null;
    let done = false;
    const finish = (fn, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      delete window[name];
      script.remove();
      fn(value);
    };
    window[name] = (response) => {
      if (response?.status === 'error') return finish(reject, new Error(lockSheetError(response)));
      finish(resolve, response?.table ?? { rows: [] });
    };
    script.onerror = () => finish(reject, new Error('Sin conexión con Google.'));
    // Si la planilla no está compartida, Google devuelve una página de login
    // y la respuesta nunca llega.
    script.onload = () => {
      if (done) return;
      clearTimeout(timer);
      timer = setTimeout(() => finish(reject, new Error('No se pudo leer la planilla. ¿Está compartida con "Cualquier persona con el enlace"?')), 1500);
    };
    timer = setTimeout(() => finish(reject, new Error('Google tardó demasiado.')), timeoutMs);
    script.src = lockSheetUrl(cfg, name);
    document.head.appendChild(script);
  });
}

/** PIN maestro del dueño (distinto del PIN del encargado). */
export async function hashMasterPin(pin) {
  const bytes = new TextEncoder().encode(`fatboy-dueno:${pin}`);
  if (globalThis.crypto?.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 0;
  for (const b of bytes) h = (h * 31 + b) | 0;
  return `x${h}`;
}

function readStored(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

function writeStored(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

/** Últimos ajustes conocidos en esta PC. */
export function storedLockConfig() {
  return cleanRemoteLock(readStored(LOCK_CONFIG_KEY));
}

export function storeLockConfig(cfg) {
  if (cfg) writeStored(LOCK_CONFIG_KEY, cfg);
}

/**
 * Último estado conocido: { place, locked, message, found, checkedAt, error,
 * override }. `override` = el dueño lo destrabó acá con el PIN maestro
 * mientras la planilla seguía tildada; vale hasta que la planilla se destilde.
 */
export function storedLockState() {
  const s = readStored(LOCK_STATE_KEY);
  return s && typeof s === 'object' ? s : { locked: false };
}

export function storeLockState(state) {
  writeStored(LOCK_STATE_KEY, state);
}

/** Nuevo estado a partir de lo leído (o del error al leer). */
export function nextLockState(prev, cfg, result, now = Date.now()) {
  const samePlace = prev?.place === cfg.place;
  if (result.error) {
    // Sin conexión: se queda como estaba.
    return { ...(samePlace ? prev : { locked: false }), place: cfg.place, error: result.error, errorAt: now };
  }
  return {
    place: cfg.place,
    locked: result.locked,
    message: result.message,
    found: result.found,
    checkedAt: now,
    error: '',
    override: result.locked && samePlace ? Boolean(prev.override) : false,
  };
}

/** ¿Hay que trabar esta PC? */
export function isLockedNow(state) {
  return Boolean(state?.locked && !state.override);
}

/** Revisa la planilla una vez y guarda el resultado. */
export async function checkRemoteLock(cfg) {
  const prev = storedLockState();
  if (!remoteLockActive(cfg)) {
    const off = { locked: false };
    storeLockState(off);
    return off;
  }
  let result;
  try {
    result = lockFromTable(await fetchLockTable(cfg), cfg.place);
  } catch (err) {
    result = { error: err?.message ?? String(err) };
  }
  const next = nextLockState(prev, cfg, result);
  storeLockState(next);
  return next;
}
