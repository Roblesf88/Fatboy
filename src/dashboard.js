// Dashboard de administración del kiosco FATBOY.
//
// Abre con doble clic (dashboard.html) directo en los pedidos, sin PIN: ahí se
// marcan o cancelan pedidos y se pausan artículos (con registro de horas, ver
// pauses.js). Con el PIN se editan precios, stock, fotos y todo lo demás.
// Cada cambio se guarda solo en `menu-datos.js`, en la carpeta del kiosco, y
// los dos kioscos lo toman en unos segundos.
//
// Para escribir en esa carpeta usa la "File System Access API" de Chrome: la
// primera vez hay que elegir la carpeta y darle permiso de edición.

import { MENU, MISSING_PRICE } from './menu.js';
import { MENU_FILE, NONE_IDS, normalizeMenu, serializeMenu, parseMenuFile, readSettings, cleanPrice, cleanPercent, cleanStock, slugify, DEFAULT_STATS } from './menu-store.js';
import { KIOSK_LETTERS, salesFile, parseSalesFile, stockLeft } from './stock.js';
import { DEFAULT_MUSIC, cleanMusic } from './music.js';
import { ORDERS_FILE_RE, parseOrdersFile, summarize, dayKey, monthKey } from './sales.js';
import { burgerPrice, formatPrice } from './kiosk.js';
import { burgerSvg, logoSvg } from './burger-art.js';
import { pickSharedFolder } from './folder-access.js';
import {
  LOCK_CHECK_MS,
  parseSheetLink,
  lockPlaceKey,
  remoteLockActive,
  storedLockConfig,
  storeLockConfig,
  storedLockState,
  storeLockState,
  isLockedNow,
  checkRemoteLock,
  hashMasterPin,
  cleanSalesUrl,
  salesReportActive,
  salesPayload,
  sendSalesReport,
  registerDevice,
  storedOwnerAuth,
  storeOwnerAuth,
  deviceAuthorized,
  storedSalesSent,
  storeSalesSent,
  SALES_REPORT_MS,
} from './remote-lock.js';
import { PICKUP_FILE, PICKUP_WINDOW_MS, READY, DELIVERED, REMOVED, emptyPickup, parsePickupFile, serializePickup, setPickupState, pickupBoard, orderSummary, minutesSince } from './pickup.js';
import { STORE_FILE, nextTime, parseStore, storeIsOpen } from './store-hours.js';
import { PAUSES_FILE, parsePausesFile, serializePauses, syncPauses, openPause, sortedPauses, pauseDuration } from './pauses.js';

const root = document.getElementById('app');
const PIN_KEY = 'fatboy.dashboard.pin';
const LOCK_AFTER_MS = 5 * 60_000;
const PIN_IDLE_MS = 60_000; // pantalla del PIN sin usar: vuelve a los pedidos
const SAVE_DELAY_MS = 700;
const PHOTO_MAX_PX = 600;
const PALETTE = ['#ff3fa4', '#3fd8ff', '#ffb400', '#ffe14f', '#ff6a2b', '#7cff4f', '#b44dff', '#2bffb4', '#ff9f2b'];
const TABS = [
  { id: 'burgers', name: 'Burgers', add: 'Agregar burger', newName: 'Nueva burger' },
  { id: 'sides', name: 'Acompañamientos', add: 'Agregar acompañamiento', newName: 'Nuevo acompañamiento' },
  { id: 'sauces', name: 'Salsas', add: 'Agregar salsa', newName: 'Nueva salsa' },
  { id: 'drinks', name: 'Bebidas', add: 'Agregar bebida', newName: 'Nueva bebida' },
  { id: 'extras', name: 'Extras', add: 'Agregar extra', newName: 'Nuevo extra' },
];
const ALL_CATEGORIES = TABS.map((t) => t.id);
const canUseFolder = typeof window.showDirectoryPicker === 'function';
// Logo de Organización Robles (encabezado del dashboard).
const ORG_LOGO_SRC = 'assets/organizacion-robles.webp';

const ui = {
  screen: 'folder', // orders (sin PIN) | pin | create-pin | folder | editor | remote-setup
  admin: false, // entró con el PIN
  staffTab: 'pedidos', // pestaña de la pantalla sin PIN: pedidos | productos
  pinDraft: null, // primer ingreso al crear un PIN
  pinError: '',
  tab: 'burgers',
  menu: normalizeMenu(MENU, MENU),
  dir: null, // carpeta del kiosco
  dirName: '',
  needsPermission: false,
  folderWarning: '',
  saveState: 'idle', // idle | pending | saving | saved | error | download
  saveError: '',
  savedAt: null,
  lastActivity: Date.now(),
  music: { ...DEFAULT_MUSIC }, // música de fondo de los kioscos
  orderReset: null, // fecha del último "reiniciar numeración"
  sales: {}, // ventas con stock de cada kiosco: { A: {sold}, B: {sold} }
  notice: '',
  orders: [], // pedidos de todos los kioscos (pedidos-X-AAAA-MM.json)
  salesMonth: monthKey(new Date()), // mes que muestra el calendario
  salesFrom: dayKey(new Date()),
  salesTo: dayKey(new Date()),
  liveOrders: [], // pedidos recientes, para la pestaña Pedidos
  pickup: emptyPickup(), // retiros.json: qué pedido está listo o entregado
  pickupChanges: 0, // cambios hechos acá (para no pisarlos con una lectura vieja)
  pickupError: '',
  store: parseStore(''), // tienda.json: tienda online abierta hasta…
  storeError: '',
  pauses: [], // pausas.json: a qué hora se pausó y volvió cada artículo
  pauseError: '',
  knownWaiting: null, // pedidos en espera ya vistos (para el aviso de pedido nuevo)
  remoteLock: storedLockConfig(), // bloqueo a distancia: { sheet, gid, place, salesUrl }
  auth: storedOwnerAuth(), // alta de esta PC: { place, url, key, master, at }
  lockState: storedLockState(),
  lockError: '', // error en la pantalla de bloqueo
  setupError: '', // error en el panel BLOQUEO A DISTANCIA
  setupInfo: '',
  setupBack: 'editor',
};

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------- PIN ----------

async function hashPin(pin) {
  const bytes = new TextEncoder().encode(`fatboy:${pin}`);
  if (crypto?.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 0;
  for (const b of bytes) h = (h * 31 + b) | 0;
  return `x${h}`;
}

function storedPin() {
  try {
    return localStorage.getItem(PIN_KEY);
  } catch {
    return null;
  }
}

async function submitPin(pin) {
  if (!/^\d{4,8}$/.test(pin)) {
    ui.pinError = 'El PIN tiene que ser de 4 a 8 números.';
    return render();
  }
  if (ui.screen === 'create-pin') {
    if (ui.pinDraft == null) {
      ui.pinDraft = pin;
      ui.pinError = '';
      return render();
    }
    if (ui.pinDraft !== pin) {
      ui.pinDraft = null;
      ui.pinError = 'Los PIN no coinciden. Probá de nuevo.';
      return render();
    }
    localStorage.setItem(PIN_KEY, await hashPin(pin));
    ui.pinDraft = null;
    ui.pinError = '';
    return unlock();
  }
  const owner = await localMasterOk(pin);
  if (!owner && (await hashPin(pin)) !== storedPin()) {
    ui.pinError = 'PIN incorrecto.';
    return render();
  }
  ui.pinError = '';
  return unlock();
}

const homeScreen = () => (ui.admin ? 'editor' : 'orders');

/** Sale de la parte con PIN y vuelve a los pedidos. */
function lock() {
  if (ui.saveState === 'pending') saveNow();
  ui.admin = false;
  ui.pinDraft = null;
  ui.pinError = '';
  if (canUseFolder && (!ui.dir || ui.needsPermission)) return connectFolder();
  ui.screen = 'orders';
  render();
}

function askPin() {
  ui.lastActivity = Date.now();
  ui.screen = storedPin() ? 'pin' : 'create-pin';
  ui.pinDraft = null;
  ui.pinError = '';
  render();
}

function unlock() {
  ui.lastActivity = Date.now();
  ui.admin = true;
  return connectFolder();
}

/** Abre la carpeta ya elegida (o la pide) y sigue a los pedidos o al editor. */
async function connectFolder() {
  if (!canUseFolder) {
    ui.screen = homeScreen();
    return render();
  }
  ui.screen = 'folder';
  render();
  const dir = await loadDirHandle();
  if (dir) {
    ui.dir = dir;
    ui.dirName = dir.name;
    const perm = await dir.queryPermission({ mode: 'readwrite' });
    if (perm === 'granted') return openFolder();
    ui.needsPermission = true;
  }
  render();
}

// ---------- carpeta del kiosco (IndexedDB guarda cuál es) ----------

function idb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('fatboy-dashboard', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbDo(mode, fn) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv', mode);
    const req = fn(tx.objectStore('kv'));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
  });
}

async function loadDirHandle() {
  try {
    return (await idbDo('readonly', (s) => s.get('dir'))) ?? null;
  } catch {
    return null;
  }
}

async function saveDirHandle(dir) {
  try {
    await idbDo('readwrite', (s) => s.put(dir, 'dir'));
  } catch {}
}

async function pickFolder() {
  const picked = await pickSharedFolder();
  if (!picked.dir) {
    ui.folderWarning = picked.message;
    return render();
  }
  const dir = picked.dir;
  ui.dir = dir;
  ui.dirName = dir.name;
  await saveDirHandle(dir);
  if (!picked.granted) {
    // Chrome todavía no dio permiso para editar: se pide con PERMITIR ACCESO.
    ui.needsPermission = true;
    ui.folderWarning = '';
    return render();
  }
  await openFolder();
}

async function grantPermission() {
  try {
    if ((await ui.dir.requestPermission({ mode: 'readwrite' })) === 'granted') return openFolder();
  } catch {}
  ui.folderWarning = 'Chrome no dio permiso. Probá de nuevo o elegí la carpeta otra vez.';
  render();
}

async function fileExists(dir, name) {
  try {
    await dir.getFileHandle(name);
    return true;
  } catch {
    return false;
  }
}

