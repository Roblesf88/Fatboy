import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  createCodeEntry,
  codeTap,
  codeTick,
  enteredNumber,
  tapsToDigit,
  matchesRecentOrder,
  orderValue,
  DIGIT_PAUSE_MS,
  CHECK_PAUSE_MS,
  IDLE_CANCEL_MS,
} from '../src/secret.js';
import { createWorld, stepWorld, fartPower, walkSpeed, MAX_GAS, VIEW_H } from '../src/game.js';

// Marca un número tocando el botón 1 y esperando entre dígitos.
function dial(digits, t = 0) {
  let e = createCodeEntry(t);
  for (const d of digits) {
    for (let i = 0; i < (d === 0 ? 10 : d); i++) e = codeTap(e, (t += 200));
    t += DIGIT_PAUSE_MS;
    e = codeTick(e, t);
  }
  return [e, t];
}

test('código: toques por dígito, 10 toques = 0, pausa cierra el dígito', () => {
  assert.equal(tapsToDigit(3), 3);
  assert.equal(tapsToDigit(10), 0);
  const [e, t] = dial([1, 0]);
  assert.deepEqual(e.digits, [1, 0]);
  assert.equal(e.result, null);
  assert.equal(codeTick(e, t + CHECK_PAUSE_MS - 1).result, null);
  const done = codeTick(e, t + CHECK_PAUSE_MS);
  assert.equal(done.result, 'check');
  assert.equal(enteredNumber(done), 10);
});

test('código: con 3 dígitos se revisa enseguida; sin tocar nada se cancela', () => {
  const [e] = dial([0, 0, 7]);
  assert.equal(e.result, 'check');
  assert.equal(enteredNumber(e), 7);
  assert.equal(codeTick(createCodeEntry(0), IDLE_CANCEL_MS).result, 'cancel');
});

test('código: solo vale un pedido reciente de este kiosco', () => {
  const now = Date.parse('2026-12-12T20:00:00Z');
  const orders = [
    { number: 'A007', at: '2026-12-12T19:30:00Z' },
    { number: 'A003', at: '2026-12-10T19:30:00Z' }, // viejo
    { number: 'B012', at: '2026-12-12T19:30:00Z' }, // del otro kiosco
  ];
  assert.equal(orderValue('A007', 'A'), 7);
  assert.equal(orderValue('B007', 'A'), null);
  assert.ok(matchesRecentOrder(7, orders, 'A', now));
  assert.ok(!matchesRecentOrder(3, orders, 'A', now));
  assert.ok(!matchesRecentOrder(12, orders, 'A', now));
  assert.ok(matchesRecentOrder(12, orders, 'B', now));
  assert.ok(!matchesRecentOrder(null, orders, 'A', now));
});

test('juego: sin burgers no hay pedos, con más burgers el pedo empuja más', () => {
  assert.equal(fartPower(0), 0);
  assert.ok(fartPower(MAX_GAS) > fartPower(3) && fartPower(3) > fartPower(1));
  assert.ok(walkSpeed(MAX_GAS) < walkSpeed(0), 'más gordo, más lento');

  const w = createWorld(1);
  w.burgers = [];
  stepWorld(w, new Set(), ['confirm'], 1 / 60);
  assert.equal(w.player.vy >= 0, true, 'no salta');
  assert.ok(w.events.includes('empty'));

  const w2 = createWorld(1);
  w2.burgers = [];
  w2.player.gas = 4;
  stepWorld(w2, new Set(), ['confirm'], 1 / 60);
  assert.ok(w2.player.vy < 0, 'salta');
  assert.equal(w2.player.gas, 3, 'cada pedo lo desinfla');
});

test('juego: comer una burger engorda y da un pedo', () => {
  const w = createWorld(2);
  const b = w.burgers[0];
  w.player.x = b.x;
  stepWorld(w, new Set(), [], 1 / 60);
  assert.equal(w.player.gas, 1);
  assert.equal(w.eaten, 1);
});

test('juego: caerse por abajo de la pantalla termina la partida', () => {
  const w = createWorld(3);
  w.platforms = [];
  for (let i = 0; i < 300 && !w.over; i++) stepWorld(w, new Set(), [], 1 / 30);
  assert.ok(w.over);
  assert.ok(w.events.includes('over'));
  assert.ok(w.player.y > w.camTop + VIEW_H);
});

test('juego: con pedos se puede subir de plataforma en plataforma', () => {
  const w = createWorld(4);
  w.player.gas = MAX_GAS;
  let t = 0;
  for (let i = 0; i < 60 * 3; i++, t++) stepWorld(w, new Set(), i % 40 === 0 ? ['confirm'] : [], 1 / 60);
  assert.ok(w.best > 100, `subió ${w.best}px`);
});

test('código: cada pedido abre el juego una sola vez', async () => {
  const { checkCode, orderKey } = await import('../src/secret.js');
  const now = Date.parse('2026-12-12T20:00:00Z');
  const orders = [{ number: 'A007', at: '2026-12-12T19:30:00Z' }];
  assert.equal(checkCode(7, orders, 'A', now, []), 'ok');
  assert.equal(checkCode(7, orders, 'A', now, [orderKey(orders[0])]), 'used');
  assert.equal(checkCode(8, orders, 'A', now, []), 'bad');
});

test('juego: doble pedo (dos toques en el aire) y nada más hasta aterrizar', () => {
  const w = createWorld(5);
  w.burgers = [];
  w.player.gas = 5;
  stepWorld(w, new Set(), ['confirm'], 1 / 60);
  const first = w.player.vy;
  for (let i = 0; i < 10; i++) stepWorld(w, new Set(), [], 1 / 60);
  stepWorld(w, new Set(), ['confirm'], 1 / 60);
  assert.equal(w.player.gas, 3);
  assert.ok(w.player.vy < first, 'el segundo pedo empuja más');
  for (let i = 0; i < 10; i++) stepWorld(w, new Set(), [], 1 / 60);
  stepWorld(w, new Set(), ['confirm'], 1 / 60);
  assert.equal(w.player.gas, 3, 'el tercero no sale');
});

test('juego: cada burger lo pone visiblemente más gordo', async () => {
  const { bodySize } = await import('../src/game.js');
  for (let g = 0; g < MAX_GAS; g++) assert.ok(bodySize(g + 1).w - bodySize(g).w >= 3);
});
