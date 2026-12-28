// Tienda online: abierta o cerrada en esta sucursal (`tienda.json`).
//
// Se abre a mano desde la pestaña Pedidos del dashboard y se cierra sola a la
// hora elegida, así nadie paga un pedido con el local cerrado.

export const STORE_FILE = 'tienda.json';
export const DEFAULT_CLOSES = '23:30';

/** Próxima vez que el reloj marque "HH:MM" (si ya pasó, mañana). */
export function nextTime(hhmm, now = new Date()) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm ?? '');
  if (!m) return null;
  const at = new Date(now);
  at.setHours(Number(m[1]), Number(m[2]), 0, 0);
  if (at <= now) at.setDate(at.getDate() + 1);
  return at;
}

export function parseStore(text) {
  try {
    const data = JSON.parse(text);
    return {
      until: Number.isFinite(Date.parse(data?.until ?? '')) ? data.until : null,
      closes: nextTime(data?.closes) ? data.closes : DEFAULT_CLOSES,
    };
  } catch {
    return { until: null, closes: DEFAULT_CLOSES };
  }
}

export const storeIsOpen = (store, now = Date.now()) => Date.parse(store?.until ?? '') > now;
