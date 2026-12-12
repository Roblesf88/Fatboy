import { test } from 'node:test';
import assert from 'node:assert/strict';

import { MENU, MISSING_PRICE } from '../src/menu.js';
import { normalizeMenu, serializeMenu, parseMenuFile, cleanPrice, cleanPercent, menuFingerprint } from '../src/menu-store.js';
import { burgerPrice } from '../src/kiosk.js';

test('precio vacío o inválido queda en 99999', () => {
  assert.equal(cleanPrice(''), MISSING_PRICE);
  assert.equal(cleanPrice(null), MISSING_PRICE);
  assert.equal(cleanPrice('abc'), MISSING_PRICE);
  assert.equal(cleanPrice(-5), MISSING_PRICE);
  assert.equal(cleanPrice('15000'), 15000);
  assert.equal(cleanPrice('$15.000'), 15000);
  assert.equal(cleanPrice(0), 0);
});

test('recargo vacío o inválido queda en 0 %', () => {
  assert.equal(cleanPercent(''), 0);
  assert.equal(cleanPercent('x'), 0);
  assert.equal(cleanPercent('12,5'), 12.5);
  assert.equal(cleanPercent('20%'), 20);
});

test('el menú de fábrica pasa sin cambios por normalizeMenu', () => {
  assert.deepEqual(normalizeMenu(MENU, MENU), JSON.parse(JSON.stringify(MENU)));
});

test('normalizeMenu completa precios faltantes, ids y "Ninguno"', () => {
  const menu = normalizeMenu(
    {
      burgers: [{ name: 'Nueva Ñandú', upcharge: { doble: 'x' } }, { name: 'Nueva Ñandú', price: '' }],
      sides: [{ name: 'Mandioca', price: 3000, available: false }],
      drinks: [],
    },
    MENU,
  );
  const [a, b] = menu.burgers;
  assert.equal(a.id, 'nueva-nandu');
  assert.equal(b.id, 'nueva-nandu-2');
  assert.equal(a.basePrice, MISSING_PRICE);
  assert.deepEqual(a.upcharge, { doble: 0, triple: 0 });
  assert.equal(b.price, MISSING_PRICE);
  // "Ninguno" siempre al final.
  assert.equal(menu.sides.at(-1).id, 'ninguno');
  assert.equal(menu.sides.at(-1).price, 0);
  assert.equal(menu.sides[0].available, false);
  // Categoría vacía: se usa la de fábrica.
  assert.equal(menu.drinks.length, MENU.drinks.length);
});

test('menu-datos.js se escribe y se vuelve a leer igual', () => {
  const menu = normalizeMenu(MENU, MENU);
  menu.burgers[0].basePrice = 15000;
  menu.burgers[0].upcharge = { doble: 20, triple: 35 };
  const text = serializeMenu(menu, '2026-12-12T00:00:00.000Z');
  assert.match(text, /^\/\/ .*\nwindow\.FATBOY_MENU = \{/);
  const back = normalizeMenu(parseMenuFile(text), MENU);
  assert.equal(menuFingerprint(back), menuFingerprint(menu));
  assert.equal(burgerPrice(back.burgers[0], 'doble'), 18000);
  assert.equal(burgerPrice(back.burgers[0], 'triple'), 20300);
});

test('un archivo roto no se lee', () => {
  assert.equal(parseMenuFile('window.FATBOY_MENU = {"burg'), null);
  assert.equal(parseMenuFile(''), null);
});
