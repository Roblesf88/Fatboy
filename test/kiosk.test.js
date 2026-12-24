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
  burgerPrice,
  startingPrice,
  itemPrice,
  nextOrderCounter,
  formatOrderNumber,
  assignOrderNumber,
  DONE_TIMEOUT_MS,
} from '../src/kiosk.js';
import { MISSING_PRICE } from '../src/menu.js';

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
  assert.equal(optionsFor(s)[s.cursor].id, 'doble', 'DOBLE viene marcada');
  s = press(s, 'confirm'); // doble
  assert.equal(s.screen, 'side');
  s = press(s, 'confirm'); // papas spicy ("Ninguno" está al final)
  assert.equal(s.screen, 'sauce');
  s = press(s, 'confirm'); // barbacoa
  assert.equal(s.screen, 'drink');
  s = press(s, 'confirm'); // cola
  assert.equal(s.screen, 'extra');
  assert.equal(optionsFor(s)[s.cursor].id, 'listo', 'arranca en SIN EXTRAS / LISTO');
  s = press(s, 'confirm'); // sin extras
  assert.equal(s.screen, 'cart');
  assert.deepEqual(s.cart, [{ burgerId: 'bacon', sizeId: 'doble', sideId: 'papas-spicy', sauceId: 'barbacoa', drinkId: 'cola' }]);
  assert.equal(cartTotal(s), 3 * MISSING_PRICE);
  assert.equal(describeItem(MENU, s.cart[0]), 'Bacon Burger Doble + Papas spicy + salsa Barbacoa + Cola');
  // El cursor del carrito arranca en "otra": para pagar hay que moverse.
  assert.equal(optionsFor(s)[s.cursor].id, 'otra');
});

