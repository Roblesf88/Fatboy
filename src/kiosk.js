// Lógica pura del flujo de pedido. No toca el DOM, así se puede testear
// con `node --test`.
//
// Pantallas:
//   attract -> select -> size -> side -> sauce -> drink -> extra -> cart -> checkout -> done
//   checkout -> qr -> done   (pago con QR, ver startPayment y paymentEvent)
//
// "extra" es de elección múltiple: el botón 1 marca o desmarca (hasta
// MAX_EXTRAS) y la última opción, LISTO, agrega el combo al pedido.
//
// Entradas (ver input.js): up, down, left, right, confirm, back.
// Los botones 3 a 6 del panel arcade quedan libres para funciones futuras.
//
// Modo 2 jugadores: si el jugador 2 aprieta su botón de avanzar, se suma
// (state.p2). Elige burger, tamaño, acompañamiento y bebida en su mitad de la
// pantalla y cada combo va al mismo pedido. El jugador 1 es quien paga.

import { SIZES } from './menu.js';

export const IDLE_TIMEOUT_MS = 30_000;
// En la pantalla "pedido listo" se vuelve al inicio antes.
export const DONE_TIMEOUT_MS = 15_000;
// Tiempo para pagar el QR. Después se cancela.
export const QR_TIMEOUT_MS = 180_000;
// Si no se puede confirmar la cancelación en este tiempo, se manda a la caja.
export const QR_CANCEL_WAIT_MS = 30_000;
// Medios de pago de la pantalla final. Los deshabilitados se muestran como
// "próximamente" y no se pueden elegir.
export const CHECKOUT_OPTIONS = [
  { id: 'finalizar', name: 'Finalizar pedido', available: true },
  { id: 'nfc', name: 'Tarjeta NFC', available: false },
  // Se habilita con state.qrReady (servidor con Mercado Pago configurado).
  { id: 'qr', name: 'QR', available: false },
];
export const SELECT_COLUMNS = 3;
export const MAX_EXTRAS = 2;
export const EXTRAS_DONE = 'listo';
export const CART_ACTIONS = ['pagar', 'otra', 'cancelar'];
// En el carrito el cursor arranca en "otra" (al medio): para pagar hay que
// moverse a propósito.
export const CART_CURSOR = CART_ACTIONS.indexOf('otra');
// Si vuelve al carrito con "volver" (desde el pago o desde la grilla), queda
// marcado "pagar".
export const PAY_CURSOR = CART_ACTIONS.indexOf('pagar');

export function createState(menu, now = 0) {
  return {
    menu,
    screen: 'attract',
    cursor: 0,
    draft: null,
    cart: [],
    lastInputAt: now,
    message: null,
    order: null,
    qrReady: false,
    payment: null, // pago con QR en curso, ver startPayment
    p2: null, // jugador 2: { screen, cursor, draft, message } o null
  };
}

// ---------- helpers de menú ----------

export function sizeOptions(burger) {
  if (burger.price != null) return SIZES.filter((s) => s.id === 'unica');
  return SIZES.filter((s) => s.id !== 'unica');
}

/**
 * Precio de una burger en un tamaño. Simple = precio base; doble y triple =
 * base + % de recargo, redondeado a $100. Productos de precio único usan
 * `price`.
 */
export function burgerPrice(burger, sizeId) {
  if (burger.price != null) return burger.price;
  if (sizeId === 'simple') return burger.basePrice;
  const pct = burger.upcharge?.[sizeId] ?? 0;
  if (pct === 0) return burger.basePrice;
  return Math.round((burger.basePrice * (1 + pct / 100)) / 100) * 100;
}

export function startingPrice(burger) {
  return Math.min(...sizeOptions(burger).map((s) => burgerPrice(burger, s.id)));
}

// Artículos con stock (`stockLeft`, ver stock.js): lo que ya está en el
// carrito también cuenta, así no se pide más de lo que queda.
function limitByStock(items, cart, field) {
  return items.map((item) => {
    if (item.stockLeft == null || item.available === false) return item;
    const taken = cart.filter((c) => (Array.isArray(c[field]) ? c[field].includes(item.id) : c[field] === item.id)).length;
    return item.stockLeft - taken > 0 ? item : { ...item, available: false };
  });
}

function hasExtras(menu) {
  return (menu.extras ?? []).length > 0;
}

function hasSauces(menu) {
  return (menu.sauces ?? []).length > 0;
}

