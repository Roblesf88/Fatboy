// Código secreto del kiosco: abre el juego escondido "FATBOY KID".
//
// En la pantalla de inicio:
//   1. Mantener la palanca ARRIBA 2 segundos -> aparece "CÓDIGO SECRETO".
//   2. Marcar el número del pedido, dígito por dígito, con el BOTÓN 1:
//      tocarlo tantas veces como el dígito (1 vez = 1 ... 9 veces = 9,
//      10 veces = 0) y esperar 2 segundos para pasar al dígito siguiente.
//   3. Después del último dígito, esperar 3 segundos (o marcar 3 dígitos):
//      si coincide con un pedido de este kiosco de las últimas 24 horas,
//      arranca el juego. Los ceros de adelante no hacen falta: A007 = 7.
//      Cada pedido abre el juego una sola vez.
//   El BOTÓN 2 cancela.

export const HOLD_UP_MS = 2000; // mantener arriba para entrar
export const DIGIT_PAUSE_MS = 2000; // pausa que cierra un dígito
export const CHECK_PAUSE_MS = 3000; // pausa después del último dígito
export const IDLE_CANCEL_MS = 10_000; // sin tocar nada, se cancela
export const MAX_DIGITS = 3;
export const VALID_FOR_MS = 24 * 60 * 60 * 1000;

export function createCodeEntry(now) {
  return { digits: [], taps: 0, lastTapAt: null, committedAt: null, openedAt: now, result: null };
}

/** Dígito que se está marcando: 1..9, y 10 toques = 0. */
export const tapsToDigit = (taps) => taps % 10;

/** Un toque del botón 1. */
export function codeTap(entry, now) {
  if (entry.result) return entry;
  return { ...entry, taps: entry.taps + 1, lastTapAt: now };
}

/**
 * Llamar seguido. Cierra el dígito tras la pausa y, al final, pide revisar.
 * `result` queda en 'check' cuando hay que comparar el número.
 */
export function codeTick(entry, now) {
  if (entry.result) return entry;
  if (entry.taps > 0 && now - entry.lastTapAt >= DIGIT_PAUSE_MS) {
    const digits = [...entry.digits, tapsToDigit(entry.taps)];
    const next = { ...entry, digits, taps: 0, committedAt: now };
    return digits.length >= MAX_DIGITS ? { ...next, result: 'check' } : next;
  }
  if (entry.taps === 0 && entry.digits.length > 0 && now - entry.committedAt >= CHECK_PAUSE_MS) {
    return { ...entry, result: 'check' };
  }
  const last = entry.lastTapAt ?? entry.openedAt;
  if (entry.taps === 0 && entry.digits.length === 0 && now - last >= IDLE_CANCEL_MS) {
    return { ...entry, result: 'cancel' };
  }
  return entry;
}

/** Número marcado (sin ceros de adelante), o null si no hay dígitos. */
export function enteredNumber(entry) {
  return entry.digits.length ? Number(entry.digits.join('')) : null;
}

/** "A007" -> 7 (solo si es de esta letra). */
export function orderValue(number, letter) {
  const m = /^([A-Z])(\d+)$/.exec(String(number ?? ''));
  if (!m || m[1] !== letter) return null;
  return Number(m[2]);
}

/** Identidad de un pedido para marcarlo como usado (el número se repite tras 999). */
export const orderKey = (o) => `${o.number}|${o.at}`;

/**
 * Pedido reciente de este kiosco con ese número, o null.
 * @param {{number:string, at:string}[]} orders  pedidos guardados
 */
export function findRecentOrder(value, orders, letter, now) {
  if (value == null || value <= 0) return null;
  const found = orders.filter((o) => {
    const at = Date.parse(o?.at);
    return orderValue(o?.number, letter) === value && Number.isFinite(at) && now - at >= -60_000 && now - at <= VALID_FOR_MS;
  });
  return found.length ? found[found.length - 1] : null;
}

/** ¿El número marcado es un pedido reciente de este kiosco? */
export function matchesRecentOrder(value, orders, letter, now) {
  return findRecentOrder(value, orders, letter, now) != null;
}

/**
 * Revisa el código. Cada pedido abre el juego una sola vez.
 * @returns {'ok'|'used'|'bad'}
 */
export function checkCode(value, orders, letter, now, used = []) {
  const order = findRecentOrder(value, orders, letter, now);
  if (!order) return 'bad';
  return used.includes(orderKey(order)) ? 'used' : 'ok';
}