async function openFolder() {
  await saving;
  ui.needsPermission = false;
  ui.folderWarning = '';
  const dir = ui.dir;
  const hasKiosk = (await fileExists(dir, 'kiosco.html')) || (await fileExists(dir, 'kiosco2.html'));
  if (!hasKiosk) {
    ui.folderWarning = `En la carpeta "${dir.name}" no está kiosco.html. Elegí la carpeta donde están kiosco.html y kiosco2.html.`;
    ui.screen = 'folder';
    return render();
  }
  await readPauses();
  try {
    const file = await (await dir.getFileHandle(MENU_FILE)).getFile();
    const data = parseMenuFile(await file.text());
    ui.menu = normalizeMenu(data, MENU);
    ui.orderReset = readSettings(data).orderReset;
    ui.music = readSettings(data).music;
    const lock = readSettings(data).remoteLock;
    if (lock) {
      ui.remoteLock = lock;
      storeLockConfig(lock);
      // Carpeta de una sucursal en una PC sin alta (por ejemplo, copiada): se traba.
      showRemoteLock();
    } else if (ui.remoteLock) {
      // El archivo no lo tiene (copia vieja o borrado a mano): se vuelve a escribir.
      scheduleSave();
    }
    ui.savedAt = data?.savedAt ? new Date(data.savedAt) : null;
    ui.saveState = 'saved';
  } catch {
    // Primera vez: arranca con el menú de fábrica y lo guarda.
    ui.menu = normalizeMenu(MENU, MENU);
    ui.screen = homeScreen();
    render();
    return saveNow();
  }
  // Lo que ya estaba pausado y no figura en el registro: no se sabe desde cuándo.
  await updatePauses(null);
  await readSales();
  await readPickup();
  ui.screen = homeScreen();
  render();
}

// Lee las ventas-X.js para mostrar cuánto stock queda.
async function readSales() {
  if (!ui.dir) return;
  for (const letter of KIOSK_LETTERS) {
    try {
      const file = await (await ui.dir.getFileHandle(salesFile(letter))).getFile();
      const sales = parseSalesFile(await file.text());
      if (sales) ui.sales[letter] = sales;
    } catch {}
  }
}

function leftFor(cat, item) {
  return stockLeft(ui.sales, cat, item);
}

function leftText(cat, item) {
  const left = leftFor(cat, item);
  if (left == null) return 'Vacío = sin límite';
  if (left === 0) return 'AGOTADO: se pausó solo';
  return `Quedan ${left}`;
}

setInterval(async () => {
  if (ui.screen === 'orders' && ui.staffTab === 'productos' && ui.dir) {
    await readSales();
    return renderStaffProductsNow();
  }
  if (ui.screen !== 'editor' || !ui.dir) return;
  if (ui.tab === 'pausas') return renderPauseLogNow();
  if (ui.tab === 'ventas') {
    const before = ui.orders.length;
    await readOrders();
    // No redibuja mientras se elige una fecha.
    if (ui.orders.length !== before && !root.contains(document.activeElement?.closest?.('[data-sales]'))) renderEditor();
    return;
  }
  await readSales();
  for (const card of root.querySelectorAll('[data-idx]')) {
    const item = list()[Number(card.dataset.idx)];
    const out = card.querySelector('[data-left]');
    if (!item || !out) continue;
    out.textContent = leftText(ui.tab, item);
    out.classList.toggle('zero', leftFor(ui.tab, item) === 0);
    card.classList.toggle('is-paused', item.available === false || leftFor(ui.tab, item) === 0);
  }
  renderStatus();
}, 10_000);

function resetNumbering() {
  if (!window.confirm('¿Reiniciar la numeración de pedidos? El próximo pedido de cada kiosco va a ser A001 / B001 / C001.')) return;
  ui.orderReset = new Date().toISOString();
  ui.notice = 'Numeración reiniciada: el próximo pedido de cada kiosco sale A001 / B001 / C001.';
  renderEditor();
  if (canUseFolder) saveNow();
  else scheduleSave();
}

// ---------- guardar ----------

let saveTimer = null;
function scheduleSave() {
  ui.saveState = canUseFolder ? 'pending' : 'download';
  renderStatus();
  if (!canUseFolder) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, SAVE_DELAY_MS);
}

let saving = Promise.resolve();
function saveNow() {
  clearTimeout(saveTimer);
  saving = saving.then(async () => {
    if (!ui.dir) return;
    ui.saveState = 'saving';
    renderStatus();
    try {
      const menu = normalizeMenu(ui.menu, MENU);
      const handle = await ui.dir.getFileHandle(MENU_FILE, { create: true });
      // createWritable escribe en un temporal y lo reemplaza al cerrar, así el
      // kiosco nunca lee un archivo a medias.
      const out = await handle.createWritable();
      await out.write(serializeMenu(menu, undefined, { orderReset: ui.orderReset, music: ui.music, remoteLock: ui.remoteLock }));
      await out.close();
      ui.savedAt = new Date();
      ui.saveState = 'saved';
      await updatePauses(ui.savedAt);
    } catch (err) {
      ui.saveState = 'error';
      ui.saveError = err?.message ?? String(err);
    }
    renderStatus();
  });
  return saving;
}

function downloadCopy() {
  const blob = new Blob([serializeMenu(normalizeMenu(ui.menu, MENU), undefined, { orderReset: ui.orderReset, music: ui.music, remoteLock: ui.remoteLock })], { type: 'text/javascript' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = MENU_FILE;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  if (!canUseFolder) {
    ui.saveState = 'saved';
    ui.savedAt = new Date();
    renderStatus();
  }
}

async function loadFromFile(file) {
  const data = parseMenuFile(await file.text());
  if (!data) return window.alert('Ese archivo no es un menu-datos.js válido.');
  ui.menu = normalizeMenu(data, MENU);
  ui.orderReset = readSettings(data).orderReset;
  ui.music = readSettings(data).music;
  renderEditor();
  scheduleSave();
}

// ---------- fotos ----------

async function photoToDataUrl(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, PHOTO_MAX_PX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  // WebP conserva la transparencia (fotos recortadas) y pesa poco.
  return canvas.toDataURL('image/webp', 0.85);
}

// ---------- edición ----------

function list(cat = ui.tab) {
  return ui.menu[cat];
}

function isNone(cat, item) {
  return item.id === NONE_IDS[cat];
}

function newId(cat, name) {
  const base = slugify(name) || 'item';
  const used = new Set(list(cat).map((i) => i.id));
  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
  return id;
}

function addItem() {
  const tab = TABS.find((t) => t.id === ui.tab);
  const cat = ui.tab;
  const id = newId(cat, `${tab.newName}-${Date.now().toString(36)}`);
  const item =
    cat === 'burgers'
      ? {
          id,
          name: tab.newName,
          tagline: '',
          color: PALETTE[list(cat).length % PALETTE.length],
          stats: { ...DEFAULT_STATS },
          basePrice: MISSING_PRICE,
          upcharge: { doble: 0, triple: 0 },
          image: null,
          available: true,
        }
      : { id, name: tab.newName, price: MISSING_PRICE, image: null, available: true };
  // Antes de "Ninguno", que siempre va al final.
  const items = list(cat);
  const at = items.length > 0 && isNone(cat, items.at(-1)) ? items.length - 1 : items.length;
  items.splice(at, 0, item);
  renderEditor();
  scheduleSave();
  const input = root.querySelector(`[data-idx="${at}"] input[data-field="name"]`);
  input?.scrollIntoView({ block: 'center' });
  input?.select();
}

function setField(item, field, value) {
  switch (field) {
    case 'name':
    case 'tagline':
      item[field] = value;
      break;
    case 'price':
    case 'basePrice':
      item[field] = cleanPrice(value);
      break;
    case 'doble':
    case 'triple':
      item.upcharge = { ...item.upcharge, [field]: cleanPercent(value) };
      break;
    case 'color':
      item.color = value;
      break;
    case 'stock': {
      // Cargar stock arranca la cuenta de ventas de cero.
      const stock = cleanStock(value);
      if (stock == null) {
        delete item.stock;
        delete item.stockSetAt;
      } else {
        item.stock = stock;
        item.stockSetAt = new Date().toISOString();
      }
      break;
    }
    default:
      if (field.startsWith('stat-')) item.stats = { ...item.stats, [field.slice(5)]: Number(value) };
  }
}

function setPricing(item, mode) {
  if (mode === 'unica' && item.price == null) {
    item.price = item.basePrice ?? MISSING_PRICE;
    delete item.basePrice;
    delete item.upcharge;
  } else if (mode === 'tamanos' && item.price != null) {
    item.basePrice = item.price;
    item.upcharge = { doble: 0, triple: 0 };
    delete item.price;
  }
}

// ---------- pantallas ----------

function render() {
  root.dataset.screen = ui.screen;
  if (ui.screen === 'pin' || ui.screen === 'create-pin') return renderPin();
  if (ui.screen === 'folder') return renderFolder();
  if (ui.screen === 'orders') return renderStaff();
  if (ui.screen === 'remote-setup') return renderRemoteSetup();
  renderEditor();
}

function renderPin() {
  const creating = ui.screen === 'create-pin';
  const title = creating ? (ui.pinDraft == null ? 'CREÁ UN PIN' : 'REPETÍ EL PIN') : 'INGRESÁ EL PIN';
  const help = creating
    ? 'Es la primera vez que se abre el dashboard en esta PC. Elegí un PIN de 4 a 8 números. Los pedidos y las pausas se usan sin PIN; precios, stock y todo lo demás lo van a pedir.'
    : 'Para cambiar precios, stock y todo lo demás.';
  root.innerHTML = `
    <section class="center-card">
      <div class="logo">${logoSvg(180)}</div>
      <h1>${title}</h1>
      <p class="muted">${esc(help)}</p>
      <form id="pin-form" autocomplete="off">
        <input id="pin" class="pin-input" type="password" inputmode="numeric" maxlength="8" autofocus aria-label="PIN">
        <button class="btn primary" type="submit">${creating ? 'CONTINUAR' : 'ENTRAR'}</button>
      </form>
      ${ui.pinError ? `<p class="error">${esc(ui.pinError)}</p>` : ''}
      ${storedPin() ? '<button class="btn ghost" data-action="lock">◀ VOLVER A PEDIDOS</button>' : ''}
    </section>`;
  root.querySelector('#pin').focus();
}

function renderFolder() {
  let body;
  if (ui.needsPermission) {
    body = `
      <p>Chrome necesita tu permiso para guardar los cambios en la carpeta <b>${esc(ui.dirName)}</b>.</p>
      <button class="btn primary" data-action="grant">PERMITIR ACCESO</button>
      <p class="muted small">Si Chrome ofrece <b>"Permitir en cada visita"</b>, elegilo y no lo vuelve a preguntar.</p>
      <button class="btn ghost" data-action="pick">ELEGIR OTRA CARPETA</button>`;
  } else {
    body = `
      <p>Elegí la carpeta donde están <b>kiosco.html</b> y <b>kiosco2.html</b>. Ahí se guarda el menú y los dos kioscos lo leen.</p>
      <button class="btn primary" data-action="pick">ELEGIR CARPETA DEL KIOSCO</button>
      <p class="muted small">Cuando Chrome pregunte, tocá <b>"Ver archivos"</b> y después <b>"Guardar cambios"</b>. Se hace una sola vez.</p>`;
  }
  root.innerHTML = `
    <section class="center-card wide">
      <div class="logo">${logoSvg(140)}</div>
      <h1>CARPETA DEL KIOSCO</h1>
      ${body}
      ${ui.folderWarning ? `<p class="error">${esc(ui.folderWarning)}</p>` : ''}
    </section>`;
}

function statusText() {
  const time = ui.savedAt ? ui.savedAt.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false }) : '';
  switch (ui.saveState) {
    case 'pending':
    case 'saving':
      return { cls: 'busy', text: 'Guardando…' };
    case 'saved':
      return canUseFolder
        ? { cls: 'ok', text: `Guardado a las ${time}. Los kioscos lo toman en unos segundos, cuando vuelven al inicio.` }
        : { cls: 'ok', text: `Copia descargada a las ${time}. Copiá menu-datos.js a la carpeta del kiosco.` };
    case 'error':
      return { cls: 'bad', text: `No se pudo guardar: ${ui.saveError}` };
    case 'download':
      return { cls: 'warn', text: 'Hay cambios sin guardar: tocá "Descargar menú" y copiá el archivo a la carpeta del kiosco.' };
    default:
      return { cls: '', text: '' };
  }
}

