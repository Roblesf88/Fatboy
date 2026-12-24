// Pago con QR de Mercado Pago, del lado del kiosco.
//
// El kiosco nunca habla con Mercado Pago ni conoce el Access Token: le pide
// todo al servidor de la notebook (scripts/mercadopago.ps1).

import { qrcode } from './vendor/qrcode.js';

const MP_API = '/__fatboy/mp/';

/** Referencia única del pago (también evita que se cree dos veces). */
export function newPaymentRef(letter) {
  // randomUUID no existe en páginas http:// de la red del local.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return `FATBOY-${letter}-${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export function qrSvg(text) {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const n = code.getModuleCount();
  let path = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (code.isDark(r, c)) path += `M${c} ${r}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="Código QR"><path d="${path}"/></svg>`;
}

/** ¿El servidor tiene Mercado Pago configurado para este kiosco? */
export async function qrAvailable(kiosk) {
  if (!/^https?:$/.test(location.protocol)) return false;
  try {
    const res = await fetch(`${MP_API}listo?kiosco=${kiosk}`, { cache: 'no-store' });
    return res.ok && (await res.json()).ready === true;
  } catch {
    return false;
  }
}

export async function createQrOrder({ kiosk, ref, amount }) {
  const res = await fetch(`${MP_API}crear`, { method: 'POST', body: JSON.stringify({ kiosk, ref, amount }) });
  if (!res.ok) throw new Error(`El servidor respondió ${res.status}`);
  const { id, qr } = await res.json();
  if (!id || !qr) throw new Error('Respuesta sin QR');
  return { id, qr };
}

/**
 * Traduce el estado de Mercado Pago. Solo "processed" es un pago aprobado;
 * cualquier estado que no se conozca se sigue esperando.
 */
export function orderOutcome(status) {
  if (status === 'processed') return 'paid';
  if (['canceled', 'expired', 'refunded'].includes(status)) return 'cancelled';
  return 'pending';
}

/** Consulta una orden y, con `cancel`, antes intenta cancelarla. */
export async function checkQrOrder(id, { cancel = false } = {}) {
  const res = await fetch(`${MP_API}orden?id=${encodeURIComponent(id)}`, { method: cancel ? 'DELETE' : 'GET', cache: 'no-store' });
  if (res.status === 404) return { status: 'cancelled', method: null };
  if (!res.ok) throw new Error(`El servidor respondió ${res.status}`);
  const { status, method } = await res.json();
  return { status: orderOutcome(status), method: method || null };
}

// ---------- pagos sin resolver, guardados en esta PC ----------

const pendingKey = (letter) => `fatboy.qr.pendientes.${letter}`;

/** Guarda el menú del momento (sin fotos) para poder imprimir el ticket después. */
export function pendingEntry({ ref, id, items, total, menu }) {
  return { ref, id, items, total, menu: JSON.parse(JSON.stringify(menu, (key, value) => (key === 'image' ? undefined : value))) };
}

export function loadPending(letter) {
  try {
    const list = JSON.parse(localStorage.getItem(pendingKey(letter)));
    return Array.isArray(list) ? list.filter((e) => e?.ref && e.id && Array.isArray(e.items) && e.menu) : [];
  } catch {
    return [];
  }
}

export function savePending(letter, list) {
  try {
    localStorage.setItem(pendingKey(letter), JSON.stringify(list));
  } catch {}
}
