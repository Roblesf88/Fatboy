// Punto de entrada del navegador: conecta estado, controles y pantalla.

import { createSoundPlayer, soundFor } from './sound.js';
import { createMusicPlayer, trackFor } from './music.js';
import { makeOrderRecord, monthKey, ordersFile, serializeOrders, parseOrdersFile } from './sales.js';
import { MENU, SIZES } from './menu.js';
import {
  createState,
  handleInput,
  tick,
  optionsFor,
  cartTotal,
  itemPrice,
  describeItem,
  formatPrice,
  secondsUntilIdle,
  sizeOptions,
  startingPrice,
  nextOrderCounter,
  formatOrderNumber,
  assignOrderNumber,
  paymentEvent,
  asP2,
  EXTRAS_DONE,
} from './kiosk.js';
import { attachInputs, loadP2Buttons, saveP2Buttons, padPlayerSnapshot, padPlayers, P2_INPUTS, DEFAULT_P2_BUTTONS } from './input.js';
import { pickSharedFolder } from './folder-access.js';
import { serverFolder } from './http-folder.js';
import { isWebKiosk, cleanWebKey, loadWebKey, saveWebKey, webFolder } from './web-folder.js';
import { MENU_FILE, MENU_GLOBAL, normalizeMenu, menuFingerprint, parseMenuFile, readSettings } from './menu-store.js';
import { SALES_GLOBAL, KIOSK_LETTERS, salesFile, applyStock, recordSale, serializeSales, parseSalesFile, emptySales } from './stock.js';
import { burgerSvg, logoSvg } from './burger-art.js';
import {
  HOLD_UP_MS,
  DIGIT_PAUSE_MS,
  CHECK_PAUSE_MS,
  MAX_DIGITS,
  createCodeEntry,
  codeTap,
  codeTick,
  enteredNumber,
  tapsToDigit,
  findRecentOrder,
  checkCode,
  orderKey,
} from './secret.js';
import { createGame } from './game.js';
import { newPaymentRef, qrSvg, qrAvailable, createQrOrder, checkQrOrder, loadPending, savePending, pendingEntry } from './qr-pay.js';
import { LOCK_CHECK_MS, remoteLockActive, storedLockConfig, storeLockConfig, storedLockState, isLockedNow, checkRemoteLock } from './remote-lock.js';

const root = document.getElementById('app');

// Letra del kiosco para los números de pedido: kiosco.html = A, kiosco2.html = B,
// kiosco3.html y la página de internet = C.
// En desarrollo se puede elegir con ?kiosco=B.
const KIOSK_LETTER = (
  globalThis.FATBOY_KIOSK_LETTER ||
  new URLSearchParams(location.search).get('kiosco') ||
  'A'
).toUpperCase();
const COUNTER_KEY = `fatboy.pedido.${KIOSK_LETTER}`;

function takeOrderNumber() {
  let previous = 0;
  try {
    previous = Number.parseInt(localStorage.getItem(COUNTER_KEY), 10);
  } catch {}
  const counter = nextOrderCounter(previous);
  try {
    localStorage.setItem(COUNTER_KEY, String(counter));
  } catch {}
  return formatOrderNumber(KIOSK_LETTER, counter);
}
// Numeración: el dashboard puede pedir reiniciarla (menu-datos.js trae la
// fecha del pedido en `orderReset`). Cada kiosco lo aplica una sola vez.
const RESET_KEY = `fatboy.reinicio.${KIOSK_LETTER}`;
function applyOrderReset(data) {
  const { orderReset } = readSettings(data);
  if (!orderReset) return;
  try {
    if (localStorage.getItem(RESET_KEY) === orderReset) return;
    localStorage.setItem(COUNTER_KEY, '0');
    localStorage.setItem(RESET_KEY, orderReset);
  } catch {}
}

// Menú: el que guardó el dashboard en menu-datos.js (si existe) o el de
// src/menu.js.
let musicSettings = readSettings(null).music;
// Bloqueo a distancia: ajustes de menu-datos.js o, si no dice nada, los
// últimos conocidos en esta PC.
let lockConfig = storedLockConfig();
let kioskLocked = false;
function savedMenu() {
  const data = globalThis[MENU_GLOBAL];
  if (!data || typeof data !== 'object') return null;
  try {
    const menu = normalizeMenu(data, MENU);
    applyOrderReset(data);
    musicSettings = readSettings(data).music;
    const lock = readSettings(data).remoteLock;
    if (lock) {
      lockConfig = lock;
      storeLockConfig(lock);
    }
    return menu;
  } catch {
    return null;
  }
}

// Stock: ventas propias (guardadas en esta PC y en ventas-X.js) y las de los
// otros kioscos (leídas de sus ventas-X.js).
const SALES_KEY = `fatboy.ventas.${KIOSK_LETTER}`;
function loadOwnSales() {
  try {
    const data = JSON.parse(localStorage.getItem(SALES_KEY));
    if (data && typeof data.sold === 'object') return { sold: data.sold };
  } catch {}
  return emptySales();
}
let baseMenu = savedMenu() ?? MENU;
let ownSales = loadOwnSales();
const otherSales = {};

function currentMenu() {
  return applyStock(baseMenu, { ...otherSales, [KIOSK_LETTER]: ownSales });
}

let state = createState(currentMenu(), Date.now());
// Hay un menú nuevo esperando a que el kiosco vuelva al inicio.
let menuChanged = false;
// Carpeta para ventas-X.js y panel de configuración (ver más abajo).
let salesDir = null;
let dirStatus = 'none'; // none | prompt | ok | error
let setupOpen = false;
let setupMessage = '';
// Música de fondo (calma en el inicio, aventura mientras se compra). El
// volumen y el apagado se manejan desde el dashboard. ?sonido=0 la silencia.
const music =
  new URLSearchParams(location.search).get('sonido') === '0'
    ? { setTrack() {}, setSettings() {}, wake() {} }
    : createMusicPlayer(window);
music.setSettings(musicSettings);

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const STEP_TITLES = {
  size: 'ELEGÍ EL TAMAÑO',
  side: 'ELEGÍ EL ACOMPAÑAMIENTO',
  sauce: 'ELEGÍ TU SALSA',
  drink: 'ELEGÍ LA BEBIDA',
  extra: 'EXTRAS · HASTA 2',
};

function maxPatties(burger) {
  const sizes = sizeOptions(burger);
  return Math.max(...sizes.map((s) => s.patties), 1);
}

// Foto cargada desde el dashboard, o la ilustración generada si no hay.
function art(item, color, patties, size) {
  if (item.image) return `<img class="item-photo" src="${esc(item.image)}" alt="" style="width:${size / 19}rem">`;
  return burgerSvg({ color, patties, size });
}

function statBars(stats) {
  return Object.entries(stats)
    .map(
      ([name, value]) => `
      <div class="stat">
        <span class="stat-name">${esc(name.toUpperCase())}</span>
        <span class="stat-bar">${'<i class="on"></i>'.repeat(value)}${'<i></i>'.repeat(5 - value)}</span>
      </div>`,
    )
    .join('');
}

function renderTimer(now) {
  const secs = secondsUntilIdle(state, now);
  return `<div class="timer ${secs <= 10 ? 'warn' : ''}">${String(secs).padStart(2, '0')}</div>`;
}

function renderAttract() {
  return `
    <section class="screen attract">
      <div class="neon-frame"></div>
      ${logoSvg(380)}
      <h1 class="press-start">PRESIONÁ CUALQUIER BOTÓN</h1>
      <p class="tagline">ARMÁ TU PEDIDO · PAGÁ ACÁ · RETIRÁ EN EL MOSTRADOR</p>
      <p class="hashtag">#POSTA</p>
      ${renderSetupBanner()}
    </section>`;
}

