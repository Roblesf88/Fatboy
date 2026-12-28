// Pantalla de clientes FATBOY (pantalla.html, se abre con abrir-pantalla.bat).
//
// A la izquierda, los números de pedido EN ESPERA; a la derecha, los que están
// PARA RETIRAR; en el medio, imágenes que van cambiando. Lee los pedidos de los
// kioscos (pedidos-X-AAAA-MM.json) y lo que marca la cocina en el dashboard
// (retiros.json), en la carpeta del kiosco. Las imágenes se cargan con el
// mouse (aparece un botón al moverlo) y quedan en la carpeta
// `pantalla-imagenes`, así no se pierden si se borra el navegador.

import { ORDERS_FILE_RE, parseOrdersFile, monthKey } from './sales.js';
import { PICKUP_FILE, PICKUP_WINDOW_MS, emptyPickup, parsePickupFile, pickupBoard } from './pickup.js';
import { logoSvg } from './burger-art.js';
import { pickSharedFolder } from './folder-access.js';
import { serverFolder } from './http-folder.js';

const POLL_MS = 2000;
const IMAGES_DIR = 'pantalla-imagenes';
const IMAGE_RE = /\.(jpe?g|png|webp|gif)$/i;
const IMAGE_MAX_PX = 1920;
const SLIDE_KEY = 'fatboy.pantalla.segundos';
const SLIDE_CHOICES = [5, 8, 12, 20, 30];
const TOOLS_HIDE_MS = 4000;
const CALLOUT_MS = 6000;
const MAX_WAITING = 18;
const MAX_READY = 8;
let canUseFolder = typeof window.showDirectoryPicker === 'function';

const root = document.getElementById('app');
const ui = {
  dir: null,
  dirStatus: 'none', // none | prompt | ok | error
  orders: [],
  pickup: emptyPickup(),
  images: [], // [{ name, url }]
  slide: 0,
  slideSeconds: SLIDE_CHOICES.includes(Number(localStorage.getItem(SLIDE_KEY))) ? Number(localStorage.getItem(SLIDE_KEY)) : 8,
  loaded: false, // ya leyó los pedidos al menos una vez
  knownReady: null, // pedidos listos ya anunciados
  callouts: [], // números listos por anunciar en grande
  callout: null, // el que se está anunciando
  panel: false, // panel de imágenes abierto
  message: '',
  busy: '',
};

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------- carpeta del kiosco (IndexedDB guarda cuál es) ----------

function db(mode, fn) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('fatboy-pantalla', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      try {
        const tx = req.result.transaction('kv', mode);
        const r = fn(tx.objectStore('kv'));
        tx.oncomplete = () => resolve(r?.result);
        tx.onerror = () => reject(tx.error);
      } catch (err) {
        reject(err);
      }
    };
  });
}

async function connectSavedFolder() {
  // Abierta desde el servidor de la notebook: la carpeta es la del servidor.
  const served = await serverFolder();
  if (served) {
    canUseFolder = true;
    ui.dir = served;
    ui.dirStatus = 'ok';
    return afterConnect();
  }
  if (!canUseFolder) return render();
  try {
    ui.dir = (await db('readonly', (s) => s.get('dir'))) ?? null;
  } catch {}
  if (ui.dir) ui.dirStatus = (await ui.dir.queryPermission({ mode: 'readwrite' })) === 'granted' ? 'ok' : 'prompt';
  await afterConnect();
}

async function pickFolder() {
  const picked = await pickSharedFolder();
  if (!picked.dir) {
    ui.message = picked.message;
    return render();
  }
  const dir = picked.dir;
  const has = async (name) => dir.getFileHandle(name).then(() => true, () => false);
  if (!(await has('kiosco.html')) && !(await has('kiosco2.html')) && !(await has('kiosco3.html'))) {
    ui.message = `En "${dir.name}" no está kiosco.html. Elegí la carpeta del kiosco (la misma del dashboard).`;
    return render();
  }
  ui.dir = dir;
  // Si Chrome todavía no dio permiso para editar, se pide con PERMITIR.
  ui.dirStatus = picked.granted ? 'ok' : 'prompt';
  ui.message = '';
  try {
    await db('readwrite', (s) => s.put(dir, 'dir'));
  } catch {}
  await afterConnect();
}

async function grantFolder() {
  try {
    ui.dirStatus = (await ui.dir.requestPermission({ mode: 'readwrite' })) === 'granted' ? 'ok' : 'prompt';
  } catch {}
  await afterConnect();
}