function renderStatus() {
  const el = root.querySelector('#status');
  if (!el) return;
  const { cls, text } = statusText();
  el.className = `status ${cls}`;
  el.textContent = text;
  const counts = root.querySelector('#counts');
  if (counts) counts.innerHTML = countsHtml();
  const kiosks = root.querySelector('#kiosks');
  if (kiosks) kiosks.innerHTML = kiosksHtml();
}

// Estado de cada kiosco para el stock: si escribió su ventas-X.js, está
// conectado a la carpeta y su stock se comparte.
function kiosksHtml() {
  const usesStock = ALL_CATEGORIES.some((cat) => ui.menu[cat].some((i) => i.stock != null));
  if (!usesStock || !canUseFolder) return '';
  return KIOSK_LETTERS.filter((letter) => letter !== 'C').map((letter) => {
    const sales = ui.sales[letter];
    if (sales) {
      const when = sales.savedAt ? new Date(sales.savedAt).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short', hour12: false }) : '';
      return `<span class="kiosk ok">Kiosco ${letter}: conectado${when ? ` · último dato ${esc(when)}` : ''}</span>`;
    }
    return `<span class="kiosk bad">Kiosco ${letter}: sin conectar. Sus ventas no descuentan stock acá. Conectalo desde el aviso amarillo de su pantalla de inicio.</span>`;
  }).join('');
}

function countsHtml() {
  const all = ALL_CATEGORIES.flatMap((cat) => ui.menu[cat]);
  const missing = all.filter((i) => i.price === MISSING_PRICE || i.basePrice === MISSING_PRICE).length;
  const paused = ALL_CATEGORIES.reduce(
    (n, cat) => n + ui.menu[cat].filter((i) => i.available === false || leftFor(cat, i) === 0).length,
    0,
  );
  return `
    <span class="count ${paused ? 'paused' : ''}">${paused} pausado${paused === 1 ? '' : 's'}</span>
    <span class="count ${missing ? 'missing' : ''}">${missing} sin precio</span>`;
}

function thumb(item, cat) {
  const color = item.color ?? '#3fd8ff';
  const inner = item.image
    ? `<img src="${esc(item.image)}" alt="">`
    : cat === 'burgers'
      ? burgerSvg({ color, patties: item.price != null ? 1 : 2, size: 90 })
      : '<span class="no-photo">SIN FOTO</span>';
  return `
    <div class="thumb">
      <label class="thumb-pick" title="Cambiar foto">
        ${inner}
        <input type="file" accept="image/*" data-field="image" hidden>
        <span class="thumb-label">CAMBIAR FOTO</span>
      </label>
      ${item.image ? '<button class="link" data-action="remove-photo">quitar foto</button>' : ''}
    </div>`;
}

function priceInput(field, value, label) {
  const shown = value === MISSING_PRICE ? '' : value;
  return `
    <label class="field price ${value === MISSING_PRICE ? 'missing' : ''}">
      <span>${label}</span>
      <span class="money"><i>$</i><input type="number" min="0" step="100" inputmode="numeric" data-field="${field}" value="${esc(shown)}" placeholder="99999"></span>
      <em>FALTA PRECIO</em>
    </label>`;
}

function burgerPrices(b) {
  if (b.price != null) return `<div class="prices">${priceInput('price', b.price, 'Precio único')}</div>`;
  const pct = (size) => `
    <label class="field pct">
      <span>${size === 'doble' ? 'Doble' : 'Triple'}: recargo</span>
      <span class="money"><input type="number" min="0" step="0.5" data-field="${size}" value="${esc(b.upcharge?.[size] ?? 0)}"><i>%</i></span>
      <b class="result" data-result="${size}">= ${formatPrice(burgerPrice(b, size))}</b>
    </label>`;
  return `<div class="prices">${priceInput('basePrice', b.basePrice, 'Simple (precio base)')}${pct('doble')}${pct('triple')}</div>`;
}

function burgerExtras(b) {
  const stats = Object.keys(DEFAULT_STATS)
    .map(
      (k) => `
      <label class="field small-field"><span>${k.toUpperCase()}</span>
        <select data-field="stat-${k}">${[0, 1, 2, 3, 4, 5].map((n) => `<option ${b.stats?.[k] === n ? 'selected' : ''}>${n}</option>`).join('')}</select>
      </label>`,
    )
    .join('');
  return `
    <details class="extras">
      <summary>Más opciones</summary>
      <div class="extras-body">
        <div class="seg">
          <button class="${b.price == null ? 'on' : ''}" data-action="pricing" data-mode="tamanos">Simple / doble / triple</button>
          <button class="${b.price != null ? 'on' : ''}" data-action="pricing" data-mode="unica">Precio único</button>
        </div>
        <label class="field small-field"><span>COLOR</span><input type="color" data-field="color" value="${esc(b.color)}"></label>
        ${stats}
      </div>
    </details>`;
}

function itemCard(item, idx, cat) {
  const items = list(cat);
  if (isNone(cat, item)) {
    return `<li class="card none-card">"${esc(item.name)}" siempre aparece al final y vale $0.</li>`;
  }
  const burger = cat === 'burgers';
  const lastMovable = items.findLastIndex((i) => !isNone(cat, i));
  const soldOut = leftFor(cat, item) === 0;
  return `
    <li class="card ${item.available === false || soldOut ? 'is-paused' : ''}" data-idx="${idx}" style="--c:${esc(item.color ?? '#3fd8ff')}">
      ${thumb(item, cat)}
      <div class="card-main">
        <div class="row">
          <label class="field grow"><span>Nombre</span><input type="text" maxlength="60" data-field="name" value="${esc(item.name)}"></label>
          ${burger ? '' : priceInput('price', item.price, 'Precio')}
          <div class="stock-box">
            <button class="stock ${item.available === false ? 'off' : 'on'}" data-action="toggle">
              ${item.available === false ? 'PAUSADO<small>tocá para volver a vender</small>' : 'EN VENTA<small>tocá para pausar</small>'}
            </button>
            <label class="field stock-field">
              <span>Stock</span>
              <input type="number" min="0" step="1" inputmode="numeric" data-field="stock" value="${item.stock ?? ''}" placeholder="sin límite">
              <small data-left class="${soldOut ? 'zero' : ''}">${esc(leftText(cat, item))}</small>
            </label>
          </div>
        </div>
        ${burger ? `<label class="field"><span>Descripción</span><input type="text" maxlength="100" data-field="tagline" value="${esc(item.tagline)}"></label>` : ''}
        ${burger ? burgerPrices(item) : ''}
        ${burger ? burgerExtras(item) : ''}
      </div>
      <div class="card-side">
        <button class="icon" data-action="up" title="Subir" ${idx === 0 ? 'disabled' : ''}>▲</button>
        <button class="icon" data-action="down" title="Bajar" ${idx >= lastMovable ? 'disabled' : ''}>▼</button>
        <button class="icon danger" data-action="delete" title="Borrar">✕</button>
      </div>
    </li>`;
}