// Burger que tiene marcada un jugador (en la grilla o la que está armando).
function activeIndexOf(view, burgers) {
  if (view.screen === 'select') return view.cursor;
  return burgers.findIndex((b) => b.id === view.draft?.burgerId);
}

function renderFighter(active, player) {
  return `
        <div class="fighter ${player === 2 ? 'fighter-2p' : ''}" style="--c:${active.color}">
          ${state.p2 ? `<span class="player-tag p${player}-tag">${player}P</span>` : ''}
          <div class="fighter-art">${art(active, active.color, maxPatties(active), 360)}</div>
          <div class="fighter-name">${esc(active.name)}</div>
          <div class="fighter-tagline">${esc(active.tagline)}</div>
          <div class="stats">${statBars(active.stats)}</div>
          <div class="fighter-price">desde <b>${formatPrice(startingPrice(active))}</b></div>
        </div>`;
}

// Aviso bien visible (solo en la pantalla de inicio) cuando hay stock cargado
// y este kiosco no puede compartir sus ventas. Se toca con el mouse.
function renderSetupBanner() {
  if (dirStatus === 'ok') return '';
  if (isWebKiosk()) {
    return `
      <div class="setup-banner">
        <b>⚠ KIOSCO ${esc(KIOSK_LETTER)} SIN CONEXIÓN</b>
        <span>Los pedidos se imprimen igual y llegan al dashboard cuando vuelva internet. Se reconecta solo.</span>
      </div>`;
  }
  const text =
    dirStatus === 'prompt'
      ? `KIOSCO ${esc(KIOSK_LETTER)}: FALTA DAR PERMISO A LA CARPETA`
      : `KIOSCO ${esc(KIOSK_LETTER)} SIN CONECTAR A LA CARPETA`;
  return `
      <button class="setup-banner" data-setup="${dirStatus === 'prompt' ? 'grant' : 'open'}">
        <b>⚠ ${text}</b>
        <span>Las ventas y el stock de este kiosco no llegan al dashboard ni a los otros kioscos. Hacé clic acá con el mouse para conectarlo.</span>
      </button>`;
}

function renderSelect(now) {
  const burgers = optionsFor({ ...state, screen: 'select' });
  const p2 = state.p2 ? asP2(state) : null;
  const activeIndex = activeIndexOf(state, burgers);
  const active2 = p2 ? activeIndexOf(p2, burgers) : -1;
  const active = burgers[Math.max(0, activeIndex)];
  const cells = burgers
    .map((b, i) => {
      const classes = ['cell'];
      if (i === activeIndex) classes.push('active');
      if (i === active2) classes.push('active-2p');
      if (b.available === false) classes.push('soldout');
      return `
        <div class="${classes.join(' ')}" style="--c:${b.color}">
          ${i === activeIndex ? '<span class="p1">1P</span>' : ''}
          ${i === active2 ? '<span class="p2">2P</span>' : ''}
          ${art(b, b.color, maxPatties(b), 120)}
          <span class="cell-name">${esc(b.name)}</span>
          ${b.available === false ? '<span class="soldout-tag">AGOTADO</span>' : ''}
        </div>`;
    })
    .join('');

  const toast = (view, side) =>
    view.message ? `<div class="toast ${side ?? ''}">${esc(view.message)}</div>` : '';

  return `
    <section class="screen select ${p2 ? 'versus' : ''}">
      <header class="hud">
        <div class="hud-title">${p2 ? '1P VS 2P' : 'ELEGÍ TU BURGER'}</div>
        ${renderTimer(now)}
        <div class="hud-logo">${logoSvg(84)}</div>
      </header>
      <div class="arena ${p2 ? 'versus' : ''}">
        ${renderFighter(active, 1)}
        <div class="grid">${cells}</div>
        ${p2 ? renderFighter(burgers[Math.max(0, active2)], 2) : ''}
      </div>
      ${toast(state, p2 ? 'left' : null)}
      ${p2 ? toast(p2, 'right') : ''}
      ${STEP_TITLES[state.screen] ? renderStep(state, p2 ? 'left' : null) : ''}
      ${p2 && STEP_TITLES[p2.screen] ? renderStep(p2, 'right') : ''}
      ${renderCartBar()}
      ${renderControlsHint()}
      ${p2 ? '' : '<div class="join-2p">2P · APRETÁ AVANZAR PARA SUMARTE</div>'}
    </section>`;
}

// Subventana de tamaño / acompañamiento / bebida. Con 2P, cada jugador tiene
// la suya centrada en su mitad (side = 'left' | 'right').
function renderStep(view, side = null) {
  const options = optionsFor(view);
  const burger = view.menu.burgers.find((b) => b.id === view.draft.burgerId);
  const size = SIZES.find((s) => s.id === view.draft.sizeId);
  const summary = [burger.name, size && size.id !== 'unica' ? size.name : null].filter(Boolean).join(' · ');
  const items = options
    .map((o, i) => {
      const classes = ['option'];
      if (i === view.cursor) classes.push('active');
      if (o.available === false) classes.push('soldout');
      if (o.selected) classes.push('selected');
      if (o.id === EXTRAS_DONE) classes.push('done-row');
      let visual = '';
      // Extras: casillero que se marca con el botón 1.
      if (view.screen === 'extra' && o.id !== EXTRAS_DONE) visual = `<span class="check">${o.selected ? '✔' : ''}</span>`;
      else if (view.screen === 'size') visual = `<span class="option-art">${burgerSvg({ color: burger.color, patties: o.patties, size: 90 })}</span>`;
      else if (o.image) visual = `<span class="option-art">${art(o, burger.color, 1, 60)}</span>`;
      const price = view.screen === 'size' ? formatPrice(o.price) : o.price > 0 ? `+ ${formatPrice(o.price)}` : '';
      return `
        <li class="${classes.join(' ')}">
          ${visual}
          <span class="option-name">${esc(o.name)}</span>
          <span class="option-price">${o.available === false ? 'SIN STOCK' : price}</span>
        </li>`;
    })
    .join('');
  const tag = side ? `<span class="player-tag ${side === 'right' ? 'p2-tag' : 'p1-tag'}">${side === 'right' ? '2P' : '1P'}</span>` : '';
  return `
    <div class="step-backdrop ${side ? `half ${side}` : ''}">
      <div class="step" style="--c:${burger.color}">
        ${tag}
        <div class="step-kicker">${esc(summary)}</div>
        <h2>${STEP_TITLES[view.screen]}</h2>
        <ul class="options ${view.screen === 'size' ? 'sizes' : ''}">${items}</ul>
      </div>
    </div>`;
}

function renderCartBar() {
  const isCart = state.screen === 'cart';
  if (!isCart && state.cart.length === 0) return '';
  const lines = state.cart
    .map((item) => `<li><span>${esc(describeItem(state.menu, item))}</span><b>${formatPrice(itemPrice(state.menu, item))}</b></li>`)
    .join('');
  const labels = { otra: 'OTRA', pagar: 'PAGAR', cancelar: 'CANCELAR' };
  const actions = isCart
    ? `<div class="cart-actions">${optionsFor(state)
        .map(
          (o, i) =>
            `<span class="cart-action ${o.id} ${i === state.cursor ? 'active' : ''} ${o.available === false ? 'disabled' : ''}">${labels[o.id]}</span>`,
        )
        .join('')}</div>`
    : '';
  return `
    <footer class="cart-bar ${isCart ? 'open' : ''} ${state.p2 ? 'shared' : ''}">
      <div class="cart-head">
        <span>TU PEDIDO · ${state.cart.length} ${state.cart.length === 1 ? 'ÍTEM' : 'ÍTEMS'}</span>
        <span class="cart-total">TOTAL ${formatPrice(cartTotal(state))}</span>
      </div>
      ${isCart ? `<ul class="cart-lines">${lines}</ul>${actions}` : ''}
    </footer>`;
}