async function afterConnect() {
  if (ui.dirStatus === 'ok') {
    await Promise.all([readOrders(), readImages()]);
  }
  render();
}

// ---------- pedidos ----------

async function readOrders() {
  if (ui.dirStatus !== 'ok') return;
  const months = new Set([monthKey(new Date()), monthKey(Date.now() - PICKUP_WINDOW_MS)]);
  const orders = [];
  try {
    for await (const handle of ui.dir.values()) {
      const m = handle.kind === 'file' && ORDERS_FILE_RE.exec(handle.name);
      if (m && months.has(m[2])) orders.push(...parseOrdersFile(await (await handle.getFile()).text()));
    }
    ui.orders = orders;
    ui.loaded = true;
  } catch (err) {
    if (err?.name === 'NotAllowedError') ui.dirStatus = 'prompt';
  }
  try {
    const saved = parsePickupFile(await (await (await ui.dir.getFileHandle(PICKUP_FILE)).getFile()).text());
    if (saved) ui.pickup = saved;
  } catch {}
}

function board() {
  return pickupBoard(ui.orders, ui.pickup);
}

// Anuncia en grande los que se acaban de marcar listos.
function announceNewReady(ready) {
  if (!ui.loaded) return; // al arrancar no anuncia los que ya estaban listos
  const keys = new Set(ready.map((o) => o.key));
  if (ui.knownReady) {
    const fresh = ready.filter((o) => !ui.knownReady.has(o.key)).reverse();
    if (fresh.length) {
      ui.callouts.push(...fresh.map((o) => o.number));
      if (!calloutTimer) nextCallout();
    }
  }
  ui.knownReady = keys;
}

let calloutTimer = null;
function nextCallout() {
  ui.callout = ui.callouts.shift() ?? null;
  showCallout();
  if (!ui.callout) {
    calloutTimer = null;
    return;
  }
  chime();
  calloutTimer = setTimeout(nextCallout, CALLOUT_MS);
}

function showCallout() {
  const box = document.getElementById('callout');
  if (!box) return;
  if (ui.callout) {
    box.innerHTML = `<div class="callout-card"><span>¡PEDIDO LISTO!</span><b>${esc(ui.callout)}</b><span>RETIRALO EN EL MOSTRADOR</span></div>`;
  }
  box.classList.toggle('on', Boolean(ui.callout));
}

function chime() {
  try {
    const ctx = (chime.ctx ??= new AudioContext());
    if (ctx.state === 'suspended') ctx.resume();
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = ctx.currentTime + i * 0.13;
      osc.type = 'square';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  } catch {}
}

// ---------- imágenes ----------

async function imagesDir(create = false) {
  return ui.dir.getDirectoryHandle(IMAGES_DIR, { create });
}

async function readImages() {
  if (ui.dirStatus !== 'ok') return;
  const found = [];
  try {
    const dir = await imagesDir();
    for await (const handle of dir.values()) {
      if (handle.kind === 'file' && IMAGE_RE.test(handle.name)) found.push(handle);
    }
  } catch {}
  found.sort((a, b) => a.name.localeCompare(b.name));
  const same = found.length === ui.images.length && found.every((h, i) => h.name === ui.images[i].name);
  if (same) return;
  const images = [];
  for (const handle of found) {
    try {
      const old = ui.images.find((img) => img.name === handle.name);
      images.push(old ?? { name: handle.name, url: URL.createObjectURL(await handle.getFile()) });
    } catch {}
  }
  for (const img of ui.images) if (!images.includes(img)) URL.revokeObjectURL(img.url);
  ui.images = images;
  if (ui.slide >= images.length) ui.slide = 0;
}

// Achica la imagen para que no pese de más (Full HD alcanza para un televisor).
async function shrink(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, IMAGE_MAX_PX / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size < 1_500_000) return { blob: file, ext: (file.name.match(IMAGE_RE)?.[1] ?? 'jpg').toLowerCase() };
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
  return { blob, ext: 'jpg' };
}

async function addImages(files) {
  if (ui.dirStatus !== 'ok' || !files.length) return;
  ui.busy = 'Cargando imágenes…';
  render();
  let failed = 0;
  const dir = await imagesDir(true);
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  let n = 0;
  for (const file of files) {
    try {
      const { blob, ext } = await shrink(file);
      const name = `${stamp}-${String(++n).padStart(2, '0')}.${ext}`;
      const out = await (await dir.getFileHandle(name, { create: true })).createWritable();
      await out.write(blob);
      await out.close();
    } catch {
      failed++;
    }
  }
  ui.busy = '';
  ui.message = failed ? `${failed} archivo${failed === 1 ? '' : 's'} no se pudo cargar. Probá con JPG o PNG.` : '';
  await readImages();
  render();
}

