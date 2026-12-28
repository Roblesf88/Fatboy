import { test } from 'node:test';
import assert from 'node:assert/strict';

import { MENU } from '../src/menu.js';
import { applyStock } from '../src/stock.js';
import { nextTime, parseStore, storeIsOpen } from '../src/store-hours.js';
import { branchKey, validBranchKey, isOpen, sellableMenu, checkCart, webSalesSince, paymentMatches } from '../web/orders.js';

const MASTER = 'ABCD-EFGH-JKLM-NPQR';
const menu = structuredClone(MENU);
Object.assign(menu.burgers[0], { basePrice: 10000, upcharge: { doble: 25, triple: 50 }, stock: 2, stockSetAt: '2026-12-28T20:00:00.000Z' });
menu.sides[0].price = 3000;
const combo = { burgerId: 'bacon', sizeId: 'doble', sideId: 'papas-spicy', sauceId: 'cheddar', drinkId: 'ninguna', extraIds: [] };
const live = (sales = {}) => sellableMenu(applyStock(menu, sales));

test('el total lo calcula el servidor, con el tamaño y el acompañamiento', () => {
  assert.equal(checkCart(live(), [combo, { ...combo, sizeId: 'simple', precio: 1 }]).total, 15500 + 13000);
});

test('no se vende lo que sigue en 99999 ni lo que no existe', () => {
  assert.equal(live().burgers.some((b) => b.id === 'classic'), false);
  assert.throws(() => checkCart(live(), [{ ...combo, burgerId: 'classic' }]), /menú cambió/);
  assert.throws(() => checkCart(live(), [{ ...combo, sizeId: 'unica' }]), /tamaño/);
  assert.throws(() => checkCart(live(), [{ ...combo, extraIds: ['a', 'b', 'c'] }]), /extras/);
  assert.throws(() => checkCart(live(), []), /vacío/);
  assert.throws(() => checkCart(live(), [null]), /menú cambió/);
});

test('el stock cuenta los combos del mismo pedido y lo vendido por la web', () => {
  checkCart(live(), [combo, combo]);
  assert.throws(() => checkCart(live(), [combo, combo, combo]), /stock/);
  const C = webSalesSince(menu, [
    { at: new Date('2026-12-28T19:00:00Z'), items: [combo] }, // antes de cargar el stock
    { at: new Date('2026-12-28T21:00:00Z'), items: [combo] },
  ]);
  assert.throws(() => checkCart(live({ C }), [combo, combo]), /stock/);
  checkCart(live({ C }), [combo]);
});

test('cada sucursal tiene su clave y no sirve para otra', () => {
  const key = branchKey(MASTER, 'rivadavia');
  assert.ok(validBranchKey('abcd efgh jklm npqr', 'rivadavia', key));
  assert.equal(validBranchKey(MASTER, 'parque', key), false);
  assert.equal(validBranchKey('', 'rivadavia', branchKey('', 'rivadavia')), false);
  assert.equal(validBranchKey(MASTER, 'rivadavia', undefined), false);
});

test('abierta solo si se abrió, no pasó la hora y la notebook está conectada', () => {
  const now = Date.parse('2026-12-28T22:00:00Z');
  const b = { until: '2026-12-29T02:30:00Z', seenAt: new Date(now - 5000), menu: 'x' };
  assert.ok(isOpen(b, now));
  assert.equal(isOpen({ ...b, until: null }, now), false);
  assert.equal(isOpen({ ...b, until: '2026-12-28T21:59:00Z' }, now), false);
  assert.equal(isOpen({ ...b, seenAt: new Date(now - 200_000) }, now), false);
});

test('un pago vale solo si es de ese pedido, aprobado y por el total', () => {
  const order = { id: 'x1', total: 15500 };
  const pay = { status: 'approved', external_reference: 'x1', currency_id: 'ARS', transaction_amount: 15500 };
  assert.ok(paymentMatches(pay, order));
  for (const bad of [{ status: 'pending' }, { external_reference: 'x2' }, { currency_id: 'USD' }, { transaction_amount: 1 }]) assert.equal(paymentMatches({ ...pay, ...bad }, order), false);
});

test('la tienda cierra sola en la próxima vez que se da esa hora', () => {
  const now = new Date(2026, 11, 28, 20, 0);
  assert.equal(nextTime('23:30', now).getDate(), 28);
  assert.equal(nextTime('01:00', now).getDate(), 29);
  assert.equal(nextTime('99:00', now), null);
  assert.equal(storeIsOpen(parseStore('basura')), false);
});
