import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  READY,
  DELIVERED,
  REMOVED,
  PICKUP_WINDOW_MS,
  READY_TIMEOUT_MS,
  emptyPickup,
  orderKey,
  parsePickupFile,
  serializePickup,
  setPickupState,
  pickupBoard,
  orderSummary,
  minutesSince,
} from '../src/pickup.js';

const now = new Date(2026, 11, 14, 21, 0);
const ago = (min) => new Date(now.getTime() - min * 60_000).toISOString();
const order = (number, min) => ({ number, kiosk: number[0], at: ago(min), total: 1000, items: [] });

test('sin marcar, los pedidos quedan en espera del más viejo al más nuevo', () => {
  const orders = [order('A002', 5), order('B001', 10), order('A001', 20)];
  const { waiting, ready } = pickupBoard(orders, emptyPickup(), now);
  assert.deepEqual(waiting.map((o) => o.number), ['A001', 'B001', 'A002']);
  assert.deepEqual(ready, []);
});

test('listo pasa a "para retirar" (el último marcado primero); entregado y quitado desaparecen', () => {
  const orders = [order('A001', 30), order('A002', 20), order('A003', 10), order('A004', 5)];
  let p = emptyPickup();
  p = setPickupState(p, orderKey(orders[0]), READY, new Date(now.getTime() - 60_000));
  p = setPickupState(p, orderKey(orders[1]), READY, now);
  p = setPickupState(p, orderKey(orders[2]), DELIVERED, now);
  p = setPickupState(p, orderKey(orders[3]), REMOVED, now);
  const { waiting, ready } = pickupBoard(orders, p, now);
  assert.deepEqual(waiting, []);
  assert.deepEqual(ready.map((o) => o.number), ['A002', 'A001']);
  // Volver a espera.
  p = setPickupState(p, orderKey(orders[1]), null, now);
  assert.deepEqual(pickupBoard(orders, p, now).waiting.map((o) => o.number), ['A002']);
});

test('un listo que nadie entregó sale solo; los pedidos de más de 12 h no aparecen', () => {
  const orders = [order('A001', 60), order('A999', PICKUP_WINDOW_MS / 60_000 + 1)];
  const p = setPickupState(emptyPickup(), orderKey(orders[0]), READY, new Date(now.getTime() - READY_TIMEOUT_MS - 1000));
  const board = pickupBoard(orders, p, now);
  assert.deepEqual(board.ready, []);
  assert.deepEqual(board.waiting, []);
});

test('el mismo número de otro día es otro pedido (la numeración vuelve a empezar)', () => {
  const viejo = order('A001', 11 * 60);
  const nuevo = order('A001', 5);
  const p = setPickupState(emptyPickup(), orderKey(viejo), DELIVERED, now);
  assert.deepEqual(pickupBoard([viejo, nuevo], p, now).waiting.map((o) => o.at), [nuevo.at]);
});

test('retiros.json: ida y vuelta, archivo roto y limpieza de lo viejo', () => {
  const old = order('A001', 3 * 24 * 60);
  let p = setPickupState(emptyPickup(), orderKey(old), DELIVERED, now);
  p = setPickupState(p, orderKey(order('A002', 5)), READY, now);
  assert.equal(Object.keys(p.status).length, 1, 'borra lo de pedidos de hace días');
  assert.deepEqual(parsePickupFile(serializePickup(p)), p);
  assert.equal(parsePickupFile('{ roto'), null);
  assert.deepEqual(parsePickupFile('{"status":{"x":{"state":"cualquiera","at":"1"}}}'), { status: {} });
});

test('resumen del pedido para la cocina y minutos', () => {
  const o = {
    items: [
      {
        burger: { name: 'Bacon Burger', size: 'Doble' },
        side: { name: 'Papas' },
        sauce: null,
        drink: { name: 'Cola' },
        extras: [{ name: 'Huevo' }],
      },
      { burger: { name: 'Nuggets', size: null }, side: null, drink: null, extras: [] },
    ],
  };
  assert.deepEqual(orderSummary(o), ['Bacon Burger doble + Papas + Cola + Huevo', 'Nuggets']);
  assert.equal(minutesSince(ago(7), now), 7);
});