// Extras: cada uno con `selected`, y al final LISTO (o SIN EXTRAS).
function extraOptions(state) {
  const chosen = state.draft?.extraIds ?? [];
  const items = limitByStock(state.menu.extras ?? [], state.cart, 'extraIds').map((item) => ({
    ...item,
    // Uno ya marcado siempre se puede desmarcar.
    available: chosen.includes(item.id) ? true : item.available,
    selected: chosen.includes(item.id),
  }));
  return [...items, { id: EXTRAS_DONE, name: chosen.length ? 'Listo' : 'Sin extras', price: 0, available: true }];
}

export function optionsFor(state) {
  const { menu, screen, draft } = state;
  switch (screen) {
    case 'select':
      return limitByStock(menu.burgers, state.cart, 'burgerId');
    case 'size':
      return sizeOptions(findBurger(menu, draft.burgerId)).map((s) => ({
        ...s,
        price: burgerPrice(findBurger(menu, draft.burgerId), s.id),
        available: true,
      }));
    case 'side':
      return limitByStock(menu.sides, state.cart, 'sideId');
    case 'sauce':
      return limitByStock(menu.sauces ?? [], state.cart, 'sauceId');
    case 'drink':
      return limitByStock(menu.drinks, state.cart, 'drinkId');
    case 'extra':
      return extraOptions(state);
    case 'cart':
      return CART_ACTIONS.map((id) => ({
        id,
        // No se paga mientras el jugador 2 está armando su combo.
        available: id !== 'pagar' || (state.cart.length > 0 && !state.p2?.draft),
      }));
    case 'checkout':
      return CHECKOUT_OPTIONS.map((o) => (o.id === 'qr' ? { ...o, available: Boolean(state.qrReady) && cartTotal(state) > 0 } : o));
    default:
      return [];
  }
}

function findBurger(menu, id) {
  return menu.burgers.find((b) => b.id === id);
}

function firstAvailable(options) {
  const i = options.findIndex((o) => o.available !== false);
  return i === -1 ? 0 : i;
}

function itemParts(menu, item) {
  return {
    burger: findBurger(menu, item.burgerId),
    side: menu.sides.find((s) => s.id === item.sideId),
    sauce: (menu.sauces ?? []).find((s) => s.id === item.sauceId),
    drink: menu.drinks.find((d) => d.id === item.drinkId),
    extras: (item.extraIds ?? []).map((id) => (menu.extras ?? []).find((e) => e.id === id)).filter(Boolean),
  };
}

export function itemPrice(menu, item) {
  const { burger, side, sauce, drink, extras } = itemParts(menu, item);
  return (
    (burger ? burgerPrice(burger, item.sizeId) : 0) +
    (side?.price ?? 0) +
    (sauce?.price ?? 0) +
    (drink?.price ?? 0) +
    extras.reduce((sum, e) => sum + (e.price ?? 0), 0)
  );
}

export function cartTotal(state) {
  return state.cart.reduce((sum, item) => sum + itemPrice(state.menu, item), 0);
}

export function describeItem(menu, item) {
  const burger = findBurger(menu, item.burgerId);
  const size = SIZES.find((s) => s.id === item.sizeId);
  const { side, sauce, drink, extras } = itemParts(menu, item);
  const parts = [size && size.id !== 'unica' ? `${burger.name} ${size.name}` : burger.name];
  if (side && side.id !== 'ninguno') parts.push(side.name);
  if (sauce && sauce.id !== 'sin-salsa') parts.push(`salsa ${sauce.name}`);
  if (drink && drink.id !== 'ninguna') parts.push(drink.name);
  for (const e of extras) parts.push(e.name);
  return parts.join(' + ');
}

const priceFormat = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
export function formatPrice(amount) {
  return `$${priceFormat.format(amount)}`;
}

// ---------- transiciones ----------

function go(state, screen, extra = {}) {
  const next = { ...state, screen, message: null, ...extra };
  // Al volver al inicio o ir a pagar, el jugador 2 deja de jugar.
  if (['attract', 'checkout', 'qr', 'done'].includes(screen)) next.p2 = null;
  if (screen !== 'qr') next.payment = null;
  next.cursor = extra.cursor ?? firstAvailable(optionsFor(next));
  return next;
}

function moveCursor(state, input) {
  const options = optionsFor(state);
  if (options.length === 0) return state;
  const grid = state.screen === 'select';
  const cols = grid ? SELECT_COLUMNS : 1;
  let delta = 0;
  if (grid) {
    if (input === 'left') delta = -1;
    if (input === 'right') delta = 1;
    if (input === 'up') delta = -cols;
    if (input === 'down') delta = cols;
  } else if (state.screen === 'cart') {
    if (input === 'left' || input === 'up') delta = -1;
    if (input === 'right' || input === 'down') delta = 1;
  } else {
    if (input === 'up' || input === 'left') delta = -1;
    if (input === 'down' || input === 'right') delta = 1;
  }
  if (delta === 0) return state;
  let cursor = state.cursor + delta;
  if (grid && Math.abs(delta) === cols) {
    // En la grilla, arriba/abajo no da la vuelta: se queda en el borde.
    if (cursor < 0 || cursor >= options.length) return { ...state, message: null };
  } else {
    cursor = (cursor + options.length) % options.length;
  }
  return { ...state, cursor, message: null };
}

