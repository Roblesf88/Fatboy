import { test } from 'node:test';
import assert from 'node:assert/strict';

import { MENU } from '../src/menu.js';
import { createState, handleInput, optionsFor, tick, asP2, IDLE_TIMEOUT_MS, CART_ACTIONS } from '../src/kiosk.js';

let t = 0;
const p1 = (s, ...inputs) => inputs.reduce((st, i) => handleInput(st, i, (t += 100), 1), s);
const p2 = (s, ...inputs) => inputs.reduce((st, i) => handleInput(st, i, (t += 100), 2), s);

test('carrito: PAGAR a la izquierda, OTRA al medio (marcada), CANCELAR a la derecha', () => {
  assert.deepEqual(CART_ACTIONS, ['pagar', 'otra', 'cancelar']);
  const s = p1(createState(MENU), 'confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'confirm');
  assert.equal(s.screen, 'cart');
  assert.equal(optionsFor(s)[s.cursor].id, 'otra');
});

test('el jugador 2 solo aparece con su botón de avanzar', () => {
  let s = p1(createState(MENU), 'confirm');
  assert.equal(p2(s, 'down').p2, null);
  assert.equal(p2(s, 'back').p2, null);
  s = p2(s, 'confirm');
  assert.equal(s.p2.screen, 'select');
  // Desde la pantalla de inicio también arranca el pedido.
  const fromAttract = p2(createState(MENU), 'confirm');
  assert.equal(fromAttract.screen, 'select');
  assert.ok(fromAttract.p2);
});

test('cada jugador arma su combo por separado y van al mismo pedido', () => {
  let s = p2(p1(createState(MENU), 'confirm'), 'confirm');
  s = p2(s, 'right'); // 2P a Classic
  s = p1(s, 'confirm'); // 1P: Bacon -> tamaño
  assert.equal(s.screen, 'size');
  assert.equal(s.p2.screen, 'select');
  assert.equal(optionsFor(asP2(s))[s.p2.cursor].id, 'classic');
  s = p2(s, 'confirm'); // 2P: Classic -> tamaño (DOBLE marcada)
  assert.equal(optionsFor(asP2(s))[s.p2.cursor].id, 'doble');
  assert.equal(s.p2.screen, 'size');
  assert.equal(s.screen, 'size', '1P no se movió');
  s = p2(s, 'confirm', 'confirm', 'confirm', 'confirm', 'up', 'confirm'); // doble, papas spicy, barbacoa, cola
  assert.equal(s.p2.screen, 'extra');
  s = p2(s, 'down', 'confirm'); // ya marcó el último extra; baja a LISTO
  assert.equal(s.cart.length, 1);
  assert.deepEqual(s.cart[0], { burgerId: 'classic', sizeId: 'doble', sideId: 'papas-spicy', sauceId: 'barbacoa', drinkId: 'cola', extraIds: ['cebolla-caramelizada'] });
  assert.equal(s.p2.screen, 'select');
  assert.match(s.p2.message, /AGREGADO/);
  s = p1(s, 'confirm', 'confirm', 'confirm', 'confirm', 'confirm'); // doble, papas, salsa, cola, sin extras
  assert.equal(s.screen, 'cart');
  assert.equal(s.cart.length, 2);
});

test('no se puede pagar mientras el 2P arma su combo; al pagar, 2P sale', () => {
  let s = p2(p1(createState(MENU), 'confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'confirm'), 'confirm');
  assert.equal(s.screen, 'cart');
  s = p2(s, 'confirm'); // 2P eligió burger -> tamaño
  s = p1(s, 'left'); // 1P va a PAGAR
  assert.equal(optionsFor(s)[0].available, false);
  assert.equal(p1(s, 'confirm').screen, 'cart');
  assert.match(p1(s, 'confirm').message, /2P/);
  s = p2(s, 'back', 'back'); // 2P vuelve a la grilla y se va
  assert.equal(s.p2, null);
  s = p2(s, 'confirm'); // vuelve a entrar, sin combo en curso
  s = p1(s, 'confirm');
  assert.equal(s.screen, 'checkout');
  assert.equal(s.p2, null);
  assert.equal(p2(s, 'confirm').p2, null, 'durante el pago 2P no entra');
});

test('el reposo vuelve al inicio también con 2P', () => {
  let s = p2(createState(MENU, 0), 'confirm');
  s = tick(s, s.lastInputAt + IDLE_TIMEOUT_MS);
  assert.equal(s.screen, 'attract');
  assert.equal(s.p2, null);
});
