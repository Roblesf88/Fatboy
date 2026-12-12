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
import { createWorld, stepWorld, fartPower, walkSpeed, addPlayer2, MAX_GAS, VIEW_H, JUMP_POWER } from '../src/game.js';

// Controles del 1P (y opcional 2P) para un paso.
const ctl = (pressed = [], held = [], pressed2 = []) => [
  { held: new Set(held), pressed },
  { held: new Set(), pressed: pressed2 },
];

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

test('juego: ARRIBA salta sin pedo; el pedo solo sale en el aire', () => {
  assert.equal(fartPower(0), 0);
  assert.ok(fartPower(MAX_GAS) > fartPower(3) && fartPower(3) > fartPower(1));
  assert.ok(walkSpeed(MAX_GAS) < walkSpeed(0), 'más gordo, más lento');

  const w = createWorld(1);
  w.burgers = [];
  const p = w.players[0];
  p.gas = 3;
  stepWorld(w, ctl(['confirm']), 1 / 60);
  assert.ok(p.vy >= 0, 'en el piso el botón 1 no salta');
  assert.equal(p.gas, 3);
  stepWorld(w, ctl(['up']), 1 / 60);
  assert.ok(p.vy < 0 && p.vy > -JUMP_POWER, 'salto normal');
  assert.equal(p.gas, 3, 'el salto no gasta pedos');
  stepWorld(w, ctl(['confirm']), 1 / 60);
  assert.ok(p.vy < -JUMP_POWER, 'pedo-salto en el aire');
  assert.equal(p.gas, 2, 'cada pedo lo desinfla');
});

test('juego: sin burgers no hay pedo-salto', () => {
  const w = createWorld(1);
  w.burgers = [];
  stepWorld(w, ctl(['up']), 1 / 60);
  const vy = w.players[0].vy;
  stepWorld(w, ctl(['confirm']), 1 / 60);
  assert.ok(w.players[0].vy >= vy);
  assert.ok(w.events.includes('empty'));
});

test('juego: comer una burger engorda y da un pedo', () => {
  const w = createWorld(2);
  const b = w.burgers[0];
  w.players[0].x = b.x;
  stepWorld(w, ctl(), 1 / 60);
  assert.equal(w.players[0].gas, 1);
  assert.equal(w.eaten, 1);
});

test('juego: 3 vidas; caerse resta una y con 0 se termina', async () => {
  const { LIVES } = await import('../src/game.js');
  assert.equal(LIVES, 3);
  const w = createWorld(3);
  const p = w.players[0];
  let falls = 0;
  for (let i = 0; i < 60 * 60 && !w.over; i++) {
    if (p.out <= 0 && !p.dead && p.y < w.camTop + VIEW_H) {
      // lo tiramos abajo de la pantalla
      p.y = w.camTop + VIEW_H + 60;
      p.vy = 300;
      falls++;
    }
    stepWorld(w, ctl(), 1 / 60);
  }
  assert.ok(w.over);
  assert.equal(falls, 3);
  assert.equal(p.lives, 0);
});

const broccoliWorld = () => {
  const w = createWorld(7);
  w.burgers = [];
  const plat = w.platforms[0];
  const e = { plat, x: w.players[0].x - 5, vx: 0 };
  w.enemies = [e];
  return [w, e];
};

test('juego: tocar el brócoli resta una vida', () => {
  const [w, e] = broccoliWorld();
  stepWorld(w, ctl(), 1 / 60);
  assert.equal(w.players[0].lives, 2);
  assert.ok(w.enemies.includes(e), 'el brócoli sigue');
});

test('juego: caerle encima al brócoli lo mata', () => {
  const [w] = broccoliWorld();
  const p = w.players[0];
  p.y = -20;
  p.vy = 200;
  p.onGround = false;
  for (let i = 0; i < 10; i++) stepWorld(w, ctl(), 1 / 60);
  assert.equal(w.enemies.length, 0);
  assert.equal(p.lives, 3);
  assert.ok(w.events.includes('stomp'));
});

test('juego: saltando y con pedos se sube de plataforma en plataforma', () => {
  const w = createWorld(4);
  w.players[0].gas = MAX_GAS;
  for (let i = 0; i < 60 * 3; i++) stepWorld(w, ctl(i % 40 === 0 ? ['up'] : i % 40 === 10 ? ['confirm'] : []), 1 / 60);
  assert.ok(w.best > 100, `subió ${w.best}px`);
});

test('juego: 2P se suma con camisa azul y sus propias 3 vidas', async () => {
  const { SHIRTS } = await import('../src/game.js');
  assert.notEqual(SHIRTS[1], SHIRTS[2]);
  const w = createWorld(6);
  addPlayer2(w);
  assert.equal(w.players.length, 2);
  const p2 = w.players[1];
  assert.equal(p2.lives, 3);
  p2.y = w.camTop + VIEW_H + 80;
  p2.vy = 300;
  stepWorld(w, ctl(), 1 / 60);
  assert.equal(p2.lives, 2);
  assert.equal(w.players[0].lives, 3);
  for (let i = 0; i < 60 * 2; i++) stepWorld(w, ctl(), 1 / 60);
  assert.ok(p2.out <= 0, 'volvió');
  assert.ok(!w.over);
});

test('código: cada pedido abre el juego una sola vez', async () => {
  const { checkCode, orderKey } = await import('../src/secret.js');
  const now = Date.parse('2026-12-12T20:00:00Z');
  const orders = [{ number: 'A007', at: '2026-12-12T19:30:00Z' }];
  assert.equal(checkCode(7, orders, 'A', now, []), 'ok');
  assert.equal(checkCode(7, orders, 'A', now, [orderKey(orders[0])]), 'used');
  assert.equal(checkCode(8, orders, 'A', now, []), 'bad');
});

test('juego: hasta 2 pedos por salto y nada más hasta aterrizar', () => {
  const w = createWorld(5);
  w.burgers = [];
  const p = w.players[0];
  p.gas = 5;
  stepWorld(w, ctl(['up']), 1 / 60);
  for (const expected of [4, 3, 3]) {
    for (let i = 0; i < 10; i++) stepWorld(w, ctl(), 1 / 60);
    stepWorld(w, ctl(['confirm']), 1 / 60);
    assert.equal(p.gas, expected);
  }
});

test('juego: cada burger lo pone visiblemente más gordo', async () => {
  const { bodySize } = await import('../src/game.js');
  for (let g = 0; g < MAX_GAS; g++) assert.ok(bodySize(g + 1).w - bodySize(g).w >= 3);
});