function renderEditor() {
  root.dataset.screen = 'editor';
  const sales = ui.tab === 'ventas';
  const pickupTab = ui.tab === 'pedidos';
  const pausesTab = ui.tab === 'pausas';
  const tab = TABS.find((t) => t.id === ui.tab);
  const items = sales || pickupTab || pausesTab ? [] : list();
  const tabs =
    TABS.map(
      (t) => `<button class="tab ${t.id === ui.tab ? 'on' : ''}" data-action="tab" data-tab="${t.id}">${t.name} <small>${ui.menu[t.id].filter((i) => !isNone(t.id, i)).length}</small></button>`,
    ).join('') + `<button class="tab sales-tab ${sales ? 'on' : ''}" data-action="tab" data-tab="ventas">Ventas</button>` +
    `<button class="tab pauses-tab ${pausesTab ? 'on' : ''}" data-action="tab" data-tab="pausas">Pausas</button>` +
    `<button class="tab pickup-tab ${pickupTab ? 'on' : ''}" data-action="tab" data-tab="pedidos">Pedidos <small>${pickupBoard(ui.liveOrders, ui.pickup).waiting.length || ''}</small></button>`;
  const folder = canUseFolder
    ? `<span class="muted small">Carpeta: <b>${esc(ui.dirName)}</b></span> <button class="link" data-action="pick">cambiar</button>`
    : `<span class="warn-text small">Este navegador no puede guardar solo en la carpeta: usá Chrome. Mientras tanto, descargá el menú y copialo a mano.</span>`;
  root.innerHTML = `
    <header class="top">
      <div class="brand">${logoSvg(70)}<img class="org-logo" src="${ORG_LOGO_SRC}" alt="Organización Robles"></div>
      <div id="counts" class="counts">${countsHtml()}</div>
      <div class="top-actions">
        ${canUseFolder ? '' : '<button class="btn primary" data-action="download">DESCARGAR MENÚ</button>'}
        <button class="btn ghost" data-action="reset-numbering" title="El próximo pedido vuelve a A001 / B001 / C001">REINICIAR NUMERACIÓN</button>
        <button class="btn ghost" data-action="menu-tools">COPIAS</button>
        <button class="btn ghost" data-action="change-pin">CAMBIAR PIN</button>
        <button class="btn ghost" data-action="remote-setup" title="Para el dueño: bloquear esta sucursal desde el celular">BLOQUEO A DISTANCIA</button>
        <button class="btn ghost" data-action="lock" title="Vuelve a los pedidos, sin PIN">SALIR</button>
      </div>
    </header>
    <div class="tools" hidden>
      <button class="btn ghost" data-action="download">Descargar copia de seguridad</button>
      <label class="btn ghost">Cargar una copia<input type="file" accept=".js,text/javascript" data-action="restore" hidden></label>
    </div>
    <nav class="tabs">${tabs}</nav>
    <div class="bar"><div>${folder}</div><div id="status" class="status"></div></div>
    <div id="kiosks" class="kiosks">${kiosksHtml()}</div>
    <div class="music">
      <label class="music-toggle"><input type="checkbox" data-music="on" ${ui.music.on ? 'checked' : ''}> Música de fondo</label>
      <input type="range" min="0" max="100" step="5" data-music="volume" value="${ui.music.volume}" ${ui.music.on ? '' : 'disabled'} aria-label="Volumen de la música">
      <span class="music-vol">${ui.music.on ? `${ui.music.volume} %` : 'apagada'}</span>
      <span class="muted small">Calma en el inicio, aventura mientras compran.</span>
    </div>
    ${ui.notice ? `<div class="notice">${esc(ui.notice)} <button class="link" data-action="dismiss">ok</button></div>` : ''}
    ${
      pickupTab
        ? `<div id="store" class="store-bar">${storeHtml()}</div><div id="pickup">${renderPickup()}</div>`
        : pausesTab
        ? `<div id="pause-log">${renderPauseLog(90)}</div>`
        : sales
        ? renderSales()
        : `<ul class="cards">${items.map((item, i) => itemCard(item, i, ui.tab)).join('')}</ul>
    <div class="add-row"><button class="btn add" data-action="add">+ ${esc(tab.add.toUpperCase())}</button></div>
    <p class="muted small foot">Precio vacío = 99999 (aparece así en el kiosco hasta que lo cargues). Doble y triple se redondean a $100.</p>`
    }`;
  renderStatus();
}

// ---------- ventas ----------

// Lee todos los pedidos-X-AAAA-MM.json de la carpeta.
/** Lee los pedidos de todos los kioscos. Devuelve false si no pudo. */
async function readOrders() {
  if (!ui.dir?.values) return false;
  const orders = [];
  try {
    for await (const handle of ui.dir.values()) {
      if (handle.kind !== 'file' || !ORDERS_FILE_RE.test(handle.name)) continue;
      orders.push(...parseOrdersFile(await (await handle.getFile()).text()));
    }
    ui.orders = orders;
    return true;
  } catch {
    return false;
  }
}

const WEEKDAYS = ['LU', 'MA', 'MI', 'JU', 'VI', 'SÁ', 'DO'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1));
}

function formatDay(day) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
}

function renderCalendar() {
  const [y, m] = ui.salesMonth.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const days = new Date(y, m, 0).getDate();
  const offset = (first.getDay() + 6) % 7; // lunes primero
  const month = summarize(ui.orders, `${ui.salesMonth}-01`, `${ui.salesMonth}-31`);
  const today = dayKey(new Date());
  const cells = [];
  for (let i = 0; i < offset; i++) cells.push('<span class="cal-empty"></span>');
  for (let d = 1; d <= days; d++) {
    const day = `${ui.salesMonth}-${String(d).padStart(2, '0')}`;
    const info = month.byDay[day];
    const classes = ['cal-day'];
    if (day >= ui.salesFrom && day <= ui.salesTo) classes.push('on');
    if (day === today) classes.push('today');
    if (info) classes.push('has');
    cells.push(`
      <button class="${classes.join(' ')}" data-action="sales-day" data-day="${day}">
        <b>${d}</b>
        ${info ? `<span>${formatPrice(info.total)}</span><small>${info.count} ped.</small>` : ''}
      </button>`);
  }
  return `
    <div class="calendar">
      <div class="cal-head">
        <button class="icon" data-action="sales-month" data-delta="-1" title="Mes anterior">◀</button>
        <h2>${MONTHS[m - 1].toUpperCase()} ${y}</h2>
        <button class="icon" data-action="sales-month" data-delta="1" title="Mes siguiente">▶</button>
      </div>
      <div class="cal-grid">${WEEKDAYS.map((w) => `<span class="cal-wd">${w}</span>`).join('')}${cells.join('')}</div>
      <div class="cal-foot">Total del mes: <b>${formatPrice(month.total)}</b> · ${month.count} pedidos</div>
    </div>`;
}

function itemsTable(rows, title) {
  if (rows.length === 0) return '';
  const body = rows
    .map((r) => {
      const sizes = Object.entries(r.sizes)
        .map(([size, n]) => `${n} ${size.toLowerCase()}`)
        .join(' · ');
      return `<tr><td class="qty">${r.qty}</td><td>${esc(r.name)}${sizes ? `<small>${esc(sizes)}</small>` : ''}</td><td class="r">${formatPrice(r.total)}</td></tr>`;
    })
    .join('');
  return `
    <table class="consolidated">
      <thead><tr><th>Cant.</th><th>${title}</th><th class="r">Total</th></tr></thead>
      <tbody>${body}</tbody>
    </table>`;
}

function renderSales() {
  if (!canUseFolder || !ui.dir) {
    return '<p class="muted">Para ver las ventas, el dashboard tiene que estar conectado a la carpeta del kiosco (usá Chrome).</p>';
  }
  const sum = summarize(ui.orders, ui.salesFrom, ui.salesTo);
  const range = ui.salesFrom === ui.salesTo ? formatDay(ui.salesFrom) : `del ${formatDay(ui.salesFrom)} al ${formatDay(ui.salesTo)}`;
  const kiosks = Object.entries(sum.byKiosk)
    .sort()
    .map(([k, v]) => `<span>Kiosco ${esc(k)}: <b>${formatPrice(v.total)}</b> · ${v.count} ped.</span>`)
    .join('');
  const of = (kind) => sum.items.filter((i) => i.kind === kind);
  const empty = sum.count === 0 ? '<p class="muted">No hay pedidos en esas fechas.</p>' : '';
  return `
    <section class="sales">
      <div class="sales-controls">
        <button class="btn ghost" data-action="sales-quick" data-q="hoy">HOY</button>
        <button class="btn ghost" data-action="sales-quick" data-q="ayer">AYER</button>
        <button class="btn ghost" data-action="sales-quick" data-q="mes">ESTE MES</button>
        <label class="field"><span>Desde</span><input type="date" data-sales="from" value="${ui.salesFrom}"></label>
        <label class="field"><span>Hasta</span><input type="date" data-sales="to" value="${ui.salesTo}"></label>
        <button class="btn ghost" data-action="sales-print">IMPRIMIR</button>
      </div>
      <div class="sales-body">
        ${renderCalendar()}
        <div class="sales-report">
          <h2 class="sales-range">${esc(range)}</h2>
          <div class="sales-cards">
            <div class="kpi"><span>VENDIDO</span><b>${formatPrice(sum.total)}</b></div>
            <div class="kpi"><span>PEDIDOS</span><b>${sum.count}</b></div>
            <div class="kpi"><span>PROMEDIO</span><b>${formatPrice(sum.average)}</b></div>
          </div>
          ${kiosks ? `<div class="sales-kiosks">${kiosks}</div>` : ''}
          ${empty}
          ${itemsTable(of('burger'), 'Burgers')}
          ${itemsTable(of('side'), 'Acompañamientos')}
          ${itemsTable(of('sauce'), 'Salsas')}
          ${itemsTable(of('drink'), 'Bebidas')}
          ${itemsTable(of('extra'), 'Extras')}
          <p class="muted small">Son los pedidos hechos en los kioscos conectados a la carpeta. Se cobran en la caja, así que un pedido que no se pagó también figura acá.</p>
        </div>
      </div>
    </section>`;
}

function setSalesRange(from, to) {
  ui.salesFrom = from <= to ? from : to;
  ui.salesTo = from <= to ? to : from;
  ui.salesMonth = ui.salesFrom.slice(0, 7);
  renderEditor();
}

// ---------- pedidos en espera y para retirar (ver pickup.js) ----------

const PICKUP_POLL_MS = 3000;

