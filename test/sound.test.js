import { test } from 'node:test';
import assert from 'node:assert/strict';

import { MENU } from '../src/menu.js';
import { createState, handleInput, tick, IDLE_TIMEOUT_MS } from '../src/kiosk.js';
import { soundFor, SOUNDS, createSoundPlayer } from '../src/sound.js';

function step(state, input, now = state.lastInputAt + 100) {
  const next = handleInput(state, input, now);
  return [next, soundFor(state, next, input)];
}

test('cada acción del panel tiene su sonido', () => {
  let s = createState(MENU, 0);
  let snd;
  [s, snd] = step(s, 'confirm');
  assert.equal(snd, 'coin');
  [s, snd] = step(s, 'right');
  assert.equal(snd, 'move');
  [s, snd] = step(s, 'confirm');
  assert.equal(snd, 'confirm');
  [s, snd] = step(s, 'back');
  assert.equal(snd, 'back');
  [s, snd] = step(s, 'button5');
  assert.equal(snd, null);
});

test('elegir algo agotado suena a error, cada vez', () => {
  const menu = structuredClone(MENU);
  menu.burgers[1].available = false;
  let s = handleInput(createState(menu, 0), 'confirm', 1);
  s = handleInput(s, 'right', 2);
  let snd;
  [s, snd] = step(s, 'confirm');
  assert.equal(snd, 'error');
  [s, snd] = step(s, 'confirm');
  assert.equal(snd, 'error');
});

test('finalizar el pedido toca la fanfarria', () => {
  let s = createState(MENU, 0);
  for (const i of ['confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'confirm', 'left', 'confirm']) s = handleInput(s, i, s.lastInputAt + 1);
  assert.equal(s.screen, 'checkout');
  const [, snd] = step(s, 'confirm');
  assert.equal(snd, 'fanfare');
});

test('volver solo al inicio por reposo suena a "tiempo"', () => {
  const s = handleInput(createState(MENU, 0), 'confirm', 0);
  const next = tick(s, IDLE_TIMEOUT_MS);
  assert.equal(soundFor(s, next, null), 'timeout');
  assert.equal(soundFor(s, s, null), null);
});

test('todos los sonidos son notas válidas y sin navegador no falla', () => {
  for (const [name, notes] of Object.entries(SOUNDS)) {
    for (const [freq, start, dur, wave, vol] of notes) {
      assert.ok(freq > 20 && freq < 20000, name);
      assert.ok(start >= 0 && dur > 0 && vol > 0 && vol <= 1, name);
      assert.ok(['square', 'triangle', 'sawtooth', 'sine'].includes(wave), name);
    }
  }
  assert.doesNotThrow(() => createSoundPlayer({}).play('coin'));
});