function confirm(state) {
  const options = optionsFor(state);
  const choice = options[state.cursor];

  switch (state.screen) {
    case 'attract':
      return go(state, 'select', { cart: [], draft: null });

    case 'select': {
      if (!choice) return state;
      if (choice.available === false) return { ...state, message: `${choice.name} está agotada por hoy` };
      const draft = { burgerId: choice.id };
      const sizes = sizeOptions(choice);
      if (sizes.length === 1) {
        return go(state, 'side', { draft: { ...draft, sizeId: sizes[0].id } });
      }
      // El tamaño viene marcado en DOBLE: para simple o triple hay que moverse.
      return go(state, 'size', { draft, cursor: sizeCursor(choice, 'doble') });
    }

    case 'size':
      return go(state, 'side', { draft: { ...state.draft, sizeId: choice.id } });

    case 'side': {
      if (choice.available === false) return { ...state, message: `${choice.name}: sin stock` };
      const draft = { ...state.draft, sideId: choice.id };
      return hasSauces(state.menu) ? go(state, 'sauce', { draft }) : go(state, 'drink', { draft });
    }

    case 'sauce':
      if (choice.available === false) return { ...state, message: `${choice.name}: sin stock` };
      return go(state, 'drink', { draft: { ...state.draft, sauceId: choice.id } });

    case 'drink': {
      if (choice.available === false) return { ...state, message: `${choice.name}: sin stock` };
      const draft = { ...state.draft, drinkId: choice.id };
      if (!hasExtras(state.menu)) return addToCart(state, draft);
      // Arranca en LISTO: para sumar un extra hay que moverse.
      const next = go(state, 'extra', { draft: { ...draft, extraIds: [] } });
      return { ...next, cursor: optionsFor(next).length - 1 };
    }

    case 'extra': {
      if (choice.id === EXTRAS_DONE) return addToCart(state, state.draft);
      if (choice.available === false) return { ...state, message: `${choice.name}: sin stock` };
      const chosen = state.draft.extraIds ?? [];
      if (chosen.includes(choice.id)) {
        return { ...state, message: null, draft: { ...state.draft, extraIds: chosen.filter((id) => id !== choice.id) } };
      }
      if (chosen.length >= MAX_EXTRAS) return { ...state, message: `Máximo ${MAX_EXTRAS} extras` };
      return { ...state, message: null, draft: { ...state.draft, extraIds: [...chosen, choice.id] } };
    }

    case 'cart':
      if (choice.id === 'otra') return go(state, 'select', { draft: null });
      if (choice.id === 'pagar') {
        if (state.cart.length === 0) return state;
        if (choice.available === false) return { ...state, message: 'Esperá que 2P termine su combo' };
        return go(state, 'checkout');
      }
      if (choice.id === 'cancelar') return go(state, 'attract', { cart: [], draft: null });
      return state;

    case 'checkout':
      if (!choice || choice.available === false) return { ...state, message: `${choice?.name ?? 'Ese medio de pago'}: próximamente` };
      if (choice.id === 'finalizar') {
        // El número lo asigna quien imprime (app.js) con `assignOrderNumber`.
        const order = { number: null, items: state.cart, total: cartTotal(state), createdAt: state.lastInputAt };
        return go(state, 'done', { order, cart: [], draft: null });
      }
      if (choice.id === 'qr') return startPayment(state);
      return state;

    case 'qr':
      return leavePayment(state);

    case 'done':
      return go(state, 'attract', { order: null });

    default:
      return state;
  }
}

