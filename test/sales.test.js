import { test } from 'node:test';
import assert from 'node:assert/strict';

import { MENU } from '../src/menu.js';
import { normalizeMenu } from '../src/menu-store.js';
import { makeOrderRecord, summarize, dayKey, monthKey, ordersFile, serializeOrders, parseOrdersFile, ORDERS_FILE_RE } from '../src/sales.js';

const menu = normalizeMenu(MENU, MENU);
menu.burgers[0].basePrice = 10000; // bacon
menu.burgers[0].upcharge = { doble: 20, triple: 40 };
menu.sides[0].price = 3000; // papas spicy
menu.drinks[0].price = 2000; // cola

const order = (items, total) => ({ number: 'A001', items, total });
const at = (d, h = 13) => new Date(2026, 11, d, h, 0);

test('fechas y nombre de archivo por mes', () => {
  assert.equal(dayKey(at(5)), '2026-12-05');
  assert.equal(monthKey(at(5)), '2026-12');
  assert.equal(ordersFile('B', '2026-12'), 'pedidos-B-2026-12.json');
  assert.deepEqual(ORDERS_FILE_RE.exec('pedidos-B-2026-12.json').slice(1), ['B', '2026-12']);
});

test('el pedido se guarda con nombres, tamaño y precios del momento', () => {
  const rec = makeOrderRecord(menu, order([{ burgerId: 'bacon', sizeId: 'doble', sideId: 'papas-spicy', drinkId: 'ninguna' }], 15000), 'A', at(5));
  assert.deepEqual(rec.items[0].burger, { id: 'bacon', name: 'Bacon Burger', size: 'Doble', price: 12000 });
  assert.deepEqual(rec.items[0].side, { id: 'papas-spicy', name: 'Papas spicy', price: 3000 });
  assert.equal(rec.items[0].drink, null, '"Ninguna" no cuenta');
  assert.deepEqual(parseOrdersFile(serializeOrders([rec])), [rec]);
  assert.deepEqual(parseOrdersFile('{"orders": [ roto'), []);
});

test('consolidado del día: cantidad y total por artículo, por kiosco y por día', () => {
  const bacon = (sizeId) => ({ burgerId: 'bacon', sizeId, sideId: 'papas-spicy', drinkId: 'cola' });
  const orders = [
    makeOrderRecord(menu, order([bacon('simple'), bacon('doble')], 29000 + 2000), 'A', at(5)),
    makeOrderRecord(menu, order([bacon('simple')], 15000), 'B', at(5, 21)),
    makeOrderRecord(menu, order([bacon('triple')], 19000), 'A', at(6)),
  ];
  const day = summarize(orders, '2026-12-05', '2026-12-05');
  assert.equal(day.count, 2);
  assert.equal(day.total, 46000);
  assert.equal(day.average, 23000);
  assert.deepEqual(day.byKiosk, { A: { total: 31000, count: 1 }, B: { total: 15000, count: 1 } });
  const baconRow = day.items.find((i) => i.name === 'Bacon Burger');
  assert.equal(baconRow.qty, 3);
  assert.deepEqual(baconRow.sizes, { Simple: 2, Doble: 1 });
  assert.equal(baconRow.total, 10000 + 12000 + 10000);
  assert.equal(day.items.find((i) => i.name === 'Papas spicy').qty, 3);

  const month = summarize(orders, '2026-12-01', '2026-12-31');
  assert.equal(month.count, 3);
  assert.deepEqual(Object.keys(month.byDay), ['2026-12-05', '2026-12-06']);
});