function renderCheckout(now) {
  const subs = { finalizar: 'Imprimí tu ticket y pagá en la caja', qr: 'Pagá acá con tu celular' };
  const options = optionsFor(state)
    .map((o, i) => {
      const classes = ['pay-option', o.id];
      if (i === state.cursor) classes.push('active');
      if (o.available === false) classes.push('disabled');
      return `
        <div class="${classes.join(' ')}">
          <span class="pay-name">${esc(o.name)}</span>
          ${o.available === false ? '<span class="pay-soon">PRÓXIMAMENTE</span>' : `<span class="pay-sub">${subs[o.id]}</span>`}
        </div>`;
    })
    .join('');
  return `
    <section class="screen checkout">
      <header class="hud">
        <div class="hud-title">PAGO</div>
        ${renderTimer(now)}
        <div class="hud-logo">${logoSvg(84)}</div>
      </header>
      <div class="checkout-body">
        <div class="checkout-total">TOTAL<br><b>${formatPrice(cartTotal(state))}</b></div>
        <div class="pay-options">${options}</div>
        <p class="hint"><span class="btn b1">1</span> ELEGIR <span class="btn b2">2</span> VOLVER AL PEDIDO</p>
      </div>
      ${state.message ? `<div class="toast">${esc(state.message)}</div>` : ''}
    </section>`;
}

function renderQr(now) {
  const { phase, qr, total } = state.payment;
  const notice = (title, text, hint = '') => `
        <div class="qr-notice">
          <h2>${title}</h2>
          <p>${text}</p>
          ${hint ? `<p class="hint"><span class="btn b1">1</span> ${hint}</p>` : ''}
        </div>`;
  const body = {
    creating: () => notice('GENERANDO TU QR', 'Un segundo…'),
    waiting: () => `
        <div class="qr-code">${qrSvg(qr)}</div>
        <div class="qr-side">
          <div class="checkout-total">TOTAL<br><b>${formatPrice(total)}</b></div>
          <ol class="qr-steps">
            <li>Abrí la app de tu <b>banco o billetera</b></li>
            <li><b>Escaneá</b> este código</li>
            <li>Pagá con <b>dinero en cuenta o débito</b></li>
          </ol>
          <p class="qr-wait">ESPERANDO TU PAGO</p>
          <p class="hint"><span class="btn b2">2</span> CANCELAR</p>
        </div>`,
    cancelling: () => notice('REVISANDO EL PAGO', 'Si ya pagaste, tu número aparece en unos segundos.'),
    unknown: () => notice('NO PUDIMOS CONFIRMAR EL PAGO', 'Avisá en la caja. Si ya pagaste, <b>no pagues de nuevo</b>.', 'SALIR'),
    error: () => notice('EL QR NO ESTÁ DISPONIBLE', 'No se cobró nada. Podés pagar en la caja.', 'VOLVER'),
  }[phase]();
  return `
    <section class="screen checkout">
      <header class="hud">
        <div class="hud-title">PAGO CON QR</div>
        ${phase === 'waiting' ? renderTimer(now) : '<div></div>'}
        <div class="hud-logo">${logoSvg(84)}</div>
      </header>
      <div class="checkout-body qr-body">${body}</div>
    </section>`;
}

function renderDone() {
  const { order } = state;
  const steps = order?.paid
    ? 'Tu pago está <b>confirmado</b>. Retirá tu <b>ticket</b><br>y esperá que llamemos a tu número.'
    : 'Retirá tus <b>2 tickets</b>, pagá en la <b>caja</b><br>y guardá el sellado para retirar tu pedido.';
  return `
    <section class="screen done">
      <div class="neon-frame"></div>
      <div class="done-kicker">¡PEDIDO LISTO!</div>
      <div class="done-label">TU NÚMERO</div>
      <div class="done-number">${esc(order?.number ?? '')}</div>
      <p class="done-steps">${steps}</p>
      <p class="hashtag">#POSTA</p>
    </section>`;
}

// Ticket impreso: dos copias iguales (caja y cliente).
function ticketHtml(order, menu) {
  const date = new Date(order.createdAt || Date.now());
  const when = date.toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });
  const lines = order.items
    .map((item) => `<tr><td>${esc(describeItem(menu, item))}</td><td class="r">${formatPrice(itemPrice(menu, item))}</td></tr>`)
    .join('');
  return `
    <div class="ticket">
      <div class="t-brand">FATBOY BURGERS</div>
      <div class="t-sub">Top Quality · American Style</div>
      <div class="t-label">PEDIDO</div>
      <div class="t-number">${esc(order.number)}</div>
      <div class="t-meta">${esc(when)} · Kiosco ${esc(KIOSK_LETTER)}</div>
      <table class="t-items">${lines}</table>
      <div class="t-total"><span>TOTAL</span><span>${formatPrice(order.total)}</span></div>
      ${
        order.paid
          ? `<div class="t-paid">PAGADO CON QR</div><div class="t-meta">Mercado Pago · ${esc(order.paid.id)}</div>`
          : '<div class="t-pay">PAGAR EN CAJA</div><div class="t-stamp">SELLO PAGADO</div>'
      }
      <div class="t-foot">#POSTA</div>
    </div>`;
}

function printOrder(order, menu) {
  let area = document.getElementById('print-area');
  if (!area) {
    area = document.createElement('div');
    area.id = 'print-area';
    document.body.appendChild(area);
  }
  area.innerHTML = ticketHtml(order, menu) + ticketHtml(order, menu);
  // Con Chrome abierto con --kiosk-printing (ver iniciar-kiosco.bat) imprime
  // directo en la impresora predeterminada, sin diálogo.
  setTimeout(() => window.print(), 50);
}

function renderControlsHint() {
  return `<div class="controls-hint"><span class="btn b1">1</span> ELEGIR <span class="btn b2">2</span> VOLVER</div>`;
}

const FRAME_BLINK_MS = 900; // igual que frame-blink en styles.css
let lastHtml = '';
function render() {
  if (kioskLocked) return;
  const now = Date.now();
  let html;
  switch (state.screen) {
    case 'attract':
      html = renderAttract();
      break;
    case 'checkout':
      html = renderCheckout(now);
      break;
    case 'qr':
      html = renderQr(now);
      break;
    case 'done':
      html = renderDone();
      break;
    default:
      html = renderSelect(now);
  }
  // Nada cambió: no se toca la pantalla (redibujarla hace titilar el cuadro).
  if (html === lastHtml && root.dataset.screen === state.screen) return;
  const stepWasOpen = root.dataset.screen === state.screen && Boolean(root.querySelector('.step'));
  root.innerHTML = html;
  lastHtml = html;
  // El cuadro de opciones solo hace su animación de entrada al abrirse.
  // Si ya estaba abierto (moviste el cursor), queda quieto y el contorno
  // sigue parpadeando al mismo ritmo, sin reiniciarse.
  const step = root.querySelector('.step');
  if (step) {
    if (stepWasOpen) step.classList.add('stay');
    step.style.setProperty('--blink-delay', `-${now % FRAME_BLINK_MS}ms`);
  }
  root.dataset.screen = state.screen;
  music.setTrack(game ? 'trepada' : trackFor(state.screen));
}