test('"otra" vuelve a la selección y conserva el carrito; "pagar" va a checkout', () => {
  let s = press(createState(MENU), 'confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'confirm');
  assert.equal(s.screen, 'cart');
  s = press(s, 'confirm'); // otra
  assert.equal(s.screen, 'select');
  assert.equal(s.cart.length, 1);
  s = press(s, 'right', 'confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'confirm'); // Classic doble
  assert.equal(s.cart.length, 2);
  assert.equal(s.cart[1].burgerId, 'classic');
  s = press(s, 'left', 'confirm'); // pagar
  assert.equal(s.screen, 'checkout');
  s = press(s, 'back');
  assert.equal(s.screen, 'cart');
  assert.equal(optionsFor(s)[s.cursor].id, 'pagar', 'volviendo del pago queda en PAGAR');
});

test('"cancelar" vacía el pedido y vuelve al inicio', () => {
  let s = press(createState(MENU), 'confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'confirm');
  s = press(s, 'right', 'confirm'); // cancelar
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
  s = press(s, 'down', 'down', 'confirm'); // boniato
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
  let s = press(createState(MENU), 'confirm', 'right', 'confirm', 'confirm', 'confirm', 'confirm', 'confirm');
  assert.equal(s.screen, 'extra');
  s = press(s, 'back');
  assert.equal(s.screen, 'drink');
  s = press(s, 'back');
  assert.equal(s.screen, 'sauce');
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
  let s = press(createState(MENU), 'confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'confirm');
  s = press(s, 'confirm', 'back');
  assert.equal(s.screen, 'cart');
  assert.equal(optionsFor(s)[s.cursor].id, 'pagar');
  assert.equal(s.cart.length, 1);
});

test('pagar sin ítems está deshabilitado', () => {
  const s = createState(MENU);
  const cart = { ...s, screen: 'cart', cursor: 0 };
  assert.equal(optionsFor(cart)[0].id, 'pagar');
  assert.equal(optionsFor(cart)[0].available, false);
  assert.equal(handleInput(cart, 'confirm', 1).screen, 'cart');
});

test('a los 30 segundos sin uso vuelve al inicio y descarta el pedido', () => {
  let s = press(createState(MENU, 0), 'confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'confirm');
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

test('precio de burger: base para la simple y % de recargo para doble y triple', () => {
  const b = { basePrice: 10000, upcharge: { doble: 20, triple: 35 } };
  assert.equal(burgerPrice(b, 'simple'), 10000);
  assert.equal(burgerPrice(b, 'doble'), 12000);
  assert.equal(burgerPrice(b, 'triple'), 13500);
  // redondeo a $100
  assert.equal(burgerPrice({ basePrice: 16500, upcharge: { doble: 9.1 } }, 'doble'), 18000);
  // sin recargo cargado: mismo precio que la base
  assert.equal(burgerPrice({ basePrice: MISSING_PRICE, upcharge: { doble: 0 } }, 'doble'), MISSING_PRICE);
  // precio único
  assert.equal(burgerPrice({ price: 16500 }, 'unica'), 16500);
  assert.equal(startingPrice(b), 10000);
});

test('el total suma burger + acompañamiento + bebida', () => {
  const menu = clone(MENU);
  Object.assign(menu.burgers[0], { basePrice: 10000, upcharge: { doble: 20, triple: 40 } });
  menu.sides[1].price = 1500;
  menu.drinks[1].price = 2500;
  const item = { burgerId: menu.burgers[0].id, sizeId: 'triple', sideId: menu.sides[1].id, drinkId: menu.drinks[1].id };
  assert.equal(itemPrice(menu, item), 14000 + 1500 + 2500);
});

test('todos los ítems del menú tienen precios válidos', () => {
  for (const b of MENU.burgers) {
    if (b.price != null) {
      assert.ok(Number.isInteger(b.price) && b.price > 0, b.id);
    } else {
      assert.ok(Number.isInteger(b.basePrice) && b.basePrice > 0, b.id);
      for (const size of ['doble', 'triple']) assert.ok(b.upcharge[size] >= 0, `${b.id} ${size}`);
    }
  }
  for (const x of [...MENU.sides, ...MENU.drinks]) assert.ok(Number.isInteger(x.price) && x.price >= 0, x.id);
});

function atCheckout() {
  const s = press(createState(MENU, 0), 'confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'left', 'confirm');
  assert.equal(s.screen, 'checkout');
  return s;
}

test('pago: solo "Finalizar pedido" (mostrador) y QR; sin QR configurado es "próximamente"', () => {
  let s = atCheckout();
  assert.deepEqual(optionsFor(s).map((o) => [o.id, o.available]), [['finalizar', true], ['qr', false]]);
  assert.equal(s.cursor, 0);
  s = press(s, 'right', 'confirm');
  assert.equal(s.screen, 'checkout');
  assert.match(s.message, /próximamente/);
});

test('finalizar guarda el pedido con su total y vacía el carrito', () => {
  let s = atCheckout();
  const total = cartTotal(s);
  const items = s.cart;
  s = press(s, 'confirm');
  assert.equal(s.screen, 'done');
  assert.deepEqual(s.cart, []);
  assert.deepEqual(s.order.items, items);
  assert.equal(s.order.total, total);
  assert.equal(s.order.number, null);
  s = assignOrderNumber(s, 'A001');
  assert.equal(s.order.number, 'A001');
  // cualquier botón vuelve al inicio
  assert.equal(press(s, 'confirm').screen, 'attract');
  assert.equal(press(s, 'back').order, null);
});

test('la pantalla de pedido listo vuelve sola al inicio a los 15 s', () => {
  const s = press(atCheckout(), 'confirm');
  assert.equal(tick(s, s.lastInputAt + DONE_TIMEOUT_MS - 1).screen, 'done');
  assert.equal(tick(s, s.lastInputAt + DONE_TIMEOUT_MS).screen, 'attract');
});

test('número de pedido: letra + 3 dígitos, de 001 a 999 y vuelve a 001', () => {
  assert.equal(formatOrderNumber('A', nextOrderCounter(NaN)), 'A001');
  assert.equal(formatOrderNumber('B', nextOrderCounter(41)), 'B042');
  assert.equal(nextOrderCounter(999), 1);
});

test('tamaño: DOBLE marcada; flechas para simple o triple; al volver queda el elegido', async () => {
  let s = press(createState(MENU), 'confirm', 'confirm');
  assert.equal(s.screen, 'size');
  assert.equal(optionsFor(s)[s.cursor].id, 'doble');
  assert.equal(optionsFor(press(s, 'up'))[press(s, 'up').cursor].id, 'simple');
  s = press(s, 'down', 'confirm'); // triple
  assert.equal(s.draft.sizeId, 'triple');
  s = press(s, 'back');
  assert.equal(optionsFor(s)[s.cursor].id, 'triple');
});

test('extras: se marcan hasta 2, se desmarcan, y suman al precio', () => {
  const menu = structuredClone(MENU);
  menu.burgers[0].basePrice = 10000;
  menu.burgers[0].upcharge = { doble: 0, triple: 0 };
  menu.sides[0].price = 1000;
  menu.drinks[0].price = 500;
  menu.extras[0].price = 300;
  menu.extras[1].price = 200;
  let s = press(createState(menu), 'confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'confirm');
  assert.equal(s.screen, 'extra');
  assert.equal(optionsFor(s).at(-1).name, 'Sin extras');
  s = press(s, 'down', 'confirm'); // extra bacon (da la vuelta desde LISTO)
  s = press(s, 'down', 'confirm'); // extra cheddar
  assert.deepEqual(s.draft.extraIds, ['extra-bacon', 'extra-cheddar']);
  assert.equal(optionsFor(s).at(-1).name, 'Listo');
  s = press(s, 'down', 'confirm'); // tercero: no se puede
  assert.match(s.message, /Máximo 2/);
  s = press(s, 'up', 'confirm'); // desmarca cheddar
  assert.deepEqual(s.draft.extraIds, ['extra-bacon']);
  s = press(s, 'up', 'up', 'confirm'); // listo (da la vuelta hacia arriba)
  assert.equal(s.screen, 'cart');
  assert.deepEqual(s.cart[0].extraIds, ['extra-bacon']);
  assert.equal(itemPrice(menu, s.cart[0]), 10000 + 1000 + 0 + 500 + 300);
  assert.match(describeItem(menu, s.cart[0]), /Extra bacon$/);
});

test('las salsas no tienen costo y "Sin salsa" va al final', () => {
  assert.ok(MENU.sauces.every((x) => x.price === 0));
  assert.equal(MENU.sauces.at(-1).id, 'sin-salsa');
});
