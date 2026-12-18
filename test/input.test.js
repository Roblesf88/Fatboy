import { test } from 'node:test';
import assert from 'node:assert/strict';

import { mapKey, padSnapshot, newlyPressed } from '../src/input.js';

test('teclado: flechas y botones 1/2', () => {
  assert.equal(mapKey('ArrowUp'), 'up');
  assert.equal(mapKey('Enter'), 'confirm');
  assert.equal(mapKey('1'), 'confirm');
  assert.equal(mapKey('Escape'), 'back');
  assert.equal(mapKey('2'), 'back');
  assert.equal(mapKey('6'), 'button6');
  assert.equal(mapKey('q'), null);
});

const pad = (pressedIdx = [], axes = [0, 0]) => ({
  buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: pressedIdx.includes(i) })),
  axes,
});

test('gamepad: palanca por ejes y por d-pad', () => {
  assert.deepEqual([...padSnapshot(pad([], [-1, 0]))], ['left']);
  assert.deepEqual([...padSnapshot(pad([], [0, 1]))], ['down']);
  assert.deepEqual([...padSnapshot(pad([], [0.2, -0.3]))], []);
  assert.deepEqual([...padSnapshot(pad([12]))], ['up']);
});

test('gamepad: botones 1 a 6', () => {
  assert.deepEqual([...padSnapshot(pad([0, 1, 5]))].sort(), ['back', 'button6', 'confirm']);
});

test('solo se dispara al presionar, no mientras se mantiene', () => {
  const a = padSnapshot(pad([0]));
  const b = padSnapshot(pad([0], [1, 0]));
  assert.deepEqual(newlyPressed(new Set(), a), ['confirm']);
  assert.deepEqual(newlyPressed(a, b), ['right']);
  assert.deepEqual(newlyPressed(b, b), []);
});

test('jugador 2: W A S D, F avanzar, G volver', async () => {
  const { mapKeyPlayer } = await import('../src/input.js');
  assert.deepEqual(mapKeyPlayer('w'), ['up', 2]);
  assert.deepEqual(mapKeyPlayer('A'), ['left', 2]);
  assert.deepEqual(mapKeyPlayer('f'), ['confirm', 2]);
  assert.deepEqual(mapKeyPlayer('g'), ['back', 2]);
  assert.deepEqual(mapKeyPlayer('Enter'), ['confirm', 1]);
  assert.deepEqual(mapKeyPlayer('z'), ['confirm', 1]);
  assert.equal(mapKeyPlayer('q'), null);
});

test('el segundo joystick conectado es el jugador 2', async () => {
  const { padPlayers } = await import('../src/input.js');
  const players = padPlayers([null, { index: 1 }, { index: 3 }]);
  assert.equal(players.get(1), 1);
  assert.equal(players.get(3), 2);
});

test('una sola placa: botones 9-12 mueven al 2P y 3-4 son avanzar/volver del 2P', async () => {
  const { padPlayerSnapshot } = await import('../src/input.js');
  // Índices de la Gamepad API: botón 9 de Windows = 8.
  assert.deepEqual([...padPlayerSnapshot(pad([8]))], ['2:up']);
  assert.deepEqual([...padPlayerSnapshot(pad([9]))], ['2:down']);
  assert.deepEqual([...padPlayerSnapshot(pad([10]))], ['2:left']);
  assert.deepEqual([...padPlayerSnapshot(pad([11]))], ['2:right']);
  assert.deepEqual([...padPlayerSnapshot(pad([2, 3]))].sort(), ['2:back', '2:confirm']);
  // La palanca y los botones 1 y 2 siguen siendo del 1P.
  assert.deepEqual([...padPlayerSnapshot(pad([0, 1], [-1, 0]))].sort(), ['1:back', '1:confirm', '1:left']);
  // La segunda placa conectada es toda del 2P.
  assert.deepEqual([...padPlayerSnapshot(pad([0], [0, 1]), 2)].sort(), ['2:confirm', '2:down']);
});

test('los botones del 2P se pueden cambiar y se guardan en la PC', async () => {
  const { padPlayerSnapshot, loadP2Buttons, saveP2Buttons, DEFAULT_P2_BUTTONS } = await import('../src/input.js');
  const data = new Map();
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
  assert.deepEqual(loadP2Buttons(storage), DEFAULT_P2_BUTTONS);
  saveP2Buttons({ 11: 'up', 8: 'right', 9: 'left', 10: 'down', 4: 'confirm', 5: 'back' }, storage);
  const map = loadP2Buttons(storage);
  assert.deepEqual([...padPlayerSnapshot(pad([11]), 1, map)], ['2:up']);
  assert.deepEqual([...padPlayerSnapshot(pad([2]), 1, map)], ['1:button3']);
  saveP2Buttons(null, storage);
  assert.deepEqual(loadP2Buttons(storage), DEFAULT_P2_BUTTONS);
});

test('anda con un Gamepad de verdad (datos en getters, no se copian con {...pad})', async () => {
  const { padPlayerSnapshot } = await import('../src/input.js');
  class FakeGamepad {
    get buttons() { return Array.from({ length: 12 }, (_, i) => ({ pressed: i === 0 || i === 8 })); }
    get axes() { return [-1, 0]; }
  }
  assert.deepEqual([...padPlayerSnapshot(new FakeGamepad())].sort(), ['1:confirm', '1:left', '2:up']);
});