// Lee los pedidos de este mes (y del anterior, por si es la madrugada del 1)
// y retiros.json.
async function readPickup() {
  if (!ui.dir?.values) return;
  const months = new Set([monthKey(new Date()), monthKey(Date.now() - PICKUP_WINDOW_MS)]);
  const changes = ui.pickupChanges;
  const orders = [];
  try {
    for await (const handle of ui.dir.values()) {
      const m = handle.kind === 'file' && ORDERS_FILE_RE.exec(handle.name);
      if (m && months.has(m[2])) orders.push(...parseOrdersFile(await (await handle.getFile()).text()));
    }
    ui.liveOrders = orders;
  } catch {}
  try {
    ui.store = parseStore(await (await (await ui.dir.getFileHandle(STORE_FILE)).getFile()).text());
  } catch {}
  try {
    const saved = parsePickupFile(await (await (await ui.dir.getFileHandle(PICKUP_FILE)).getFile()).text());
    // Si mientras se leía se marcó algo acá, vale lo de acá.
    if (saved && changes === ui.pickupChanges) ui.pickup = saved;
  } catch {}
}

// ---------- tienda online (ver store-hours.js y web/) ----------
// Sin PIN solo se ve el estado: abrir y cerrar es del encargado.
let storeDrawn = '';
const storeKey = () => `${storeIsOpen(ui.store)}|${ui.store.until}|${ui.storeError}`;
function storeHtml() {
  storeDrawn = storeKey();
  const isOpen = storeIsOpen(ui.store);
  const state = `<b class="${isOpen ? 'is-open' : ''}">TIENDA ONLINE: ${isOpen ? `ABIERTA hasta las ${esc(hhmm(ui.store.until))}` : 'CERRADA'}</b>`;
  if (ui.screen !== 'editor') return `${state}<span class="muted small">Se abre y se cierra con el PIN, en la pestaña Pedidos.</span>`;
  return `
    ${state}
    ${isOpen ? '' : `<label>Cierra sola a las <input type="time" id="store-closes" value="${esc(ui.store.closes)}" required></label>`}
    <button class="btn ${isOpen ? '' : 'primary'}" data-action="${isOpen ? 'store-close' : 'store-open'}">${isOpen ? 'CERRAR TIENDA ONLINE' : 'ABRIR TIENDA ONLINE'}</button>
    <span class="muted small">Pedidos C, pagados desde el celular. Necesita servidor-fatboy.bat abierto y configurar-web.bat hecho.</span>
    ${ui.storeError ? `<span class="error">${esc(ui.storeError)}</span>` : ''}`;
}

function renderStoreNow() {
  const box = root.querySelector('#store');
  if (!box) return;
  // No se redibuja si no cambió, para no pisar la hora que se está escribiendo.
  if (storeDrawn === storeKey()) return;
  box.innerHTML = storeHtml();
}

async function setStore(open) {
  const closes = root.querySelector('#store-closes')?.value || ui.store.closes;
  const until = open ? nextTime(closes) : null;
  if (open && !until) return;
  const store = { until: until?.toISOString() ?? null, closes };
  try {
    const out = await (await ui.dir.getFileHandle(STORE_FILE, { create: true })).createWritable();
    await out.write(JSON.stringify(store));
    await out.close();
    ui.store = store;
    ui.storeError = '';
  } catch (err) {
    ui.storeError = `No se pudo guardar en la carpeta: ${err?.message ?? err}`;
  }
  renderStoreNow();
}

let pickupWriting = Promise.resolve();
function writePickup() {
  pickupWriting = pickupWriting.then(async () => {
    try {
      const out = await (await ui.dir.getFileHandle(PICKUP_FILE, { create: true })).createWritable();
      await out.write(serializePickup(ui.pickup));
      await out.close();
      ui.pickupError = '';
    } catch (err) {
      ui.pickupError = `No se pudo guardar en la carpeta: ${err?.message ?? err}`;
    }
    renderPickupNow();
  });
  return pickupWriting;
}

function markPickup(key, state) {
  if (!key || !ui.dir) return;
  ui.pickup = setPickupState(ui.pickup, key, state);
  ui.pickupChanges += 1;
  renderPickupNow();
  writePickup();
}

const hhmm = (iso) => new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });

function pickupCard(order, ready) {
  const mins = minutesSince(ready ? order.readyAt : order.at);
  const age = mins === 0 ? 'recién' : `hace ${mins} min`;
  const late = !ready && mins >= 15 ? 'late' : '';
  const lines = orderSummary(order)
    .map((line) => `<li>${esc(line)}</li>`)
    .join('');
  const key = esc(order.key);
  return `
    <li class="order ${ready ? 'is-ready' : ''} ${late}">
      <button class="order-main" data-action="${ready ? 'pickup-done' : 'pickup-ready'}" data-key="${key}" title="${ready ? 'Marcar como entregado' : 'Marcar como listo para retirar'}">
        <span class="order-num">${esc(order.number)}</span>
        <span class="order-time">${ready ? 'listo' : 'pedido'} ${esc(hhmm(ready ? order.readyAt : order.at))} · ${esc(age)}</span>
        ${order.paid?.by === 'web' ? `<span class="order-paid">TIENDA ONLINE · PAGADO${order.paid.twice ? ' · PAGÓ 2 VECES: DEVOLVER UNO' : ''}</span>` : ''}
        ${order.paid?.refunded ? '<span class="order-paid refunded">PAGO DEVUELTO: NO ENTREGAR</span>' : ''}
        ${order.paid?.by === 'qr' ? `<span class="order-paid">PAGADO CON QR${order.paid.method === 'credit_card' ? ' · CRÉDITO' : ''}</span>` : ''}
        <ul class="order-items">${lines}</ul>
        <span class="order-cta">${ready ? 'ENTREGADO ✓' : 'LISTO PARA RETIRAR ▶'}</span>
      </button>
      ${
        ready
          ? `<button class="link" data-action="pickup-back" data-key="${key}">↩ volver a espera</button>`
          : `${order.paid?.by === 'web' ? `<button class="link" data-action="pickup-print" data-key="${key}">imprimir comanda</button>` : ''}`
      }
      <button class="link danger" data-action="pickup-remove" data-key="${key}" data-number="${esc(order.number)}" ${order.paid && !order.paid.refunded ? `data-paid="${order.paid.by === 'web' ? 'en la tienda online' : 'con QR'}"` : ''}>✕ cancelar pedido</button>
    </li>`;
}

// Los pedidos online no salen de ningún kiosco: la comanda se imprime desde acá.
function printOrder(key) {
  const order = pickupBoard(ui.liveOrders, ui.pickup).waiting.find((o) => o.key === key);
  if (!order) return;
  const slip = document.createElement('div');
  slip.id = 'slip';
  slip.innerHTML = `
    <p>FATBOY · TIENDA ONLINE</p>
    <p class="slip-number">${esc(order.number)}</p>
    <p>${esc(new Date(order.at).toLocaleString('es-AR', { hour12: false }))}</p>
    <ul>${orderSummary(order).map((line) => `<li>${esc(line)}</li>`).join('')}</ul>
    <p><b>PAGADO</b></p>`;
  document.body.append(slip);
  document.body.classList.add('print-slip');
  window.print(); // espera a que se cierre la ventana de impresión
  document.body.classList.remove('print-slip');
  slip.remove();
}

function renderPickup() {
  if (!canUseFolder || !ui.dir) {
    return '<p class="muted">Para ver los pedidos, el dashboard tiene que estar conectado a la carpeta del kiosco (usá Chrome).</p>';
  }
  const { waiting, ready } = pickupBoard(ui.liveOrders, ui.pickup);
  return `
    <section class="pickup">
      <div class="pickup-col waiting">
        <h2>EN ESPERA <small>${waiting.length}</small></h2>
        <p class="muted small">Clic en el pedido cuando está listo: pasa a "Para retirar" y aparece en la pantalla de clientes.</p>
        ${waiting.length ? `<ul class="orders">${waiting.map((o) => pickupCard(o, false)).join('')}</ul>` : '<p class="empty">No hay pedidos en espera.</p>'}
      </div>
      <div class="pickup-col ready">
        <h2>PARA RETIRAR <small>${ready.length}</small></h2>
        <p class="muted small">Clic cuando el cliente lo retiró. Si nadie lo marca, sale solo de la pantalla a los 30 minutos.</p>
        ${ready.length ? `<ul class="orders">${ready.map((o) => pickupCard(o, true)).join('')}</ul>` : '<p class="empty">Nada para retirar.</p>'}
      </div>
    </section>
    ${ui.pickupError ? `<p class="error">${esc(ui.pickupError)}</p>` : ''}
    <p class="muted small foot">Aparecen los pedidos de las últimas 12 horas de los kioscos conectados a la carpeta. Se actualiza solo cada 3 segundos.</p>`;
}

// Redibuja solo si cambió algo, para no perder un clic justo en ese momento.
const lastHtml = new WeakMap();
function setHtml(el, html) {
  if (lastHtml.get(el) === html) return;
  lastHtml.set(el, html);
  el.innerHTML = html;
}

function renderPickupNow() {
  renderStoreNow();
  const box = root.querySelector('#pickup');
  if (box) setHtml(box, renderPickup());
  const count = root.querySelector('.pickup-tab small');
  if (count) count.textContent = pickupBoard(ui.liveOrders, ui.pickup).waiting.length || '';
}

// Un "ding" cuando entra un pedido nuevo (si la PC tiene parlantes).
function newOrderBeep() {
  try {
    const ctx = (newOrderBeep.ctx ??= new AudioContext());
    for (const [i, freq] of [880, 1320].entries()) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = ctx.currentTime + i * 0.12;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.15, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    }
  } catch {}
}

async function refreshPickup() {
  await readPickup();
  const keys = pickupBoard(ui.liveOrders, ui.pickup).waiting.map((o) => o.key);
  if (ui.knownWaiting && keys.some((k) => !ui.knownWaiting.has(k))) newOrderBeep();
  ui.knownWaiting = new Set(keys);
  renderPickupNow();
}