async function removeImage(name) {
  try {
    await (await imagesDir()).removeEntry(name);
  } catch {}
  await readImages();
  render();
}

// ---------- dibujo ----------

function numbersHtml(list, max, cls) {
  const shown = list.slice(0, max);
  const more = list.length - shown.length;
  return (
    shown.map((o, i) => `<li class="${cls} ${i === 0 && cls === 'ready-num' ? 'newest' : ''}">${esc(o.number)}</li>`).join('') +
    (more > 0 ? `<li class="more">+${more} más</li>` : '')
  );
}

function renderBoard() {
  const { waiting, ready } = board();
  const w = document.getElementById('waiting');
  const r = document.getElementById('ready');
  if (w) w.innerHTML = waiting.length ? numbersHtml(waiting, MAX_WAITING, 'wait-num') : '<li class="none">—</li>';
  if (r) r.innerHTML = ready.length ? numbersHtml(ready, MAX_READY, 'ready-num') : '<li class="none">—</li>';
  announceNewReady(ready);
}

function slidesHtml() {
  if (!ui.images.length) {
    return `<div class="slide-empty">${logoSvg(420)}<p>¡GRACIAS POR ELEGIRNOS!</p></div>`;
  }
  return ui.images
    .map(
      (img, i) =>
        `<div class="slide ${i === ui.slide ? 'on' : ''}"><img class="slide-bg" src="${img.url}" alt=""><img class="slide-fg" src="${img.url}" alt=""></div>`,
    )
    .join('');
}

function setupHtml() {
  if (ui.dirStatus === 'ok') return '';
  const body = !canUseFolder
    ? '<p>Esta pantalla necesita <b>Google Chrome</b>. Abrila con <b>abrir-pantalla.bat</b>.</p>'
    : ui.dirStatus === 'prompt'
    ? `<p>Chrome necesita permiso para leer la carpeta <b>${esc(ui.dir?.name ?? '')}</b>.</p>
       <button class="btn primary" data-act="grant">PERMITIR</button>
       <p class="small">Si Chrome ofrece <b>"Permitir en cada visita"</b>, elegilo y no lo vuelve a preguntar.</p>
       <button class="btn" data-act="pick">ELEGIR OTRA CARPETA</button>`
    : `<p>Elegí la carpeta del kiosco, donde están <b>kiosco.html</b> y <b>dashboard.html</b>. De ahí salen los números de pedido, y ahí se guardan las imágenes.</p>
       <button class="btn primary" data-act="pick">ELEGIR CARPETA</button>
       <p class="small">Cuando Chrome pregunte, tocá <b>"Ver archivos"</b> y después <b>"Guardar cambios"</b>. Se hace una sola vez.</p>`;
  return `
    <div class="setup">
      <div class="setup-card">
        <h2>PANTALLA DE PEDIDOS</h2>
        ${body}
        ${ui.message ? `<p class="error">${esc(ui.message)}</p>` : ''}
      </div>
    </div>`;
}

function panelHtml() {
  if (!ui.panel || ui.dirStatus !== 'ok') return '';
  const thumbs = ui.images
    .map(
      (img) => `
      <li>
        <img src="${img.url}" alt="">
        <div class="thumb-actions">
          <button data-act="remove" data-name="${esc(img.name)}" class="danger" title="Borrar">✕</button>
        </div>
      </li>`,
    )
    .join('');
  return `
    <div class="panel">
      <div class="panel-card">
        <div class="panel-head">
          <h2>IMÁGENES <small>${ui.images.length}</small></h2>
          <button class="btn" data-act="close">CERRAR</button>
        </div>
        <div class="panel-row">
          <label class="btn primary">+ CARGAR IMÁGENES<input type="file" accept="image/*" multiple data-act="upload" hidden></label>
          <label class="field">Cambiar cada
            <select data-act="seconds">${SLIDE_CHOICES.map((s) => `<option value="${s}" ${s === ui.slideSeconds ? 'selected' : ''}>${s} segundos</option>`).join('')}</select>
          </label>
          <span class="small">Carpeta: <b>${esc(ui.dir?.name ?? '')}</b> <button class="link" data-act="pick">cambiar</button></span>
        </div>
        ${ui.busy ? `<p class="busy">${esc(ui.busy)}</p>` : ''}
        ${ui.message ? `<p class="error">${esc(ui.message)}</p>` : ''}
        ${ui.images.length ? `<ul class="thumbs">${thumbs}</ul>` : '<p class="small">Todavía no hay imágenes: mientras tanto se ve el logo.</p>'}
        <p class="small">Van cambiando en el orden en que se cargaron. El espacio del medio es casi cuadrado: las imágenes cuadradas o verticales lo llenan; las horizontales se ven enteras, con el fondo difuminado.</p>
        <p class="small">Se guardan en la carpeta <b>${IMAGES_DIR}</b>, junto al kiosco. Para salir de la pantalla completa: Alt+F4.</p>
      </div>
    </div>`;
}

