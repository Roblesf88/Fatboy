// Registro de ventas por fecha.
//
// Cada kiosco guarda sus pedidos del mes en `pedidos-A-2026-12.json` (o B),
// en la carpeta del kiosco, con el mismo permiso que usa para el stock. El
// dashboard lee esos archivos y arma el calendario de ventas.
//
// Ojo: son los pedidos hechos en el kiosco. Los que se cobran en la caja no
// quedan confirmados acá. Los pagados con QR sí: llevan `paid`.

import { SIZES } from './menu.js';
import { burgerPrice } from './kiosk.js';

const pad = (n) => String(n).padStart(2, '0');

/** "2026-12" del mes de una fecha (hora local de la PC). */
export function monthKey(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

/** "2026-12-12" (hora local de la PC). */
export function dayKey(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const ordersFile = (letter, month) => `pedidos-${letter}-${month}.json`;
export const ORDERS_FILE_RE = /^pedidos-([A-Z])-(\d{4}-\d{2})\.json$/;

/** Pedido tal como se guarda: con nombres y precios del momento de la venta. */
export function makeOrderRecord(menu, order, letter, at = new Date()) {
  const items = order.items.map((item) => {
    const burger = menu.burgers.find((b) => b.id === item.burgerId);
    const size = SIZES.find((s) => s.id === item.sizeId);
    const side = menu.sides.find((s) => s.id === item.sideId);
    const sauce = (menu.sauces ?? []).find((s) => s.id === item.sauceId);
    const drink = menu.drinks.find((d) => d.id === item.drinkId);
    const extras = (item.extraIds ?? []).map((id) => (menu.extras ?? []).find((e) => e.id === id)).filter(Boolean);
    const part = (thing) =>
      thing && !/^ningun|^sin-/.test(thing.id) ? { id: thing.id, name: thing.name, price: thing.price } : null;
    return {
      burger: burger
        ? {
            id: burger.id,
            name: burger.name,
            size: size && size.id !== 'unica' ? size.name : null,
            price: burgerPrice(burger, item.sizeId),
          }
        : null,
      side: part(side),
      sauce: part(sauce),
      drink: part(drink),
      extras: extras.map(part),
    };
  });
  const rec = { number: order.number, kiosk: letter, at: new Date(at).toISOString(), total: order.total, items };
  return order.paid ? { ...rec, paid: order.paid } : rec;
}

export function serializeOrders(orders) {
  return JSON.stringify({ version: 1, orders });
}

export function parseOrdersFile(text) {
  try {
    const data = JSON.parse(text);
    return Array.isArray(data?.orders) ? data.orders.filter((o) => o && typeof o.at === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Resumen de ventas entre dos días (incluidos), "AAAA-MM-DD".
 * { total, count, average, byKiosk: {A: {total,count}}, byDay: {dia: {total,count}},
 *   items: [{kind, name, qty, total, sizes: {Doble: 3}}] }  // consolidado por artículo
 */
export function summarize(orders, fromDay, toDay) {
  const out = { total: 0, count: 0, average: 0, byKiosk: {}, byDay: {}, items: [] };
  const items = new Map();
  const addItem = (kind, part) => {
    if (!part) return;
    const key = `${kind}:${part.name}`;
    const row = items.get(key) ?? { kind, name: part.name, qty: 0, total: 0, sizes: {} };
    row.qty += 1;
    row.total += Number(part.price) || 0;
    if (part.size) row.sizes[part.size] = (row.sizes[part.size] ?? 0) + 1;
    items.set(key, row);
  };
  for (const o of orders) {
    const day = dayKey(o.at);
    if (day < fromDay || day > toDay) continue;
    const total = Number(o.total) || 0;
    out.total += total;
    out.count += 1;
    const k = (out.byKiosk[o.kiosk] ??= { total: 0, count: 0 });
    k.total += total;
    k.count += 1;
    const d = (out.byDay[day] ??= { total: 0, count: 0 });
    d.total += total;
    d.count += 1;
    for (const it of o.items ?? []) {
      addItem('burger', it.burger);
      addItem('side', it.side);
      addItem('sauce', it.sauce);
      addItem('drink', it.drink);
      for (const e of it.extras ?? []) addItem('extra', e);
    }
  }
  out.average = out.count ? Math.round(out.total / out.count) : 0;
  out.items = [...items.values()].sort((a, b) => b.qty - a.qty || b.total - a.total);
  return out;
}