setInterval(() => {
  // También fuera de la pestaña, para el contador y el aviso de pedido nuevo.
  if (ui.dir && (ui.screen === 'orders' || ui.screen === 'editor')) refreshPickup();
}, PICKUP_POLL_MS);

// ---------- pausas (ver pauses.js) ----------

let pausesRead = false;
async function readPauses() {
  try {
    ui.pauses = parsePausesFile(await (await (await ui.dir.getFileHandle(PAUSES_FILE)).getFile()).text()) ?? [];
    pausesRead = true;
  } catch (err) {
    ui.pauses = [];
    // Todavía no existe: arranca vacío. Con cualquier otro error no se escribe,
    // para no borrar el registro; se vuelve a intentar en el próximo cambio.
    pausesRead = err?.name === 'NotFoundError';
    if (!pausesRead) ui.pauseError = `No se pudo leer el registro de pausas: ${err?.message ?? err}`;
  }
}

/** Anota en pausas.json lo que cambió en el menú. `at` null = no se sabe la hora. */
async function updatePauses(at) {
  if (!pausesRead) await readPauses();
  if (!pausesRead) return;
  const next = syncPauses(ui.pauses, ui.menu, at);
  if (next === ui.pauses && !ui.pauseError) return;
  ui.pauses = next;
  try {
    const out = await (await ui.dir.getFileHandle(PAUSES_FILE, { create: true })).createWritable();
    await out.write(serializePauses(next));
    await out.close();
    ui.pauseError = '';
  } catch (err) {
    ui.pauseError = `No se pudo guardar el registro de pausas: ${err?.message ?? err}`;
  }
}

// Pausar sin PIN. Vuelve a leer menu-datos.js y cambia solo eso, así nunca pisa
// un precio o un stock con datos viejos.
let staffQueue = Promise.resolve();
function setPausedByStaff(cat, id, pause) {
  staffQueue = staffQueue.then(async () => {
    try {
      await saving;
      const data = parseMenuFile(await (await (await ui.dir.getFileHandle(MENU_FILE)).getFile()).text());
      if (!data) throw new Error('no se puede leer menu-datos.js');
      const settings = readSettings(data);
      ui.menu = normalizeMenu(data, MENU);
      ui.orderReset = settings.orderReset;
      ui.music = settings.music;
      const item = ui.menu[cat]?.find((i) => i.id === id);
      if (item && !isNone(cat, item)) {
        item.available = !pause;
        await saveNow();
      }
    } catch (err) {
      ui.saveState = 'error';
      ui.saveError = err?.message ?? String(err);
    }
    if (ui.screen === 'orders') {
      renderStaffProductsNow();
      renderStatus();
    }
  });
  return staffQueue;
}

function whenText(iso) {
  if (!iso) return 'sin dato';
  const day = dayKey(iso) === dayKey(new Date()) ? 'hoy' : new Date(iso).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
  return `${day} ${hhmm(iso)}`;
}

function renderPauseLog(days) {
  const limit = Date.now() - days * 24 * 60 * 60_000;
  const rows = sortedPauses(ui.pauses).filter((p) => p.open || Date.parse(p.to ?? p.from) >= limit);
  const catName = (cat) => TABS.find((t) => t.id === cat)?.name ?? '';
  const body = rows
    .map(
      (p) => `
      <tr class="${p.open ? 'open' : ''}">
        <td>${esc(p.name)}<small>${esc(catName(p.cat))}</small></td>
        <td>${esc(whenText(p.from))}</td>
        <td>${p.open ? '<b class="still">sigue pausado</b>' : esc(whenText(p.to))}</td>
        <td class="r">${esc(pauseDuration(p))}</td>
      </tr>`,
    )
    .join('');
  return `
    <section class="pause-log">
      <h2>REGISTRO DE PAUSAS <small>últimos ${days} días</small></h2>
      ${ui.pauseError ? `<p class="error">${esc(ui.pauseError)}</p>` : ''}
      ${
        rows.length
          ? `<table class="consolidated"><thead><tr><th>Producto</th><th>Se pausó</th><th>Volvió a la venta</th><th class="r">Tiempo</th></tr></thead><tbody>${body}</tbody></table>`
          : '<p class="muted">Todavía no se pausó ningún producto.</p>'
      }
    </section>`;
}

function renderPauseLogNow() {
  const box = root.querySelector('#pause-log');
  if (box) setHtml(box, renderPauseLog(90));
}

// ---------- pantalla sin PIN: pedidos y pausar productos ----------

function staffProduct(cat, item) {
  const paused = item.available === false;
  const soldOut = !paused && leftFor(cat, item) === 0;
  const from = paused ? openPause(ui.pauses, cat, item.id)?.from : null;
  const [state, hint] = paused
    ? ['PAUSADO', from ? `desde ${whenText(from)} · tocá para volver a vender` : 'tocá para volver a vender']
    : soldOut
      ? ['AGOTADO', 'el stock se carga con PIN']
      : ['EN VENTA', 'tocá para pausar'];
  return `
    <button class="staff-item ${paused ? 'off' : soldOut ? 'out' : 'on'}" data-action="staff-pause" data-cat="${cat}" data-id="${esc(item.id)}" data-pause="${paused ? '' : '1'}" ${soldOut ? 'disabled' : ''}>
      <span class="staff-name">${esc(item.name)}</span>
      <b>${state}</b>
      <small>${esc(hint)}</small>
    </button>`;
}

function renderStaffProducts() {
  if (!canUseFolder || !ui.dir) {
    return '<p class="muted">Para pausar productos, el dashboard tiene que estar conectado a la carpeta del kiosco (usá Chrome).</p>';
  }
  const groups = TABS.map((t) => {
    const items = ui.menu[t.id].filter((i) => !isNone(t.id, i));
    return items.length ? `<h2>${t.name}</h2><div class="staff-grid">${items.map((i) => staffProduct(t.id, i)).join('')}</div>` : '';
  }).join('');
  return `<section class="staff-products">${groups}</section>${renderPauseLog(7)}`;
}

function renderStaffProductsNow() {
  const box = root.querySelector('#staff-products');
  if (box) setHtml(box, renderStaffProducts());
}

function renderStaff() {
  const products = ui.staffTab === 'productos';
  const waiting = pickupBoard(ui.liveOrders, ui.pickup).waiting.length || '';
  root.innerHTML = `
    <header class="top">
      <div class="brand">${logoSvg(70)}<img class="org-logo" src="${ORG_LOGO_SRC}" alt="Organización Robles"></div>
      <div class="top-actions staff-actions">
        <button class="btn ghost" data-action="ask-pin" title="Precios, stock, ventas y todo lo demás">🔒 ENTRAR CON PIN</button>
      </div>
    </header>
    <nav class="tabs">
      <button class="tab pickup-tab ${products ? '' : 'on'}" data-action="staff-tab" data-tab="pedidos">Pedidos <small>${waiting}</small></button>
      <button class="tab ${products ? 'on' : ''}" data-action="staff-tab" data-tab="productos">Pausar productos</button>
    </nav>
    ${
      products
        ? `<div class="bar"><div class="muted small">En el kiosco, un producto pausado aparece agotado.</div><div id="status" class="status"></div></div>
    <div id="staff-products">${renderStaffProducts()}</div>`
        : `<div id="store" class="store-bar">${storeHtml()}</div><div id="pickup">${renderPickup()}</div>`
    }`;
  renderStatus();
}

// ---------- eventos ----------

function cardItem(el) {
  const card = el.closest('[data-idx]');
  if (!card) return null;
  const idx = Number(card.dataset.idx);
  return { idx, item: list()[idx], card };
}

root.addEventListener('submit', (e) => {
  if (e.target.id === 'remote-setup-form') {
    e.preventDefault();
    return saveRemoteSetup(e.target);
  }
  if (e.target.id !== 'pin-form') return;
  e.preventDefault();
  submitPin(root.querySelector('#pin').value.trim());
});