// Lo que sigue a un pedido con número: stock, registro de ventas y tickets.
function finishOrder(order, menu) {
  registerSale(order.items, menu);
  recordOrder(order, menu);
  printOrder(order, menu);
}

// `force`: un pago confirmado se aplica aunque esté abierta la configuración.
function update(next, force = false) {
  if (next === state) return;
  if (setupOpen && !force) return;
  if (next.qrReady !== qrReady) next = { ...next, qrReady };
  if (next.screen === 'qr' && !next.payment.ref) {
    next = { ...next, payment: { ...next.payment, ref: newPaymentRef(KIOSK_LETTER) } };
    requestQr(next);
  }
  if (menuChanged && next.screen === 'attract') {
    next = { ...next, menu: currentMenu(), cursor: 0 };
    menuChanged = false;
  }
  if (next.screen === 'done' && next.order && !next.order.number) {
    next = assignOrderNumber(next, takeOrderNumber());
    state = next;
    render();
    finishOrder(next.order, next.menu);
    return;
  }
  state = next;
  render();
}

// ---------- pago con QR (ver qr-pay.js y servidor.ps1) ----------
// Cada QR creado queda anotado en esta PC hasta que Mercado Pago dice que se
// pagó, se canceló o venció. Así, si el kiosco se reinicia o se corta
// internet justo después del pago, el pedido igual sale.

const QR_POLL_MS = 3000;
const QR_BACKGROUND_MS = 15_000;
let qrReady = false;
let pendingQr = loadPending(KIOSK_LETTER);

function setPending(list) {
  pendingQr = list;
  savePending(KIOSK_LETTER, list);
}

function applyPayment(ref, event) {
  const next = paymentEvent(state, ref, event, Date.now());
  if (next === state) return false;
  withSound(null, () => update(next, true));
  return true;
}

async function requestQr({ payment, cart, menu }) {
  const { ref, total } = payment;
  try {
    const { id, qr } = await createQrOrder({ kiosk: KIOSK_LETTER, ref, amount: total });
    setPending([...pendingQr, pendingEntry({ ref, id, items: cart, total, menu })]);
    applyPayment(ref, { type: 'ready', id, qr });
  } catch {
    applyPayment(ref, { type: 'failed' });
  }
}

async function checkPending(entry) {
  const onScreen = state.screen === 'qr' && state.payment.ref === entry.ref;
  // Solo se deja vivo el QR que se está mostrando.
  const cancel = !onScreen || state.payment.phase !== 'waiting';
  const result = await checkQrOrder(entry.id, { cancel });
  if (result.status === 'pending') return;
  setPending(pendingQr.filter((e) => e.ref !== entry.ref));
  if (result.status === 'cancelled') {
    applyPayment(entry.ref, { type: 'cancelled' });
    return;
  }
  const paid = { type: 'paid', id: entry.id, method: result.method };
  if (applyPayment(entry.ref, paid)) return;
  // Se pagó pero la pantalla ya no estaba: el pedido sale igual.
  finishOrder(
    {
      number: takeOrderNumber(),
      items: entry.items,
      total: entry.total,
      createdAt: Date.now(),
      paid: { by: 'qr', id: entry.id, method: result.method },
    },
    entry.menu,
  );
}

let qrBusy = false;
let lastBackgroundCheck = 0;
setInterval(async () => {
  if (qrBusy || !pendingQr.length) return;
  qrBusy = true;
  try {
    const active = state.screen === 'qr' ? pendingQr.find((e) => e.ref === state.payment.ref) : null;
    if (active) {
      await checkPending(active);
    } else if (Date.now() - lastBackgroundCheck >= QR_BACKGROUND_MS) {
      lastBackgroundCheck = Date.now();
      for (const entry of pendingQr) await checkPending(entry);
    }
  } catch (err) {
    console.error(err); // sin conexión: se reintenta
  } finally {
    qrBusy = false;
  }
}, QR_POLL_MS);

async function refreshQrReady() {
  const ready = await qrAvailable(KIOSK_LETTER);
  if (ready === qrReady) return;
  qrReady = ready;
  state = { ...state, qrReady };
  if (state.screen === 'checkout') render();
}
refreshQrReady();
setInterval(refreshQrReady, 30_000);

// Sonidos arcade: se elige el sonido comparando el estado antes y después.
// Con ?sonido=0 en la dirección se silencia.
const sound = new URLSearchParams(location.search).get('sonido') === '0' ? { play() {} } : createSoundPlayer(window);
function soundForPlayer(prev, next, input, player) {
  if (player !== 2) return soundFor(prev, next, input);
  if (!prev.p2 && next.p2) return 'coin'; // 2P se suma
  if (prev.p2 && !next.p2) return next.screen === prev.screen ? 'back' : null;
  if (!next.p2) return null;
  return soundFor(asP2(prev), asP2(next), input);
}

function withSound(input, change, player = 1) {
  const prev = state;
  change();
  const name = soundForPlayer(prev, state, input, player);
  if (name) sound.play(name);
}

// El cartel "¡AGREGADO!" del jugador 2 se borra solo.
let p2MessageTimer = null;
function clearP2MessageSoon() {
  clearTimeout(p2MessageTimer);
  const message = state.p2?.message;
  if (!message) return;
  p2MessageTimer = setTimeout(() => {
    if (state.p2?.message === message) {
      state = { ...state, p2: { ...state.p2, message: null } };
      render();
    }
  }, 1500);
}

function kioskInput(input, player = 1) {
  withSound(
    input,
    () => {
      update(handleInput(state, input, Date.now(), player));
      if (player === 2) clearP2MessageSoon();
    },
    player,
  );
}

let p2Buttons = loadP2Buttons();

attachInputs(
  (input, player = 1) => {
    if (kioskLocked || joy || webWall) return;
    music.wake();
    if (game) return game.input(input, player);
    if (secret) return secretInput(input);
    // En el inicio, ARRIBA se mantiene 2 s para el código secreto. Si se
    // suelta antes, funciona como cualquier botón (arranca el pedido).
    if (state.screen === 'attract' && input === 'up' && !setupOpen) {
      clearTimeout(holdUp?.timer);
      holdUp = { player, timer: setTimeout(openSecret, HOLD_UP_MS) };
      return;
    }
    kioskInput(input, player);
  },
  window,
  (input, player = 1) => {
    if (joy) return;
    if (game) return game.release(input, player);
    if (input === 'up' && holdUp && holdUp.player === player) {
      clearTimeout(holdUp.timer);
      holdUp = null;
      if (!secret && state.screen === 'attract') kioskInput('up', player);
    }
  },
  () => p2Buttons,
);

// ---------- código secreto y juego escondido (ver secret.js y game.js) ----------

let holdUp = null;
let secret = null; // código que se está marcando
let secretResult = null; // 'ok' | 'bad' | 'used' (cartel antes de cerrar)
let game = null;
const muted = new URLSearchParams(location.search).get('sonido') === '0';

// Pedidos de este kiosco de este mes y el anterior (alcanza para 24 h).
function recentOrders() {
  return storedMonths().slice(-2).flatMap(storedOrders);
}