function back(state) {
  switch (state.screen) {
    case 'select':
      if (state.cart.length > 0) return go(state, 'cart', { draft: null, cursor: PAY_CURSOR });
      // Con el jugador 2 adentro, el 1 no puede cerrar todo: espera en la grilla.
      if (state.p2) return state;
      return go(state, 'attract', { draft: null });
    case 'size':
      return go(state, 'select', { draft: null, cursor: indexOfBurger(state) });
    case 'side': {
      const burger = findBurger(state.menu, state.draft.burgerId);
      if (sizeOptions(burger).length === 1) {
        return go(state, 'select', { draft: null, cursor: indexOfBurger(state) });
      }
      return go(state, 'size', { draft: { burgerId: state.draft.burgerId }, cursor: sizeCursor(burger, state.draft.sizeId) });
    }
    case 'sauce':
      return go(state, 'side', { draft: { burgerId: state.draft.burgerId, sizeId: state.draft.sizeId } });
    case 'drink': {
      const { burgerId, sizeId, sideId } = state.draft;
      if (hasSauces(state.menu)) return go(state, 'sauce', { draft: { burgerId, sizeId, sideId } });
      return go(state, 'side', { draft: { burgerId, sizeId } });
    }
    case 'extra': {
      const { extraIds, drinkId, ...draft } = state.draft;
      return go(state, 'drink', { draft });
    }
    case 'cart':
      // Volver desde el carrito equivale a "otra": el carrito se conserva.
      return go(state, 'select', { draft: null });
    case 'checkout':
      return go(state, 'cart', { cursor: PAY_CURSOR });
    case 'qr':
      return ['creating', 'waiting'].includes(state.payment.phase) ? setPhase(state, 'cancelling', state.lastInputAt) : leavePayment(state);
    case 'done':
      return go(state, 'attract', { order: null });
    default:
      return state;
  }
}

// El combo terminado va al pedido; en el carrito queda marcada "otra".
function addToCart(state, item) {
  const { extraIds, ...rest } = item;
  const clean = extraIds && extraIds.length ? { ...rest, extraIds } : rest;
  return go(state, 'cart', { cart: [...state.cart, clean], draft: null, cursor: CART_CURSOR });
}

function sizeCursor(burger, sizeId) {
  const i = sizeOptions(burger).findIndex((s) => s.id === sizeId);
  return i === -1 ? 0 : i;
}

function indexOfBurger(state) {
  return Math.max(0, state.menu.burgers.findIndex((b) => b.id === state.draft?.burgerId));
}

/**
 * Aplica una entrada del panel arcade al estado.
 * @param {object} state
 * @param {'up'|'down'|'left'|'right'|'confirm'|'back'} input
 * @param {number} now  timestamp en ms
 */
export function handleInput(state, input, now, player = 1) {
  if (player === 2) return handleInputP2(state, input, now);
  const touched = { ...state, lastInputAt: now };
  if (state.screen === 'attract') {
    // Cualquier botón arranca el pedido.
    return confirm(touched);
  }
  if (input === 'confirm') return confirm(touched);
  if (input === 'back') return back(touched);
  return moveCursor(touched, input);
}

// ---------- jugador 2 ----------

const P2_SCREENS = ['select', 'size', 'side', 'sauce', 'drink', 'extra'];

/** Estado "como si" el jugador 2 fuera el que juega, para reusar la lógica. */
export function asP2(state) {
  const { screen, cursor, draft, message } = state.p2;
  return { ...state, screen, cursor, draft, message };
}

function joinP2(state) {
  const p2 = { screen: 'select', cursor: 0, draft: null, message: null };
  p2.cursor = firstAvailable(optionsFor({ ...state, ...p2 }));
  return { ...state, p2 };
}

function handleInputP2(state, input, now) {
  // Durante el pago y en "pedido listo" el jugador 2 no juega.
  if (['checkout', 'qr', 'done'].includes(state.screen)) return state;
  const touched = { ...state, lastInputAt: now };
  if (!state.p2) {
    // Solo entra con su botón de avanzar.
    if (input !== 'confirm') return state;
    const started = state.screen === 'attract' ? go(touched, 'select', { cart: [], draft: null }) : touched;
    return joinP2(started);
  }
  const view = asP2(touched);
  if (input === 'back' && view.screen === 'select') return { ...touched, p2: null }; // 2P se va
  let next;
  if (input === 'confirm') next = confirm(view);
  else if (input === 'back') next = back(view);
  else next = moveCursor(view, input);
  if (!P2_SCREENS.includes(next.screen)) {
    // Terminó su combo: va al pedido y vuelve a la grilla por si quiere otro.
    const cursor = Math.max(0, touched.menu.burgers.findIndex((b) => b.id === view.draft?.burgerId));
    return { ...touched, cart: next.cart, p2: { screen: 'select', cursor, draft: null, message: '¡AGREGADO!' } };
  }
  return {
    ...touched,
    p2: { screen: next.screen, cursor: next.cursor, draft: next.draft, message: next.message },
  };
}

/**
 * Llamar periódicamente. Si nadie toca nada por IDLE_TIMEOUT_MS, el pedido
 * en curso se descarta y se vuelve a la pantalla de inicio.
 */