root.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn || btn.tagName === 'INPUT') return;
  const action = btn.dataset.action;
  const target = cardItem(btn);
  switch (action) {
    case 'pick':
      return pickFolder();
    case 'grant':
      return grantPermission();
    case 'lock':
      return lock();
    case 'ask-pin':
      return askPin();
    case 'staff-tab':
      ui.staffTab = btn.dataset.tab;
      render();
      if (ui.staffTab === 'pedidos') refreshPickup();
      else readSales().then(renderStaffProductsNow);
      return;
    case 'staff-pause':
      return setPausedByStaff(btn.dataset.cat, btn.dataset.id, btn.dataset.pause === '1');
    case 'remote-setup':
      if (ui.saveState === 'pending') saveNow();
      ui.setupBack = ui.screen;
      ui.setupError = '';
      ui.setupInfo = '';
      ui.screen = 'remote-setup';
      return render();
    case 'remote-setup-back':
      ui.screen = ui.setupBack === 'remote-setup' ? 'editor' : ui.setupBack;
      return render();
    case 'change-pin':
      if (ui.saveState === 'pending') saveNow();
      ui.screen = 'create-pin';
      ui.pinDraft = null;
      return render();
    case 'download':
      return downloadCopy();
    case 'menu-tools': {
      const tools = root.querySelector('.tools');
      tools.hidden = !tools.hidden;
      return;
    }
    case 'tab':
      ui.tab = btn.dataset.tab;
      renderEditor();
      if (ui.tab === 'ventas') readOrders().then(() => ui.tab === 'ventas' && renderEditor());
      if (ui.tab === 'pedidos') refreshPickup();
      return;
    case 'pickup-print':
      return printOrder(btn.dataset.key);
    case 'store-open':
      return setStore(true);
    case 'store-close':
      return setStore(false);
    case 'pickup-ready':
      return markPickup(btn.dataset.key, READY);
    case 'pickup-done':
      return markPickup(btn.dataset.key, DELIVERED);
    case 'pickup-back':
      return markPickup(btn.dataset.key, null);
    case 'pickup-remove':
      if (!window.confirm(`¿Cancelar el pedido ${btn.dataset.number}? Sale de la lista y de la pantalla de clientes.${btn.dataset.paid ? ` OJO: ya está pagado ${btn.dataset.paid}. La devolución se hace aparte, desde Mercado Pago.` : ''}`)) return;
      return markPickup(btn.dataset.key, REMOVED);
    case 'sales-day':
      return setSalesRange(btn.dataset.day, btn.dataset.day);
    case 'sales-month': {
      ui.salesMonth = shiftMonth(ui.salesMonth, Number(btn.dataset.delta));
      return renderEditor();
    }
    case 'sales-quick': {
      const now = new Date();
      if (btn.dataset.q === 'hoy') return setSalesRange(dayKey(now), dayKey(now));
      if (btn.dataset.q === 'ayer') {
        const y = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
        return setSalesRange(y, y);
      }
      const month = monthKey(now);
      return setSalesRange(`${month}-01`, dayKey(new Date(now.getFullYear(), now.getMonth() + 1, 0)));
    }
    case 'sales-print':
      return window.print();
    case 'add':
      return addItem();
    case 'reset-numbering':
      return resetNumbering();
    case 'dismiss':
      ui.notice = '';
      return renderEditor();
  }
  if (!target) return;
  const { idx, item } = target;
  const items = list();
  switch (action) {
    case 'toggle':
      item.available = item.available === false;
      break;
    case 'remove-photo':
      e.preventDefault();
      item.image = null;
      break;
    case 'up':
    case 'down': {
      const to = action === 'up' ? idx - 1 : idx + 1;
      if (to < 0 || to >= items.length || isNone(ui.tab, items[to])) return;
      [items[idx], items[to]] = [items[to], items[idx]];
      break;
    }
    case 'delete':
      if (!window.confirm(`¿Borrar "${item.name}" del menú? Si solo falta stock, mejor usá PAUSAR.`)) return;
      items.splice(idx, 1);
      break;
    case 'pricing':
      setPricing(item, btn.dataset.mode);
      break;
    default:
      return;
  }
  const open = target.card.querySelector('details')?.open;
  renderEditor();
  if (open) root.querySelector(`[data-idx="${idx}"] details`)?.setAttribute('open', '');
  scheduleSave();
});

root.addEventListener('input', (e) => {
  const musicField = e.target.dataset.music;
  if (musicField) {
    ui.music = cleanMusic({ ...ui.music, [musicField]: musicField === 'on' ? e.target.checked : e.target.value });
    const range = root.querySelector('[data-music="volume"]');
    range.disabled = !ui.music.on;
    root.querySelector('.music-vol').textContent = ui.music.on ? `${ui.music.volume} %` : 'apagada';
    return scheduleSave();
  }
  const field = e.target.dataset.field;
  if (!field || field === 'image') return;
  const target = cardItem(e.target);
  if (!target) return;
  setField(target.item, field, e.target.value);
  // Actualiza solo lo calculado, sin redibujar (así no se pierde el cursor).
  for (const size of ['doble', 'triple']) {
    const out = target.card.querySelector(`[data-result="${size}"]`);
    if (out) out.textContent = `= ${formatPrice(burgerPrice(target.item, size))}`;
  }
  if (field === 'color') target.card.style.setProperty('--c', e.target.value);
  if (field === 'stock') {
    const out = target.card.querySelector('[data-left]');
    out.textContent = leftText(ui.tab, target.item);
    out.classList.toggle('zero', leftFor(ui.tab, target.item) === 0);
  }
  scheduleSave();
});

root.addEventListener('focusout', (e) => {
  // Al salir de un campo, muestra cómo quedó guardado (vacío = falta precio).
  const field = e.target.dataset?.field;
  const target = field && cardItem(e.target);
  if (!target) return;
  const { item } = target;
  if (field === 'name' && !item.name.trim()) item.name = 'Sin nombre';
  if (field === 'name' || field === 'tagline') e.target.value = item[field].trim();
  if (field === 'price' || field === 'basePrice') {
    e.target.value = item[field] === MISSING_PRICE ? '' : item[field];
    e.target.closest('.field').classList.toggle('missing', item[field] === MISSING_PRICE);
  }
  if (field === 'doble' || field === 'triple') e.target.value = item.upcharge[field];
  if (field === 'stock') e.target.value = item.stock ?? '';
});

root.addEventListener('change', async (e) => {
  const salesField = e.target.dataset.sales;
  if (salesField && e.target.value) {
    return setSalesRange(salesField === 'from' ? e.target.value : ui.salesFrom, salesField === 'to' ? e.target.value : ui.salesTo);
  }
  if (e.target.dataset.action === 'restore' && e.target.files[0]) return loadFromFile(e.target.files[0]);
  if (e.target.dataset.field !== 'image' || !e.target.files[0]) return;
  const target = cardItem(e.target);
  if (!target) return;
  try {
    target.item.image = await photoToDataUrl(e.target.files[0]);
  } catch {
    return window.alert('No se pudo abrir esa imagen. Probá con un JPG o PNG.');
  }
  renderEditor();
  scheduleSave();
});

// Tras 5 minutos sin uso sale de la parte con PIN y vuelve a los pedidos.
for (const type of ['pointerdown', 'keydown']) {
  window.addEventListener(type, () => (ui.lastActivity = Date.now()), true);
}
setInterval(() => {
  if (ui.screen === 'orders' || !storedPin()) return;
  const idle = Date.now() - ui.lastActivity;
  if (idle <= (ui.screen === 'pin' ? PIN_IDLE_MS : LOCK_AFTER_MS)) return;
  // Esperando la carpeta: se queda ahí, pero al conectarla ya no entra al editor.
  if (ui.screen === 'folder') ui.admin = false;
  else lock();
}, 5000);

window.addEventListener('beforeunload', (e) => {
  if (ui.saveState === 'pending' || ui.saveState === 'download') e.preventDefault();
});

// Directo a los pedidos. Solo la primera vez pide crear el PIN.
if (storedPin()) connectFolder();
else askPin();

// ---------- bloqueo a distancia y PC autorizada ----------
// El dueño tilda la sucursal en su planilla de Google y el dashboard se traba
// hasta que la destilde, o hasta que ponga acá su PIN maestro. Además, si la
// carpeta dice que es una sucursal pero esta PC no tiene alta (por ejemplo,
// una carpeta copiada a otra computadora), el dashboard entero se traba hasta
// que el dueño la autorice con el PIN maestro (ver remote-lock.js).

function dashUnauthorized() {
  return Boolean(ui.remoteLock?.place) && !deviceAuthorized(ui.remoteLock, ui.auth);
}

function dashLocked() {
  return remoteLockActive(ui.remoteLock) && ui.lockState.place === ui.remoteLock.place && isLockedNow(ui.lockState);
}

/** PIN maestro contra el hash guardado en esta PC al darle alta (sirve sin internet). */
async function localMasterOk(pin) {
  return Boolean(ui.auth?.master) && deviceAuthorized(ui.remoteLock, ui.auth) && (await hashMasterPin(pin)) === ui.auth.master;
}

/** Alta de esta PC en el script de la planilla. Devuelve '' o el error. */
async function authorizeDevice(cfg, pin) {
  if (!cfg.salesUrl) return 'Falta el link del script de la planilla.';
  let res;
  try {
    res = await registerDevice(cfg, pin);
  } catch (err) {
    return err?.message ?? String(err);
  }
  if (!res?.ok || !res.llave) return res?.error || 'El script no autorizó esta PC.';
  ui.auth = { place: cfg.place, url: cfg.salesUrl, key: res.llave, master: await hashMasterPin(pin), at: Date.now() };
  storeOwnerAuth(ui.auth);
  storeSalesSent({});
  return '';
}

function showRemoteLock() {
  // Sucursal bloqueada: tampoco vende online.
  if (ui.dir && storeIsOpen(ui.store)) setStore(false);
  let layer = document.getElementById('remote-lock');
  const unauthorized = dashUnauthorized();
  if (!unauthorized && !dashLocked()) {
    if (layer) {
      layer.remove();
      root.inert = false;
      render();
    }
    return;
  }
  if (!layer) {
    // Antes de trabar: guarda lo pendiente y sale de la parte con PIN.
    if (ui.saveState === 'pending') saveNow();
    if (ui.admin) lock();
    layer = document.createElement('div');
    layer.id = 'remote-lock';
    document.body.appendChild(layer);
    root.inert = true;
  }
  const place = esc(ui.remoteLock.place);
  const message = ui.lockState.message;
  const body = unauthorized
    ? `<h1>PC NO AUTORIZADA</h1>
       <p>Esta carpeta es de <b>${place}</b>, pero esta computadora no está autorizada para usarla.</p>
       <p class="muted small">Si es la PC nueva del local, el dueño la activa con su PIN maestro (hace falta internet). La PC anterior de ${place} deja de funcionar.</p>`
    : `<h1>SUCURSAL BLOQUEADA</h1>
       <p><b>${place}</b> fue bloqueada a distancia por el dueño.</p>
       ${message ? `<p class="lock-message">${esc(message)}</p>` : ''}`;
  layer.innerHTML = `
    <section class="center-card">
      <div class="logo">${logoSvg(160)}</div>
      ${body}
      <form id="master-form" autocomplete="off">
        <input id="master-pin" class="pin-input" type="password" inputmode="numeric" maxlength="8" aria-label="PIN maestro" placeholder="PIN maestro">
        <button class="btn primary" type="submit">${unauthorized ? 'AUTORIZAR ESTA PC' : 'DESBLOQUEAR'}</button>
      </form>
      ${ui.lockError ? `<p class="error">${esc(ui.lockError)}</p>` : ''}
      ${unauthorized ? '' : '<p class="muted small">Se destraba solo cuando el dueño lo libera desde su celular.</p>'}
    </section>`;
  layer.querySelector('#master-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pin = layer.querySelector('#master-pin').value.trim();
    const button = layer.querySelector('#master-form button');
    if (dashUnauthorized()) {
      button.disabled = true;
      button.textContent = 'REVISANDO…';
      const error = await authorizeDevice(ui.remoteLock, pin);
      ui.lockError = error;
      showRemoteLock();
      if (!error) reportSales(true);
      return;
    }
    if (!(await localMasterOk(pin))) {
      ui.lockError = 'PIN maestro incorrecto.';
      return showRemoteLock();
    }
    ui.lockError = '';
    ui.lockState = { ...ui.lockState, override: true };
    storeLockState(ui.lockState);
    showRemoteLock();
  });
  layer.querySelector('#master-pin').focus();
}

