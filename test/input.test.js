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
