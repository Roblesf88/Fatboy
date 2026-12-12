import { test } from 'node:test';
import assert from 'node:assert/strict';

import { MENU } from '../src/menu.js';
import { normalizeMenu, serializeMenu, parseMenuFile, readSettings } from '../src/menu-store.js';
import { applyStock, recordSale, soldCount, stockLeft, serializeSales, parseSalesFile, emptySales } from '../src/stock.js';
import { createState, handleInput, optionsFor } from '../src/kiosk.js';

function menuWithStock() {
  const menu = normalizeMenu(MENU, MENU);
  menu.burgers[0] = { ...menu.burgers[0], stock: 2, stockSetAt: 't1' }; // bacon
  menu.sides[0] = { ...menu.sides[0], stock: 1, stockSetAt: 't1' }; // papas spicy
  return menu;
}

const order = [{ burgerId: 'bacon', sizeId: 'simple', sideId: 'papas-spicy', drinkId: 'ninguna' }];

test('las ventas se suman entre kioscos y pausan al llegar a 0', () => {
  const menu = menuWithStock();
  const a = recordSale(emptySales(), menu, order);
  assert.equal(soldCount({ A: a }, 'burgers', menu.burgers[0]), 1);
  assert.equal(stockLeft({ A: a }, 'sides', menu.sides[0]), 0);
  const b = recordSale(emptySales(), menu, order);
  const eff = applyStock(menu, { A: a, B: b });
  assert.equal(eff.burgers[0].stockLeft, 0);
  assert.equal(eff.burgers[0].available, false);
  assert.equal(eff.sides[0].available, false);
  // Sin stock cargado: sin límite.
  assert.equal(eff.burgers[1].stockLeft, undefined);
  assert.equal(eff.burgers[1].available, true);
});

test('volver a cargar stock arranca la cuenta de cero', () => {
  const menu = menuWithStock();
  const a = recordSale(emptySales(), menu, order);
  menu.burgers[0].stockSetAt = 't2';
  assert.equal(stockLeft({ A: a }, 'burgers', menu.burgers[0]), 2);
  const a2 = recordSale(a, menu, order);
  assert.deepEqual(a2.sold['burgers:bacon'], { stamp: 't2', count: 1 });
});

test('ventas-X.js se escribe y se vuelve a leer', () => {
  const a = recordSale(emptySales(), menuWithStock(), order);
  const text = serializeSales('A', a);
  assert.deepEqual(parseSalesFile(text).sold, a.sold);
  assert.ok(parseSalesFile(text).savedAt);
  const win = {};
  new Function('window', text)(win);
  assert.deepEqual(win.FATBOY_VENTAS.A.sold, a.sold);
  assert.equal(parseSalesFile('(window.X = {})["A"] = {"so'), null);
});

test('el kiosco no deja pedir más de lo que queda (cuenta el carrito)', () => {
  const menu = applyStock(menuWithStock(), {});
  let s = createState(menu, 0);
  for (const input of ['confirm', 'confirm', 'confirm', 'confirm', 'confirm']) s = handleInput(s, input, 0);
  assert.equal(s.screen, 'cart');
  s = handleInput(s, 'right', 0);
  s = handleInput(s, 'confirm', 0); // otra
  assert.equal(s.screen, 'select');
  // Queda 1 bacon: se puede; las papas spicy (stock 1) ya están en el carrito.
  assert.equal(optionsFor(s)[0].available, true);
  s = handleInput(s, 'confirm', 0);
  s = handleInput(s, 'confirm', 0);
  assert.equal(s.screen, 'side');
  assert.equal(optionsFor(s)[0].available, false);
});

test('reiniciar numeración viaja en menu-datos.js', () => {
  const text = serializeMenu(normalizeMenu(MENU, MENU), 'x', { orderReset: '2026-12-12T10:00:00Z' });
  assert.equal(readSettings(parseMenuFile(text)).orderReset, '2026-12-12T10:00:00Z');
  assert.equal(readSettings(parseMenuFile(serializeMenu(MENU))).orderReset, null);
});

test('el stock se guarda en menu-datos.js', () => {
  const back = normalizeMenu(parseMenuFile(serializeMenu(menuWithStock())), MENU);
  assert.equal(back.burgers[0].stock, 2);
  assert.equal(back.burgers[0].stockSetAt, 't1');
  assert.equal(back.burgers[1].stock, undefined);
});