async function refreshRemoteLock() {
  ui.lockState = await checkRemoteLock(ui.remoteLock);
  showRemoteLock();
  if (ui.screen === 'remote-setup' && !root.contains(document.activeElement?.closest?.('form'))) render();
}

function lockStatusText() {
  const cfg = ui.remoteLock;
  if (!remoteLockActive(cfg)) return 'Desactivado: esta PC no revisa ninguna planilla.';
  const st = ui.lockState;
  if (st.place !== cfg.place) return `Sucursal ${cfg.place}: revisando la planilla…`;
  const when = st.checkedAt ? new Date(st.checkedAt).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) : '';
  if (!st.checkedAt && st.error) return `Sucursal ${cfg.place}: todavía no se pudo leer la planilla. ${st.error}`;
  let text = st.locked ? (st.override ? 'BLOQUEADA en la planilla, pero destrabada acá con el PIN maestro' : 'BLOQUEADA') : 'Funcionando (no está tildada)';
  if (when) text += ` · revisado ${when}`;
  if (st.error) text += ` · Último intento falló: ${st.error}`;
  else if (st.found === false) text += ` · Ojo: "${cfg.place}" no aparece en la planilla.`;
  return `Sucursal ${cfg.place}: ${text}`;
}

function salesStatusText() {
  const cfg = ui.remoteLock;
  if (!salesReportActive(cfg)) return 'Ventas a la planilla: desactivado.';
  const sent = storedSalesSent();
  if (!sent.at) return 'Ventas a la planilla: todavía no se mandaron.';
  const when = new Date(sent.at).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  if (!sent.ok) return `Ventas a la planilla: falló el ${when}. ${sent.error ?? ''}`;
  const now = (sent.payload ?? '').split(',')[0].split(':')[1];
  return `Ventas a la planilla: enviadas el ${when}${now ? ` · mes actual ${formatPrice(Number(now))}` : ''}.`;
}

function renderRemoteSetup() {
  const cfg = ui.remoteLock;
  const link = cfg?.sheet ? `https://docs.google.com/spreadsheets/d/${cfg.sheet}/edit${cfg.gid ? `#gid=${cfg.gid}` : ''}` : '';
  const authText = cfg?.place
    ? deviceAuthorized(cfg, ui.auth)
      ? `Esta PC está autorizada para ${cfg.place} desde el ${new Date(ui.auth.at).toLocaleDateString('es-AR')}.`
      : `Esta PC todavía no está autorizada para ${cfg.place}.`
    : 'Esta PC todavía no está autorizada para ninguna sucursal.';
  root.innerHTML = `
    <section class="center-card wide remote-setup">
      <h1>BLOQUEO A DISTANCIA</h1>
      <p class="muted">Solo para el dueño. Traba el dashboard y los kioscos de esta sucursal desde el celular (tildando su casilla en la planilla), anota las ventas del mes en la planilla y deja que solo esta PC lo haga por esta sucursal.</p>
      <p class="lock-status">${esc(authText)}<br>${esc(lockStatusText())}<br>${esc(salesStatusText())}</p>
      <form id="remote-setup-form" autocomplete="off">
        <label>Link de la planilla de Google
          <input name="link" type="url" value="${esc(link)}" placeholder="https://docs.google.com/spreadsheets/d/…">
        </label>
        <label>Link del script de la planilla (el de "Aplicación web", termina en /exec)
          <input name="salesUrl" type="url" value="${esc(cfg?.salesUrl ?? '')}" placeholder="https://script.google.com/macros/s/…/exec">
        </label>
        <label>Nombre de esta sucursal (igual que en la planilla)
          <input name="place" value="${esc(cfg?.place ?? '')}" maxlength="40" placeholder="Ej.: RIVADAVIA o PARQUE">
        </label>
        <label>PIN maestro (el que elegiste en la planilla: menú FATBOY → Elegir PIN maestro)
          <input name="master" class="pin-input" type="password" inputmode="numeric" maxlength="8">
        </label>
        <div class="row">
          <button class="btn primary" type="submit">GUARDAR Y AUTORIZAR ESTA PC</button>
          <button class="btn ghost" type="button" data-action="remote-setup-back">VOLVER</button>
        </div>
      </form>
      ${ui.setupError ? `<p class="error">${esc(ui.setupError)}</p>` : ''}
      ${ui.setupInfo ? `<p class="ok-text">${esc(ui.setupInfo)}</p>` : ''}
      <p class="muted small">Para desactivarlo, borrá los links y el nombre y guardá con el PIN maestro.</p>
    </section>`;
}

async function saveRemoteSetup(form) {
  const get = (name) => (form.elements[name]?.value ?? '').trim();
  const fail = (msg) => {
    ui.setupError = msg;
    ui.setupInfo = '';
    render();
  };
  const pin = get('master');
  if (!/^\d{4,8}$/.test(pin)) return fail('Poné el PIN maestro (4 a 8 números).');
  const linkText = get('link');
  const salesText = get('salesUrl');
  const place = lockPlaceKey(get('place'));

  // Desactivar: alcanza con el PIN maestro guardado en esta PC.
  if (!linkText && !salesText && !place) {
    if (ui.remoteLock?.salesUrl && !(await localMasterOk(pin))) return fail('PIN maestro incorrecto.');
    ui.remoteLock = { sheet: '', gid: '', place: '', salesUrl: '' };
    storeLockConfig(ui.remoteLock);
    storeOwnerAuth(null);
    ui.auth = null;
    if (ui.dir) await saveNow();
    ui.setupError = '';
    ui.setupInfo = 'Guardado. El bloqueo a distancia y el envío de ventas quedaron desactivados.';
    await refreshRemoteLock();
    return render();
  }

  const link = linkText ? parseSheetLink(linkText) : null;
  if (!link) return fail('Ese link no parece de una planilla de Google. Copialo desde "Compartir" → "Copiar vínculo".');
  const salesUrl = cleanSalesUrl(salesText);
  if (!salesUrl) return fail('Falta el link del script: el de "Aplicación web", que termina en /exec.');
  if (!place) return fail('Falta el nombre de esta sucursal.');
  const next = { ...link, place, salesUrl };

  ui.setupError = '';
  ui.setupInfo = 'Autorizando esta PC…';
  render();
  // El script revisa el PIN maestro y le da a esta PC su llave. Si esta PC
  // ya estaba autorizada para lo mismo, alcanza con el PIN guardado acá.
  const same = deviceAuthorized(next, ui.auth) && (await hashMasterPin(pin)) === ui.auth.master;
  if (!same) {
    const error = await authorizeDevice(next, pin);
    if (error) return fail(error);
  }
  ui.remoteLock = next;
  storeLockConfig(next);
  if (ui.dir) await saveNow();
  ui.setupInfo = same ? 'Guardado.' : `Listo: esta PC quedó autorizada para ${place}.`;
  render();
  await reportSales(true);
  ui.lockState = await checkRemoteLock(next);
  if (ui.lockState.error) ui.setupError = ui.lockState.error;
  else if (!ui.lockState.found) ui.setupError = `Se lee la planilla, pero no hay ninguna fila "${place}".`;
  if (!ui.dir) ui.setupError = 'Falta elegir la carpeta del kiosco: sin eso los kioscos no se enteran y no se pueden mandar las ventas.';
  else {
    const sent = storedSalesSent();
    if (sent.ok) ui.setupInfo += ' Ventas del mes enviadas a la planilla.';
    else if (!ui.setupError) ui.setupError = `Ventas: ${sent.error ?? 'no se pudieron leer los pedidos.'}`;
  }
  render();
  showRemoteLock();
}

showRemoteLock();
refreshRemoteLock();
setInterval(refreshRemoteLock, LOCK_CHECK_MS);

// Ventas del mes a la planilla: cada hora mientras el dashboard está abierto
// con la carpeta del kiosco (si falla, reintenta a los 10 minutos). Solo la PC
// autorizada: el script rechaza cualquier otra.
let reportingSales = false;
async function reportSales(force = false) {
  const cfg = ui.remoteLock;
  if (reportingSales || !salesReportActive(cfg) || !ui.dir || !deviceAuthorized(cfg, ui.auth)) return;
  const sent = storedSalesSent();
  const wait = sent.ok && sent.place === cfg.place && sent.url === cfg.salesUrl ? SALES_REPORT_MS : 10 * 60_000;
  if (!force && sent.at && Date.now() - sent.at < wait) return;
  reportingSales = true;
  try {
    // Si no se pueden leer los pedidos no se manda nada (no pisar con $ 0).
    if (!(await readOrders())) return;
    const payload = salesPayload(ui.orders);
    let res;
    try {
      res = await sendSalesReport(cfg, ui.auth.key, payload);
    } catch (err) {
      res = { ok: false, error: err?.message ?? String(err) };
    }
    storeSalesSent({ at: Date.now(), ok: Boolean(res.ok), error: res.ok ? '' : res.error || 'El script no anotó las ventas.', payload, place: cfg.place, url: cfg.salesUrl });
    if (res.motivo === 'no_autorizada') {
      // El dueño autorizó otra PC o la quitó desde la planilla: se traba.
      storeOwnerAuth(null);
      ui.auth = null;
      showRemoteLock();
    }
    if (ui.screen === 'remote-setup' && !root.contains(document.activeElement?.closest?.('form'))) render();
  } finally {
    reportingSales = false;
  }
}
setInterval(reportSales, 5 * 60_000);
setTimeout(reportSales, 30_000);

// Para pruebas.
window.__dashboard = { ui, saveNow, openFolder, reportSales };