// Pedidos que ya abrieron el juego (cada uno vale una sola vez).
const USED_KEY = `fatboy.juego.usados.${KIOSK_LETTER}`;
function usedCodes() {
  try {
    const list = JSON.parse(localStorage.getItem(USED_KEY));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
function markCodeUsed(order) {
  try {
    localStorage.setItem(USED_KEY, JSON.stringify([...usedCodes(), orderKey(order)].slice(-300)));
  } catch {}
}

function openSecret() {
  holdUp = null;
  if (game || state.screen !== 'attract') return;
  secret = createCodeEntry(Date.now());
  secretResult = null;
  sound.play('coin');
  renderSecret();
}

function closeSecret() {
  secret = null;
  secretResult = null;
  renderSecret();
}

function secretInput(input) {
  if (secretResult) return;
  if (input === 'confirm') {
    secret = codeTap(secret, Date.now());
    sound.play('move');
    renderSecret();
  } else if (input === 'back') {
    sound.play('back');
    closeSecret();
  }
}

setInterval(() => {
  if (!secret || secretResult) return;
  const now = Date.now();
  const next = codeTick(secret, now);
  if (next.digits.length > secret.digits.length) sound.play('confirm');
  secret = next;
  if (next.result === 'cancel') return closeSecret();
  if (next.result === 'check') {
    const value = enteredNumber(next);
    const orders = recentOrders();
    secretResult = checkCode(value, orders, KIOSK_LETTER, now, usedCodes());
    const ok = secretResult === 'ok';
    if (ok) markCodeUsed(findRecentOrder(value, orders, KIOSK_LETTER, now));
    sound.play(ok ? 'fanfare' : 'error');
    setTimeout(ok ? openGame : closeSecret, ok ? 1500 : 1800);
  }
  renderSecret();
}, 100);

function renderSecret() {
  let panel = document.getElementById('secret');
  if (!secret) {
    panel?.remove();
    return;
  }
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'secret';
    document.body.appendChild(panel);
  }
  const now = Date.now();
  const slots = Array.from({ length: MAX_DIGITS }, (_, i) => {
    if (i < secret.digits.length) return `<span class="slot done">${secret.digits[i]}</span>`;
    if (i === secret.digits.length && secret.taps > 0) return `<span class="slot typing">${tapsToDigit(secret.taps)}</span>`;
    return `<span class="slot ${i === secret.digits.length ? 'next' : ''}">·</span>`;
  }).join('');
  // Barra de espera: llena = se cierra el dígito / se revisa el número.
  let wait = 0;
  if (secret.taps > 0) wait = (now - secret.lastTapAt) / DIGIT_PAUSE_MS;
  else if (secret.digits.length) wait = (now - secret.committedAt) / CHECK_PAUSE_MS;
  const status = {
    ok: '<p class="secret-ok">¡CÓDIGO CORRECTO!</p>',
    bad: '<p class="secret-bad">ESE NÚMERO NO VALE</p>',
    used: '<p class="secret-bad">ESE PEDIDO YA JUGÓ</p>',
  }[secretResult];
  panel.innerHTML = `
    <div class="secret-card">
      <div class="secret-kicker">CÓDIGO SECRETO</div>
      <h2>MARCÁ TU NÚMERO DE PEDIDO</h2>
      <div class="slots"><span class="slot letter">${esc(KIOSK_LETTER)}</span>${slots}</div>
      ${
        status ??
        `<div class="secret-wait"><i style="width:${Math.min(100, Math.round(wait * 100))}%"></i></div>
      <p class="secret-help"><span class="btn b1">1</span> TOCALO LAS VECES DEL NÚMERO (10 = 0) · ESPERÁ 2 SEG PARA EL SIGUIENTE</p>
      <p class="secret-help"><span class="btn b2">2</span> SALIR</p>`
      }
    </div>`;
}

function openGame() {
  closeSecret();
  if (game) return;
  const layer = document.createElement('div');
  layer.id = 'game';
  const canvas = document.createElement('canvas');
  layer.appendChild(canvas);
  document.body.appendChild(layer);
  game = createGame({ canvas, win: window, onExit: closeGame, silent: muted });
  render();
}

function closeGame() {
  game?.stop();
  game = null;
  document.getElementById('game')?.remove();
  state = { ...state, screen: 'attract', lastInputAt: Date.now() };
  refreshMenu();
  render();
}

// Para probar el juego sin código: kiosco.html?juego=1
if (new URLSearchParams(location.search).get('juego') === '1') setTimeout(openGame, 0);

// Solo cambia el número del contador: redibujar toda la pantalla cada segundo
// hacía que el cuadro de opciones repitiera su animación de entrada y titilara.
function updateTimer(secs) {
  const timers = root.querySelectorAll('.timer');
  if (!timers.length) return render();
  for (const el of timers) {
    el.textContent = String(secs).padStart(2, '0');
    el.classList.toggle('warn', secs <= 10);
  }
}

// Reloj: refresca el contador y vuelve al inicio a los 30 s de reposo.
let lastSecond = null;
setInterval(() => {
  const now = Date.now();
  const next = tick(state, now);
  const second = secondsUntilIdle(state, now);
  if (next !== state) withSound(null, () => update(next));
  else if (state.screen !== 'attract' && state.screen !== 'done' && (state.screen !== 'qr' || state.payment.phase === 'waiting') && second !== lastSecond) updateTimer(second);
  lastSecond = second;
}, 250);

render();

// Cambios del dashboard: se vuelve a leer menu-datos.js (y las ventas de los
// otros kioscos) cada pocos segundos. El menú nuevo se aplica en la pantalla
// de inicio, nunca en medio de un pedido.
const MENU_REFRESH_MS = 10_000;
function refreshMenu() {
  const menu = currentMenu();
  if (menuFingerprint(menu) === menuFingerprint(state.menu)) {
    menuChanged = false;
    return;
  }
  if (state.screen === 'attract' && !setupOpen) {
    state = { ...state, menu, cursor: 0 };
    menuChanged = false;
    render();
  } else {
    menuChanged = true;
  }
}

function loadScript(src) {
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = `${src}?t=${Date.now()}`;
    const done = () => {
      script.remove();
      resolve();
    };
    script.onload = done;
    script.onerror = done;
    document.head.appendChild(script);
  });
}

async function reloadMenu() {
  if (isWebKiosk()) return connectWeb();
  const previous = globalThis[MENU_GLOBAL];
  globalThis[MENU_GLOBAL] = undefined;
  await loadScript(MENU_FILE);
  const menu = savedMenu();
  // Archivo ausente o a medio escribir: se sigue con el menú que había.
  if (!menu) globalThis[MENU_GLOBAL] = previous;
  else baseMenu = menu;
  music.setSettings(musicSettings);

  const all = (globalThis[SALES_GLOBAL] = globalThis[SALES_GLOBAL] || {});
  for (const letter of KIOSK_LETTERS.filter((l) => l !== KIOSK_LETTER)) {
    all[letter] = undefined;
    await loadScript(salesFile(letter));
    if (all[letter]?.sold) otherSales[letter] = { sold: all[letter].sold };
  }
  refreshMenu();
}
setInterval(reloadMenu, MENU_REFRESH_MS);

// ---------- kiosco publicado en internet (ver web-folder.js) ----------
// Tapa la pantalla hasta tener la clave y el menú del local: así nunca se
// toma un pedido con los precios de fábrica.
let webWall = isWebKiosk() ? 'connecting' : null; // key | connecting | menu | null
let webWallError = '';
let webBusy = false;

