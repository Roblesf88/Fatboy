import { test } from 'node:test';
import assert from 'node:assert/strict';

import { TRACKS, compileTrack, noteFreq, trackFor, cleanMusic } from '../src/music.js';
import { normalizeMenu, serializeMenu, parseMenuFile, readSettings } from '../src/menu-store.js';
import { MENU } from '../src/menu.js';

test('notas a frecuencia', () => {
  assert.equal(noteFreq('A4'), 440);
  assert.ok(Math.abs(noteFreq('C#5') - 554.37) < 0.01);
  assert.ok(Math.abs(noteFreq('Bb3') - 233.08) < 0.01);
  assert.equal(noteFreq('-'), null);
});

for (const [name, track] of Object.entries(TRACKS)) {
  test(`la pista "${name}" compila y todas sus voces tienen el mismo largo`, () => {
    const c = compileTrack(track);
    assert.equal(c.length % 16, 0, 'compases completos');
    assert.ok(c.steps.some((s) => s.length > 0));
  });
}

test('calma en el inicio, aventura mientras se compra', () => {
  assert.equal(trackFor('attract'), 'calma');
  for (const screen of ['select', 'size', 'side', 'drink', 'cart', 'checkout']) assert.equal(trackFor(screen), 'aventura');
  assert.equal(trackFor('done'), null);
});

test('volumen y apagado viajan en menu-datos.js', () => {
  assert.deepEqual(cleanMusic(undefined), { on: true, volume: 40 });
  assert.deepEqual(cleanMusic({ on: false, volume: '150' }), { on: false, volume: 100 });
  const text = serializeMenu(normalizeMenu(MENU, MENU), 'x', { music: { on: false, volume: 25 } });
  assert.deepEqual(readSettings(parseMenuFile(text)).music, { on: false, volume: 25 });
});