export function tick(state, now) {
  if (state.screen === 'attract') return state;
  if (state.screen === 'qr') return tickPayment(state, now);
  const limit = state.screen === 'done' ? DONE_TIMEOUT_MS : IDLE_TIMEOUT_MS;
  if (now - state.lastInputAt >= limit) {
    return go(state, 'attract', { cart: [], draft: null, order: null });
  }
  return state;
}

export function secondsUntilIdle(state, now) {
  if (state.screen === 'qr') return Math.max(0, Math.ceil((QR_TIMEOUT_MS - (now - state.payment.startedAt)) / 1000));
  return Math.max(0, Math.ceil((IDLE_TIMEOUT_MS - (now - state.lastInputAt)) / 1000));
}

// ---------- pago con QR ----------
//
// state.payment = { ref, id, qr, total, phase, startedAt, phaseAt, timedOut }
//   creating    pidiendo el QR al servidor
//   waiting     QR en pantalla, esperando el pago
//   cancelling  el cliente volvió o se acabó el tiempo. Puede haber pagado
//               justo antes, así que se espera a que Mercado Pago confirme.
//   unknown     no hubo respuesta: se manda al cliente a la caja
//   error       no se pudo generar el QR
// `ref` lo pone app.js. El pedido solo se confirma con el evento 'paid'.

function startPayment(state) {
  const now = state.lastInputAt;
  const payment = { ref: null, id: null, qr: null, total: cartTotal(state), phase: 'creating', startedAt: now, phaseAt: now, timedOut: false };
  return go(state, 'qr', { payment });
}

function setPhase(state, phase, now, extra = {}) {
  return { ...state, payment: { ...state.payment, phase, phaseAt: now, ...extra } };
}

function leavePayment(state) {
  if (state.payment.phase === 'error') return go(state, 'checkout');
  if (state.payment.phase === 'unknown') return go(state, 'attract', { cart: [], draft: null });
  return state;
}

function tickPayment(state, now) {
  const { phase, startedAt, phaseAt } = state.payment;
  if ((phase === 'creating' || phase === 'waiting') && now - startedAt >= QR_TIMEOUT_MS) {
    return setPhase(state, 'cancelling', now, { timedOut: true });
  }
  if (phase === 'cancelling' && now - phaseAt >= QR_CANCEL_WAIT_MS) return setPhase(state, 'unknown', now);
  if ((phase === 'error' || phase === 'unknown') && now - phaseAt >= IDLE_TIMEOUT_MS) {
    return go(state, 'attract', { cart: [], draft: null });
  }
  return state;
}

/**
 * Novedad del pago `ref`. Si ya no es el pago en pantalla, no cambia nada.
 * @param {{type: 'ready'|'failed'|'paid'|'cancelled', id?: string, qr?: string, method?: string}} event
 */
export function paymentEvent(state, ref, event, now) {
  if (state.screen !== 'qr' || !ref || state.payment.ref !== ref) return state;
  const { phase, timedOut } = state.payment;
  const touched = { ...state, lastInputAt: now };
  switch (event.type) {
    case 'ready':
      // Si ya tocó "volver", queda cancelando: solo se anota el id.
      return setPhase(touched, phase === 'creating' ? 'waiting' : phase, phase === 'creating' ? now : state.payment.phaseAt, { id: event.id, qr: event.qr });
    case 'failed':
      return phase === 'creating' ? setPhase(touched, 'error', now) : go(touched, 'checkout');
    case 'paid': {
      const order = {
        number: null,
        items: state.cart,
        total: state.payment.total,
        createdAt: now,
        paid: { by: 'qr', id: event.id, method: event.method || null },
      };
      return go(touched, 'done', { order, cart: [], draft: null });
    }
    case 'cancelled': {
      const expired = timedOut || phase === 'waiting';
      const next = go(touched, 'checkout');
      return expired ? { ...next, message: 'Se terminó el tiempo del QR. No se cobró nada.' } : next;
    }
    default:
      return state;
  }
}

// ---------- número de pedido ----------

export const ORDER_DIGITS = 3;
const ORDER_MAX = 10 ** ORDER_DIGITS - 1;

/** Siguiente contador: 1, 2, … 999 y vuelve a 1. */
export function nextOrderCounter(previous) {
  const n = Number.isInteger(previous) && previous > 0 ? previous : 0;
  return n >= ORDER_MAX ? 1 : n + 1;
}

/** "A" + 7 -> "A007" */
export function formatOrderNumber(letter, counter) {
  return `${letter}${String(counter).padStart(ORDER_DIGITS, '0')}`;
}

export function assignOrderNumber(state, number) {
  if (!state.order) return state;
  return { ...state, order: { ...state.order, number } };
}
