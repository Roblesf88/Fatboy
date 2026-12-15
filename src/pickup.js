// Pedidos en espera y para retirar.
//
// Los kioscos ya guardan cada pedido en `pedidos-X-AAAA-MM.json` (ver
// sales.js). En el dashboard, la cocina marca con el mouse cuándo un pedido
// está listo y cuándo se entregó; eso queda en `retiros.json`, en la misma
// carpeta. La pantalla de clientes (pantalla.html) lee los dos archivos y
// muestra los números en espera a la izquierda y los listos a la derecha.
//
// Solo el dashboard escribe `retiros.json`.

export const PICKUP_FILE = 'retiros.json';

// Pedidos que se tienen en cuenta: los de las últimas 12 horas.
export const PICKUP_WINDOW_MS = 12 * 60 * 60_000;
// Un pedido listo que nadie marcó como entregado sale de la pantalla solo.
export const READY_TIMEOUT_MS = 30 * 60_000;

// Estados que guarda el dashboard. Sin estado = en espera.
export const READY = 'listo';
export const DELIVERED = 'entregado';
export const REMOVED = 'quitado';
const STATES = [READY, DELIVERED, REMOVED];

/** Identifica un pedido aunque la numeración vuelva a empezar. */
export function orderKey(order) {
  return `${order.number}|${order.at}`;
}

export function emptyPickup() {
  return { status: {} };
}

export function parsePickupFile(text) {
  try {
    const data = JSON.parse(text);
    const status = {};
    for (const [key, entry] of Object.entries(data?.status ?? {})) {
      if (entry && STATES.includes(entry.state) && typeof entry.at === 'string') status[key] = { state: entry.state, at: entry.at };
    }
    return { status };
  } catch {
    return null;
  }
}

export function serializePickup(pickup) {
  return JSON.stringify({ version: 1, savedAt: new Date().toISOString(), status: pickup.status }, null, 1);
}

/**
 * Cambia el estado de un pedido (`null` = vuelve a espera). Devuelve un estado
 * nuevo y de paso borra lo de pedidos que ya tienen más de un día.
 */
export function setPickupState(pickup, key, state, now = new Date()) {
  const limit = new Date(now).getTime() - 2 * PICKUP_WINDOW_MS;
  const status = {};
  for (const [k, entry] of Object.entries(pickup?.status ?? {})) {
    const orderAt = Date.parse(k.slice(k.indexOf('|') + 1));
    if (!(orderAt < limit)) status[k] = entry;
  }
  if (state) status[key] = { state, at: new Date(now).toISOString() };
  else delete status[key];
  return { status };
}

/**
 * Lo que se muestra: `waiting` (del más viejo al más nuevo) y `ready` (el
 * último que se marcó, primero). Cada pedido viene con `key` y, los listos,
 * con `readyAt`.
 */
export function pickupBoard(orders, pickup, now = new Date()) {
  const t = new Date(now).getTime();
  const waiting = [];
  const ready = [];
  const seen = new Set();
  for (const order of orders ?? []) {
    if (!order?.number || typeof order.at !== 'string') continue;
    const at = Date.parse(order.at);
    if (!(at > t - PICKUP_WINDOW_MS)) continue;
    const key = orderKey(order);
    if (seen.has(key)) continue;
    seen.add(key);
    const entry = pickup?.status?.[key];
    if (!entry) waiting.push({ ...order, key });
    else if (entry.state === READY && t - Date.parse(entry.at) < READY_TIMEOUT_MS) ready.push({ ...order, key, readyAt: entry.at });
  }
  waiting.sort((a, b) => (a.at < b.at ? -1 : 1));
  ready.sort((a, b) => (a.readyAt > b.readyAt ? -1 : 1));
  return { waiting, ready };
}

/** "Bacon Burger doble + papas + cola" para la tarjeta de cocina. */
export function orderSummary(order) {
  return (order.items ?? [])
    .map((it) => {
      const parts = [];
      if (it.burger) parts.push(`${it.burger.name}${it.burger.size ? ` ${it.burger.size.toLowerCase()}` : ''}`);
      for (const p of [it.side, it.sauce, it.drink, ...(it.extras ?? [])]) if (p) parts.push(p.name);
      return parts.join(' + ');
    })
    .filter(Boolean);
}

/** Minutos desde que se hizo el pedido. */
export function minutesSince(iso, now = new Date()) {
  return Math.max(0, Math.floor((new Date(now).getTime() - Date.parse(iso)) / 60_000));
}
