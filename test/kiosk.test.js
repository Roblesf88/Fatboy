import { test } from 'node:test';
import assert from 'node:assert/strict';

import { MENU } from '../src/menu.js';
import {
  createState,
  handleInput,
  tick,
  optionsFor,
  cartTotal,
  describeItem,
  formatPrice,
  IDLE_TIMEOUT_MS,
} from '../src/kiosk.js';

const clone = (m) => structuredClone(m);

function press(state, ...inputs) {
  let t = state.lastInputAt;
  for (const input of inputs) state = handleInput(state, input, (t += 100));
  return state;
}

test('arranca en la pantalla de inicio y cualquier botón abre la selección', () => {
  const s = createState(MENU);
  assert.equal(s.screen, 'attract');
  assert.equal(press(s, 'left').screen, 'select');
  assert.equal(press(s, 'confirm').screen, 'select');
});

test('pedido completo: burger -> tamaño -> acompañamiento -> bebida -> carrito', () => {
  let s = press(createState(MENU), 'confirm'); // select, cursor en Bacon
  assert.equal(optionsFor(s)[s.cursor].id, 'bacon');
  s = press(s, 'confirm');
  assert.equal(s.screen, 'size');
  assert.deepEqual(optionsFor(s).map((o) => o.id), ['simple', 'doble', 'triple']);
  s = press(s, 'down', 'confirm'); // doble
  assert.equal(s.screen, 'side');
  s = press(s, 'down', 'confirm'); // papas spicy
  assert.equal(s.screen, 'drink');
  s = press(s, 'down', 'confirm'); // cola
  assert.equal(s.screen, 'cart');
  assert.deepEqual(s.cart, [{ burgerId: 'bacon', sizeId: 'doble', sideId: 'papas-spicy', drinkId: 'cola' }]);
  assert.equal(cartTotal(s), 19500 + 0 + 2500);
  assert.equal(describeItem(MENU, s.cart[0]), 'Bacon Burger Doble + Papas spicy + Cola');
  // El cursor del carrito arranca en "pagar".
  assert.equal(optionsFor(s)[s.cursor].id, 'pagar');
});

test('"otra" vuelve a la selección y conserva el carrito; "pagar" va a checkout', () => {
  let s = press(createState(MENU), 'confirm', 'confirm', 'confirm', 'confirm', 'confirm');
  assert.equal(s.screen, 'cart');
  s = press(s, 'left', 'confirm'); // otra
  assert.equal(s.screen, 'select');
  assert.equal(s.cart.length, 1);
  s = press(s, 'right', 'confirm', 'confirm', 'confirm', 'confirm'); // Classic simple
  assert.equal(s.cart.length, 2);
  assert.equal(s.cart[1].burgerId, 'classic');
  s = press(s, 'confirm'); // pagar
  assert.equal(s.screen, 'checkout');
  s = press(s, 'back');
  assert.equal(s.screen, 'cart');
});

test('"cancelar" vacía el pedido y vuelve al inicio', () => {
  let s = press(createState(MENU), 'confirm', 'confirm', 'confirm', 'confirm', 'confirm');
  s = press(s, 'right', 'confirm');
  assert.equal(s.screen, 'attract');
  assert.deepEqual(s.cart, []);
});

test('la grilla de selección se navega en 2D sin salirse por arriba/abajo', () => {
  let s = press(createState(MENU), 'confirm');
  s = press(s, 'down');
  assert.equal(s.cursor, 3);
  s = press(s, 'up', 'up');
  assert.equal(s.cursor, 0);
  s = press(s, 'left'); // izquierda da la vuelta al final
  assert.equal(s.cursor, MENU.burgers.length - 1);
});

test('una burger agotada no se puede elegir y la grilla arranca en la primera disponible', () => {
  const menu = clone(MENU);
  menu.burgers[0].available = false;
  let s = press(createState(menu), 'confirm');
  assert.equal(s.cursor, 1);
  s = press(s, 'left', 'confirm');
  assert.equal(s.screen, 'select');
  assert.match(s.message, /agotada/);
});

test('acompañamiento o bebida sin stock no avanza', () => {
  const menu = clone(MENU);
  menu.sides.find((x) => x.id === 'boniato').available = false;
  let s = press(createState(menu), 'confirm', 'confirm', 'confirm'); // side
  s = press(s, 'down', 'down', 'down', 'confirm'); // boniato
  assert.equal(s.screen, 'side');
  assert.match(s.message, /sin stock/);
});

test('productos con un solo tamaño saltean la pantalla de tamaño', () => {
  const idx = MENU.burgers.findIndex((b) => b.id === 'nuggets');
  let s = press(createState(MENU), 'confirm');
  s = { ...s, cursor: idx };
  s = press(s, 'confirm');
  assert.equal(s.screen, 'side');
  assert.equal(s.draft.sizeId, 'unica');
  s = press(s, 'back');
  assert.equal(s.screen, 'select');
  assert.equal(s.cursor, idx);
});

test('"volver" retrocede paso a paso', () => {
  let s = press(createState(MENU), 'confirm', 'right', 'confirm', 'confirm', 'confirm');
  assert.equal(s.screen, 'drink');
  s = press(s, 'back');
  assert.equal(s.screen, 'side');
  s = press(s, 'back');
  assert.equal(s.screen, 'size');
  s = press(s, 'back');
  assert.equal(s.screen, 'select');
  assert.equal(s.cursor, 1, 'vuelve a la burger que se estaba armando');
  s = press(s, 'back');
  assert.equal(s.screen, 'attract');
});

test('volver desde la selección con carrito lleno va al carrito', () => {
  let s = press(createState(MENU), 'confirm', 'confirm', 'confirm', 'confirm', 'confirm');
  s = press(s, 'left', 'confirm', 'back');
  assert.equal(s.screen, 'cart');
  assert.equal(s.cart.length, 1);
});

test('pagar sin ítems está deshabilitado', () => {
  const s = createState(MENU);
  const cart = { ...s, screen: 'cart', cursor: 1 };
  assert.equal(optionsFor(cart)[1].available, false);
  assert.equal(handleInput(cart, 'confirm', 1).screen, 'cart');
});

test('a los 30 segundos sin uso vuelve al inicio y descarta el pedido', () => {
  let s = press(createState(MENU, 0), 'confirm', 'confirm', 'confirm', 'confirm', 'confirm');
  const last = s.lastInputAt;
  assert.equal(tick(s, last + IDLE_TIMEOUT_MS - 1).screen, 'cart');
  const idle = tick(s, last + IDLE_TIMEOUT_MS);
  assert.equal(idle.screen, 'attract');
  assert.deepEqual(idle.cart, []);
});

test('cualquier entrada reinicia el contador de reposo', () => {
  let s = press(createState(MENU, 0), 'confirm');
  s = handleInput(s, 'right', 25_000);
  assert.equal(tick(s, 50_000).screen, 'select');
});

test('formatPrice usa formato argentino', () => {
  assert.equal(formatPrice(19500), '$19.500');
  assert.equal(formatPrice(0), '$0');
});

test('todos los ítems del menú tienen precios válidos', () => {
  for (const b of MENU.burgers) {
    assert.ok(Object.keys(b.prices).length > 0, b.id);
    for (const p of Object.values(b.prices)) assert.ok(Number.isInteger(p) && p > 0, b.id);
  }
  for (const x of [...MENU.sides, ...MENU.drinks]) assert.ok(Number.isInteger(x.price) && x.price >= 0, x.id);
});