function render() {
  root.innerHTML = `
    <div class="screen">
      <header class="marquee">
        <div class="brand">${logoSvg(84)}<span>FATBOY</span></div>
        <div class="clock" id="clock"></div>
      </header>
      <section class="col col-waiting">
        <h2>EN ESPERA</h2>
        <ul id="waiting" class="nums"></ul>
      </section>
      <section class="slides" id="slides">${slidesHtml()}</section>
      <section class="col col-ready">
        <h2>PARA RETIRAR</h2>
        <ul id="ready" class="nums"></ul>
      </section>
      <div id="callout" class="callout"></div>
      <div class="tools">
        ${ui.dirStatus === 'ok' ? '<button class="btn primary" data-act="open">🖼 CARGAR IMÁGENES</button>' : ''}
        <button class="btn" data-act="fullscreen">PANTALLA COMPLETA</button>
      </div>
      ${panelHtml()}
      ${setupHtml()}
    </div>`;
  renderBoard();
  renderClock();
  showCallout();
}

function renderClock() {
  const el = document.getElementById('clock');
  if (el) el.textContent = new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
}

function renderSlides() {
  const box = document.getElementById('slides');
  if (box) box.innerHTML = slidesHtml();
}

// ---------- ciclos ----------

let polling = false;
setInterval(async () => {
  renderClock();
  if (ui.dirStatus !== 'ok' || polling) return;
  polling = true;
  await readOrders();
  polling = false;
  if (ui.dirStatus !== 'ok') return render();
  renderBoard();
}, POLL_MS);

// Las imágenes se vuelven a leer cada tanto, por si se cargaron desde otra PC.
setInterval(async () => {
  if (ui.dirStatus !== 'ok' || ui.panel) return;
  const before = ui.images;
  await readImages();
  if (ui.images !== before) renderSlides();
}, 60_000);

let slideTimer = null;
function scheduleSlide() {
  clearTimeout(slideTimer);
  slideTimer = setTimeout(() => {
    if (ui.images.length > 1) {
      const slides = document.querySelectorAll('#slides .slide');
      slides[ui.slide]?.classList.remove('on');
      ui.slide = (ui.slide + 1) % ui.images.length;
      slides[ui.slide]?.classList.add('on');
    }
    scheduleSlide();
  }, ui.slideSeconds * 1000);
}

// El botón de imágenes y el puntero aparecen solo al mover el mouse.
let idleTimer = null;
function wake() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => !ui.panel && document.body.classList.add('idle'), TOOLS_HIDE_MS);
}
for (const type of ['mousemove', 'pointerdown', 'keydown']) window.addEventListener(type, wake);

root.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn || btn.tagName === 'INPUT' || btn.tagName === 'SELECT') return;
  switch (btn.dataset.act) {
    case 'pick':
      return pickFolder();
    case 'grant':
      return grantFolder();
    case 'open':
      ui.panel = true;
      ui.message = '';
      return render();
    case 'close':
      ui.panel = false;
      ui.message = '';
      render();
      return wake();
    case 'remove':
      if (!window.confirm('¿Borrar esta imagen de la pantalla?')) return;
      return removeImage(btn.dataset.name);
    case 'fullscreen':
      if (document.fullscreenElement) return document.exitFullscreen();
      return document.documentElement.requestFullscreen?.().catch(() => {});
  }
});

root.addEventListener('change', (e) => {
  const act = e.target.dataset.act;
  if (act === 'upload') {
    const files = [...e.target.files];
    e.target.value = '';
    return addImages(files);
  }
  if (act === 'seconds') {
    ui.slideSeconds = Number(e.target.value);
    try {
      localStorage.setItem(SLIDE_KEY, String(ui.slideSeconds));
    } catch {}
    scheduleSlide();
  }
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && ui.panel) {
    ui.panel = false;
    render();
  }
});

render();
wake();
scheduleSlide();
connectSavedFolder();

// Para pruebas.
window.__pantalla = { ui, render, renderBoard };
