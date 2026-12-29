// Reglas de la tienda online, sin red ni base de datos (testeadas en
// test/tienda.test.js). El precio SIEMPRE se calcula acá, con el menú de la
// sucursal: lo que manda el celular son solo los ids elegidos.

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { CATEGORIES, NONE_IDS } from '../src/menu-store.js';
import { MISSING_PRICE } from '../src/menu.js';
import { MAX_EXTRAS, itemPrice, sizeOptions } from '../src/kiosk.js';
import { recordSale, soldCount } from '../src/stock.js';

export const WEB_LETTER = 'C';
export const MAX_ITEMS = 20;
// Tiempo para pagar. Mientras tanto el pedido reserva su stock.
export const PAY_WINDOW_MS = 15 * 60_000;
// Si la notebook de la sucursal no aparece en este tiempo, no se vende.
export const OFFLINE_MS = 90_000;

// ---------- claves ----------
const plainKey = (key) => String(key ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Clave de una sucursal. La calcula igual scripts/web.ps1. */
export function branchKey(master, slug) {
  return createHmac('sha256', plainKey(master)).update(`fatboy:${slug}`).digest('hex');
}

export function validBranchKey(master, slug, given) {
  if (plainKey(master).length < 12) return false;
  const digest = (v) => createHash('sha256').update(String(v ?? '')).digest();
  return timingSafeEqual(digest(branchKey(master, slug)), digest(given));
}

export const validSlug = (slug) => typeof slug === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) && slug.length <= 40;

// ---------- sucursales ----------
/** ¿Se puede comprar ahora? `until` lo pone el botón ABRIR del dashboard. */
export function isOpen({ until, seenAt, menu }, now = Date.now()) {
  return Boolean(menu) && Date.parse(until ?? '') > now && now - new Date(seenAt ?? 0).getTime() < OFFLINE_MS;
}

const priceOf = (item) => item.price ?? item.basePrice;

/** Menú que se vende online: sin artículos con el precio provisorio 99999. */
export function sellableMenu(menu) {
  const none = new Set(Object.values(NONE_IDS));
  const ok = (cat) => (item) => priceOf(item) !== MISSING_PRICE && (cat !== 'burgers' || priceOf(item) > 0 || none.has(item.id));
  return Object.fromEntries(CATEGORIES.map((cat) => [cat, (menu[cat] ?? []).filter(ok(cat))]));
}

// ---------- pedido ----------
const bad = (message) => Object.assign(new Error(message), { user: true });

/** Revisa lo que mandó el celular contra el menú (con stock aplicado) y devuelve los combos limpios y el total. */
export function checkCart(menu, items) {
  if (!Array.isArray(items) || !items.length) throw bad('El pedido está vacío.');
  if (items.length > MAX_ITEMS) throw bad(`Son hasta ${MAX_ITEMS} combos por pedido.`);
  const used = new Map();
  const pick = (cat, id) => {
    const item = (menu[cat] ?? []).find((i) => i.id === id);
    if (!item) throw bad('El menú cambió. Revisá tu pedido.');
    const key = `${cat}:${id}`;
    used.set(key, (used.get(key) ?? 0) + 1);
    if (item.available === false || (item.stockLeft != null && used.get(key) > item.stockLeft)) throw bad(`No queda suficiente stock de ${item.name}.`);
    return item.id;
  };
  const clean = items.map((raw) => {
    const burgerId = pick('burgers', raw?.burgerId);
    const burger = menu.burgers.find((b) => b.id === burgerId);
    if (!sizeOptions(burger).some((s) => s.id === raw.sizeId)) throw bad('Elegí el tamaño.');
    const extraIds = raw.extraIds ?? [];
    if (!Array.isArray(extraIds) || extraIds.length > MAX_EXTRAS || new Set(extraIds).size !== extraIds.length) throw bad(`Son hasta ${MAX_EXTRAS} extras.`);
    return {
      burgerId,
      sizeId: raw.sizeId,
      sideId: pick('sides', raw.sideId),
      sauceId: pick('sauces', raw.sauceId),
      drinkId: pick('drinks', raw.drinkId),
      extraIds: extraIds.map((id) => pick('extras', id)),
    };
  });
  const total = clean.reduce((sum, item) => sum + itemPrice(menu, item), 0);
  if (!(total > 0)) throw bad('El pedido no tiene importe.');
  return { items: clean, total };
}

/** Lo vendido por la web de los artículos con stock vigente: { sold: {...} } como ventas-C.js. */
export function webSales(menu, orders) {
  let sales = { sold: {} };
  for (const order of orders) sales = recordSale(sales, menu, order.items);
  return sales;
}

/** Igual que webSales pero solo cuenta, por artículo, los pedidos posteriores a la carga de su stock. */
export function webSalesSince(menu, orders) {
  const sold = {};
  for (const cat of CATEGORIES) {
    for (const item of menu[cat] ?? []) {
      if (item.stock == null) continue;
      const since = Date.parse(item.stockSetAt ?? '') || 0;
      const only = { burgers: [], sides: [], sauces: [], drinks: [], extras: [], [cat]: [item] };
      const sales = webSales(only, orders.filter((o) => new Date(o.at).getTime() >= since));
      if (soldCount({ C: sales }, cat, item)) Object.assign(sold, sales.sold);
    }
  }
  return { sold };
}

// ---------- pago ----------
/** ¿Este pago de Mercado Pago corresponde a este pedido y está aprobado? */
export function paymentMatches(payment, order) {
  return (
    payment?.status === 'approved' &&
    payment.external_reference === order.id &&
    payment.currency_id === 'ARS' &&
    Number(payment.transaction_amount) === Number(order.total)
  );
}