function setWebWall(wall, error = '') {
  if (wall === webWall && error === webWallError && document.getElementById('web-wall')) return;
  webWall = wall;
  webWallError = error;
  document.getElementById('web-wall')?.remove();
  if (!wall) return;
  const layer = document.createElement('div');
  layer.id = 'web-wall';
  const body = {
    key: `
      <p>Escribí la clave del kiosco para activar esta PC.</p>
      <form><input name="key" autocomplete="off" spellcheck="false" maxlength="20" placeholder="XXXX-XXXX-XXXX" aria-label="Clave del kiosco"><button>ACTIVAR</button></form>`,
    connecting: '<p>Conectando…</p>',
    menu: '<p>Falta el menú del local. En la notebook, abrí servidor-fatboy.bat.</p>',
  }[wall];
  layer.innerHTML = `
    ${logoSvg(300)}
    <h1>KIOSCO ${esc(KIOSK_LETTER)}</h1>
    ${body}
    <p class="web-error">${esc(error)}</p>`;
  layer.querySelector('form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const key = cleanWebKey(e.target.key.value);
    if (!key) return;
    saveWebKey(key);
    setWebWall('connecting');
    connectWeb();
  });
  document.body.appendChild(layer);
  layer.querySelector('input')?.focus();
}

async function readWeb(folder, name) {
  return (await (await folder.getFileHandle(name)).getFile()).text();
}

async function webOrdersMissing(folder) {
  const month = storedMonths().at(-1);
  if (!month) return false;
  try {
    await readWeb(folder, ordersFile(KIOSK_LETTER, month));
    return false;
  } catch (err) {
    if (err?.name === 'NotFoundError') return true;
    throw err;
  }
}

// Baja el menú y las ventas de los otros kioscos. También reconecta después
// de un corte y manda lo que haya quedado pendiente.
async function connectWeb() {
  if (webBusy || webWall === 'key') return;
  const key = loadWebKey();
  if (!key) return setWebWall('key');
  webBusy = true;
  try {
    const folder = webFolder(key);
    const data = parseMenuFile(await readWeb(folder, MENU_FILE));
    if (data) globalThis[MENU_GLOBAL] = data;
    baseMenu = savedMenu() ?? baseMenu;
    music.setSettings(musicSettings);
    for (const letter of KIOSK_LETTERS.filter((l) => l !== KIOSK_LETTER)) {
      try {
        const sales = parseSalesFile(await readWeb(folder, salesFile(letter)));
        if (sales) otherSales[letter] = { sold: sales.sold };
      } catch (err) {
        if (err?.name !== 'NotFoundError') throw err;
      }
    }
    salesDir = folder;
    const reconnected = dirStatus !== 'ok';
    // El servidor se reinició vacío: se mandan de nuevo los pedidos.
    const lost = await webOrdersMissing(folder);
    dirStatus = 'ok';
    if (reconnected || lost) writeSales();
    if (globalThis[MENU_GLOBAL]) setWebWall(null);
    refreshMenu();
    if (reconnected && state.screen === 'attract') render();
  } catch (err) {
    if (err?.name === 'NotAllowedError') setWebWall('key', 'Esa clave no es correcta.');
    else if (webWall) setWebWall(err?.name === 'NotFoundError' ? 'menu' : 'connecting', err?.name === 'NotFoundError' ? '' : 'Sin conexión. Se reintenta solo.');
    else if (dirStatus === 'ok') {
      dirStatus = 'error';
      if (state.screen === 'attract') render();
    }
  } finally {
    webBusy = false;
  }
}

// ---------- bloqueo a distancia ----------
// El dueño tilda esta sucursal en su planilla de Google y el kiosco muestra
// "FUERA DE SERVICIO" hasta que la destilde (ver remote-lock.js). Sin
// internet se queda como estaba.
function applyRemoteLock(lockState) {
  const locked = remoteLockActive(lockConfig) && isLockedNow(lockState);
  if (locked === kioskLocked) return;
  kioskLocked = locked;
  let layer = document.getElementById('remote-lock');
  if (!locked) {
    layer?.remove();
    state = createState(currentMenu(), Date.now());
    menuChanged = false;
    render();
    return;
  }
  if (game) closeGame();
  if (secret) closeSecret();
  clearTimeout(holdUp?.timer);
  holdUp = null;
  music.setTrack(null);
  layer = document.createElement('div');
  layer.id = 'remote-lock';
  layer.innerHTML = `
    <div class="neon-frame"></div>
    ${logoSvg(300)}
    <h1>FUERA DE SERVICIO</h1>
    <p>Por favor, hacé tu pedido en el mostrador.</p>`;
  document.body.appendChild(layer);
}
let lastLockSheet = null;
async function refreshRemoteLock() {
  if (!remoteLockActive(lockConfig)) {
    lastLockSheet = null;
    return applyRemoteLock(await checkRemoteLock(lockConfig));
  }
  lastLockSheet = `${lockConfig.sheet}|${lockConfig.gid}|${lockConfig.place}`;
  applyRemoteLock(await checkRemoteLock(lockConfig));
}
// Al arrancar se usa el último estado conocido (así reiniciar la PC sin
// internet no lo destraba) y enseguida se revisa la planilla.
applyRemoteLock(lockConfig?.place === storedLockState().place ? storedLockState() : { locked: false });
refreshRemoteLock();
setInterval(refreshRemoteLock, LOCK_CHECK_MS);
// Si el dashboard cambió la sucursal o la planilla, se revisa enseguida.
setInterval(() => {
  const key = remoteLockActive(lockConfig) ? `${lockConfig.sheet}|${lockConfig.gid}|${lockConfig.place}` : null;
  if (key !== lastLockSheet) refreshRemoteLock();
}, MENU_REFRESH_MS);

// ---------- ventas con stock ----------
// Para que el otro kiosco y el dashboard vean lo vendido, este kiosco escribe
// ventas-X.js en su carpeta. Eso necesita permiso de Chrome, que se da una
// sola vez desde la configuración del kiosco (Ctrl+Shift+F, con mouse).


function registerSale(items, menu) {
  if (!items.some((i) => hasStock(menu, i))) return;
  ownSales = recordSale(ownSales, menu, items);
  try {
    localStorage.setItem(SALES_KEY, JSON.stringify(ownSales));
  } catch {}
  writeSales();
  menuChanged = true;
}

function hasStock(menu, item) {
  return (
    menu.burgers.find((b) => b.id === item.burgerId)?.stock != null ||
    menu.sides.find((b) => b.id === item.sideId)?.stock != null ||
    (menu.sauces ?? []).find((b) => b.id === item.sauceId)?.stock != null ||
    menu.drinks.find((b) => b.id === item.drinkId)?.stock != null ||
    (item.extraIds ?? []).some((id) => (menu.extras ?? []).find((e) => e.id === id)?.stock != null)
  );
}

// ---------- registro de ventas por fecha (ver sales.js) ----------
// Cada pedido queda en esta PC (por mes) y en pedidos-X-AAAA-MM.json en la
// carpeta, para el calendario de ventas del dashboard.

const ORDERS_KEY = `fatboy.pedidos.${KIOSK_LETTER}.`;
const KEEP_MONTHS = 3;

function storedMonths() {
  const months = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(ORDERS_KEY)) months.push(key.slice(ORDERS_KEY.length));
    }
  } catch {}
  return months.sort();
}

