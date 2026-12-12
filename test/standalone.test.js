import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { buildStandalone } from '../scripts/build-standalone.js';

test('kiosco.html está actualizado (correr: node scripts/build-standalone.js)', () => {
  const committed = readFileSync(new URL('../kiosco.html', import.meta.url), 'utf8');
  assert.equal(committed, buildStandalone());
});

test('kiosco.html no usa módulos (abre con doble clic)', () => {
  const html = buildStandalone();
  assert.doesNotMatch(html, /type="module"/);
  assert.doesNotMatch(html, /^\s*(import|export)\s/m);
});