function storedOrders(month) {
  try {
    const list = JSON.parse(localStorage.getItem(ORDERS_KEY + month));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function recordOrder(order, menu) {
  const rec = makeOrderRecord(menu, order, KIOSK_LETTER);
  const month = monthKey(rec.at);
  try {
    localStorage.setItem(ORDERS_KEY + month, JSON.stringify([...storedOrders(month), rec]));
    // Los meses viejos ya están en la carpeta: en esta PC se guardan los últimos.
    const months = storedMonths();
    if (dirStatus === 'ok') months.slice(0, -KEEP_MONTHS).forEach((m) => localStorage.removeItem(ORDERS_KEY + m));
  } catch {}
  writeSales();
}

async function writeText(name, text) {
  const handle = await salesDir.getFileHandle(name, { create: true });
  const out = await handle.createWritable();
  await out.write(text);
  await out.close();
}

// Junta lo que ya hay en el archivo con lo de esta PC, así nunca se pisan
// pedidos (por ejemplo si se borró el navegador).
async function writeOrders(month) {
  let saved = [];
  try {
    saved = parseOrdersFile(await (await (await salesDir.getFileHandle(ordersFile(KIOSK_LETTER, month))).getFile()).text());
  } catch (err) {
    // Solo si no existe se arranca de cero: con un corte de red no se pisa nada.
    if (err?.name !== 'NotFoundError') throw err;
  }
  const seen = new Set();
  const all = [...saved, ...storedOrders(month)].filter((o) => {
    const id = `${o.number}|${o.at}`;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  all.sort((a, b) => (a.at < b.at ? -1 : 1));
  await writeText(ordersFile(KIOSK_LETTER, month), serializeOrders(all));
}

let writing = Promise.resolve();
function writeSales() {
  if (dirStatus !== 'ok') return writing;
  writing = writing.then(async () => {
    try {
      await writeText(salesFile(KIOSK_LETTER), serializeSales(KIOSK_LETTER, ownSales));
      for (const month of storedMonths()) await writeOrders(month);
    } catch {
      dirStatus = 'error';
    }
  });
  return writing;
}

function kioskDb(mode, fn) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('fatboy-kiosco', 1);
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
  if (isWebKiosk()) {
    setWebWall(webWall);
    return connectWeb();
  }
  // Abierto desde el servidor de la notebook: la carpeta es la del servidor.
  const served = await serverFolder();
  if (served) {
    salesDir = served;
    dirStatus = 'ok';
    writeSales();
    if (state.screen === 'attract') render();
    return;
  }
  if (typeof window.showDirectoryPicker !== 'function') return;
  try {
    salesDir = (await kioskDb('readonly', (s) => s.get('dir'))) ?? null;
  } catch {}
  if (!salesDir) return;
  dirStatus = (await salesDir.queryPermission({ mode: 'readwrite' })) === 'granted' ? 'ok' : 'prompt';
  if (dirStatus === 'ok') writeSales();
  if (state.screen === 'attract') render();
}

async function pickSalesFolder() {
  const picked = await pickSharedFolder();
  if (!picked.dir) {
    setupMessage = picked.message;
    return renderSetup();
  }
  try {
    await picked.dir.getFileHandle('kiosco.html');
  } catch {
    setupMessage = `En "${picked.dir.name}" no está kiosco.html. Elegí la carpeta del kiosco.`;
    return renderSetup();
  }
  salesDir = picked.dir;
  try {
    await kioskDb('readwrite', (s) => s.put(salesDir, 'dir'));
  } catch {}
  // Si Chrome todavía no dio permiso para editar, se pide con PERMITIR.
  dirStatus = picked.granted ? 'ok' : 'prompt';
  setupMessage = '';
  if (dirStatus === 'ok') await writeSales();
  renderSetup();
}

async function grantSalesFolder() {
  try {
    dirStatus = (await salesDir.requestPermission({ mode: 'readwrite' })) === 'granted' ? 'ok' : 'prompt';
  } catch {}
  if (dirStatus === 'ok') await writeSales();
  if (setupOpen) renderSetup();
  else if (dirStatus !== 'ok') toggleSetup(true);
  else render();
}

// ---------- prueba de joystick (Ctrl+Shift+K o kiosco.html?joystick=1) ----------
//
// Muestra en vivo qué botón de la placa se aprieta (con el número de Windows)
// y pide, uno por uno, los botones del 2P: arriba, abajo, izquierda,
// derecha, avanzar y volver. Se guardan en esta PC.

const JOY_LABELS = { up: 'ARRIBA', down: 'ABAJO', left: 'IZQUIERDA', right: 'DERECHA', confirm: 'AVANZAR', back: 'VOLVER' };
const JOY_ARROWS = { up: '▲', down: '▼', left: '◀', right: '▶', confirm: 'AVANZAR', back: 'VOLVER' };
const JOY_IDLE_MS = 60000;
let joy = null; // { step, map, warn, pressed, lastInput, frame, done }

function firstPad() {
  const pads = navigator.getGamepads ? [...navigator.getGamepads()] : [];
  return pads.find(Boolean) ?? null;
}

function openJoystick() {
  if (joy) return;
  const held = new Set();
  firstPad()?.buttons.forEach((b, i) => b?.pressed && held.add(i));
  joy = { step: 0, map: {}, warn: '', pressed: held, lastInput: Date.now(), done: false, frame: null };
  const loop = () => {
    if (!joy) return;
    try {
      joyPoll();
      if (joy) renderJoystick();
    } catch (err) {
      // Si algo falla, se cierra la prueba para no dejar trabado el kiosco.
      console.error(err);
      return closeJoystick();
    }
    if (joy) joy.frame = requestAnimationFrame(loop);
  };
  joy.frame = requestAnimationFrame(loop);
}

function closeJoystick() {
  if (!joy) return;
  cancelAnimationFrame(joy.frame);
  joy = null;
  document.getElementById('joystick')?.remove();
  render();
}

function joyPoll() {
  const pad = firstPad();
  const now = new Set();
  pad?.buttons.forEach((b, i) => b?.pressed && now.add(i));
  const fresh = [...now].filter((i) => !joy.pressed.has(i));
  joy.pressed = now;
  if (fresh.length || (pad && pad.axes.some((a) => Math.abs(a) >= 0.5))) joy.lastInput = Date.now();
  if (Date.now() - joy.lastInput > JOY_IDLE_MS) return closeJoystick();
  if (joy.done || !fresh.length) return;
  const index = fresh[0];
  if (index === 0 || index === 1) {
    joy.warn = `El botón ${index + 1} es del 1P (avanzar / volver). Apretá otro.`;
    sound.play('error');
    return;
  }
  if (joy.map[index]) {
    joy.warn = `El botón ${index + 1} ya es ${JOY_LABELS[joy.map[index]]} del 2P. Apretá otro.`;
    sound.play('error');
    return;
  }
  joy.map[index] = P2_INPUTS[joy.step];
  joy.warn = '';
  joy.step += 1;
  sound.play('confirm');
  if (joy.step === P2_INPUTS.length) {
    p2Buttons = { ...joy.map };
    saveP2Buttons(p2Buttons);
    joy.done = true;
    sound.play('fanfare');
  }
}

function joyMapLine(map) {
  return P2_INPUTS.map((input) => {
    const index = Object.keys(map).find((i) => map[i] === input);
    return `<span><b>${JOY_LABELS[input]}</b> botón ${index === undefined ? '—' : Number(index) + 1}</span>`;
  }).join('');
}

function renderJoystick() {
  let panel = document.getElementById('joystick');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'joystick';
    document.body.appendChild(panel);
  }
  const pad = firstPad();
  const count = Math.max(12, pad?.buttons.length ?? 0);
  const buttons = Array.from(
    { length: count },
    (_, i) => `<span class="joy-btn ${joy.pressed.has(i) ? 'on' : ''}">${i + 1}</span>`,
  ).join('');
  const axes = pad ? pad.axes.map((a, i) => `<span class="${Math.abs(a) >= 0.5 ? 'on' : ''}">eje ${i}: ${a.toFixed(1)}</span>`).join('') : '';
  // Cómo lo ve el kiosco con los botones guardados.
  const active = new Set();
  const pads = navigator.getGamepads ? [...navigator.getGamepads()] : [];
  const players = padPlayers(pads);
  for (const p of pads) if (p) for (const key of padPlayerSnapshot(p, players.get(p.index), p2Buttons)) active.add(key);
  const lights = (player) =>
    P2_INPUTS.map((input) => `<span class="joy-light ${active.has(`${player}:${input}`) ? 'on' : ''}">${JOY_ARROWS[input]}</span>`).join('');
  const ask = joy.done
    ? '<p class="joy-ask ok">¡LISTO! Quedó guardado en esta PC. Probá abajo que cada botón prenda lo que corresponde.</p>'
    : `<p class="joy-ask">Apretá el botón que va a ser <b>2P ${JOY_LABELS[P2_INPUTS[joy.step]]}</b> <small>(${joy.step + 1} de ${P2_INPUTS.length})</small></p>`;
  panel.innerHTML = `
    <div class="setup-card joy-card">
      <h2>PRUEBA DE JOYSTICK · KIOSCO ${esc(KIOSK_LETTER)}</h2>
      ${pad ? `<p class="setup-hint">${esc(pad.id)}</p>` : '<p class="setup-error">No se detecta el joystick. Apretá cualquier botón de la placa (Chrome lo muestra recién ahí).</p>'}
      <div class="joy-buttons">${buttons}</div>
      <div class="joy-axes">${axes}</div>
      ${ask}
      ${joy.warn ? `<p class="setup-error">${esc(joy.warn)}</p>` : ''}
      <div class="joy-map">${joyMapLine(joy.done ? p2Buttons : joy.map)}</div>
      <div class="joy-players">
        <div><b>1P</b>${lights(1)}</div>
        <div><b>2P</b>${lights(2)}</div>
      </div>
      <p class="setup-hint">Para salir: botones <b>1 y 2 juntos 4 segundos</b> o <b>Esc</b> · Teclado: <b>C</b> configurar de nuevo · <b>R</b> volver a los de fábrica (9 ▲, 10 ▼, 11 ◀, 12 ▶, 3 avanzar, 4 volver). Se cierra solo al minuto sin tocar nada.</p>
    </div>`;
}

function joystickKey(e) {
  const key = e.key.toLowerCase();
  if (e.key === 'Escape') return closeJoystick();
  if (key === 'c') {
    joy = { ...joy, step: 0, map: {}, warn: '', done: false };
  } else if (key === 'r') {
    p2Buttons = { ...DEFAULT_P2_BUTTONS };
    saveP2Buttons(null);
    joy = { ...joy, map: {}, warn: '', done: true };
  }
}

if (new URLSearchParams(location.search).get('joystick') === '1') openJoystick();

// Sin teclado: mantener los botones 1 y 2 juntos 4 segundos abre la prueba
// (y la cierra si ya está abierta).
const JOY_HOLD_MS = 4000;
let joyHoldSince = null;
setInterval(() => {
  const pad = firstPad();
  const both = Boolean(pad?.buttons[0]?.pressed && pad?.buttons[1]?.pressed);
  if (!both) {
    joyHoldSince = null;
    return;
  }
  joyHoldSince ??= Date.now();
  if (Date.now() - joyHoldSince < JOY_HOLD_MS) return;
  joyHoldSince = Infinity; // hasta que se suelten
  if (joy) closeJoystick();
  else if (!kioskLocked) {
    if (game || secret) return;
    openJoystick();
  }
}, 100);

// ---------- configuración del kiosco (Ctrl+Shift+F) ----------


function renderSetup() {
  let panel = document.getElementById('setup');
  if (!setupOpen) {
    panel?.remove();
    return;
  }
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'setup';
    document.body.appendChild(panel);
  }
  const status = {
    ok: `Conectado a la carpeta <b>${esc(salesDir?.name ?? '')}</b>. Las ventas y el stock se comparten con los otros kioscos y el dashboard.`,
    prompt: `Chrome necesita permiso para la carpeta <b>${esc(salesDir?.name ?? '')}</b>. Tocá PERMITIR y elegí <b>"Permitir en cada visita"</b>.`,
    error: 'No se pudo escribir en la carpeta. Elegila de nuevo.',
    none: 'Elegí la carpeta donde está kiosco.html (la misma del dashboard).',
  }[dirStatus];
  panel.innerHTML = `
    <div class="setup-card">
      <h2>CONFIGURACIÓN · KIOSCO ${esc(KIOSK_LETTER)}</h2>
      <p>${status}</p>
      ${setupMessage ? `<p class="setup-error">${esc(setupMessage)}</p>` : ''}
      ${dirStatus === 'ok' ? '' : `<p class="setup-hint">${esc(openedFrom())}</p>`}
      <div class="setup-actions">
        ${dirStatus === 'prompt' ? '<button data-setup="grant" class="primary">PERMITIR</button>' : ''}
        <button data-setup="pick" class="${dirStatus === 'none' || dirStatus === 'error' ? 'primary' : ''}">ELEGIR CARPETA</button>
        <button data-setup="close">CERRAR</button>
      </div>
      <p class="setup-hint">Se usa con el mouse. Para volver a abrir esto: Ctrl+Shift+F.</p>
    </div>`;
}

// Cómo se abrió esta página, para saber por qué no se conecta.
function openedFrom() {
  if (location.protocol === 'file:') {
    return `Abierto como archivo (${decodeURI(location.pathname)}). Si la carpeta está en otra PC, abrí servidor-fatboy.bat en esa PC y después iniciar-kiosco.bat desde la carpeta compartida.`;
  }
  return `Abierto desde ${location.host}, pero el servidor no responde. Fijate que servidor-fatboy.bat esté abierto en esa PC.`;
}

function toggleSetup(open) {
  setupOpen = open;
  setupMessage = '';
  renderSetup();
  if (!open) {
    refreshMenu();
    render();
  }
}

window.addEventListener(
  'keydown',
  (e) => {
    if (e.ctrlKey && e.shiftKey && (e.key === 'F' || e.key === 'f')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      // En internet no hay carpeta para elegir: se cambia la clave.
      if (!isWebKiosk()) toggleSetup(!setupOpen);
      else if (webWall === 'key') {
        setWebWall('connecting');
        connectWeb();
      } else setWebWall('key');
    } else if (e.ctrlKey && e.shiftKey && (e.key === 'K' || e.key === 'k')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (joy) closeJoystick();
      else openJoystick();
    } else if (joy) {
      e.preventDefault();
      e.stopImmediatePropagation();
      joystickKey(e);
    } else if (webWall) {
      e.stopImmediatePropagation(); // se está escribiendo la clave
    } else if (setupOpen) {
      if (e.key === 'Escape') toggleSetup(false);
      e.stopImmediatePropagation();
    }
  },
  true,
);

document.addEventListener('click', (e) => {
  const action = e.target.closest?.('[data-setup]')?.dataset.setup;
  if (action === 'open') toggleSetup(true);
  if (action === 'pick') pickSalesFolder();
  if (action === 'grant') grantSalesFolder();
  if (action === 'close') toggleSetup(false);
});

connectSavedFolder();
// Después de un corte de red se reconecta solo (en internet lo hace connectWeb).
setInterval(() => {
  if (dirStatus === 'error' && !isWebKiosk()) connectSavedFolder();
}, 15_000);

// Para pruebas manuales desde la consola.
window.__kiosk = { getState: () => state, getSales: () => ownSales, openGame, inGame: () => Boolean(game) };
