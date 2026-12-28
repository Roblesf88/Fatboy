import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { buildStandalone, buildDashboard, buildScreen, KIOSKS, WEB_KIOSK, DASHBOARD_FILE, SCREEN_FILE } from '../scripts/build-standalone.js';

for (const { file, letter } of KIOSKS) {
  test(`${file} está actualizado (correr: npm run build)`, () => {
    const committed = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.equal(committed, buildStandalone(letter));
  });

  test(`${file} numera los pedidos con la letra ${letter}`, () => {
    assert.match(buildStandalone(letter), new RegExp(`FATBOY_KIOSK_LETTER = "${letter}"`));
  });
}

test(`${WEB_KIOSK.file} está actualizado y es el kiosco C`, () => {
  const committed = readFileSync(new URL(`../${WEB_KIOSK.file}`, import.meta.url), 'utf8');
  assert.equal(committed, buildStandalone('C', { web: true }));
  assert.match(committed, /FATBOY_KIOSK_LETTER = "C";\nwindow\.FATBOY_WEB = true/);
  assert.doesNotMatch(committed, /<script src="menu-datos\.js">/);
});

test('los archivos sueltos no usan módulos (abren con doble clic)', () => {
  const html = buildStandalone();
  assert.doesNotMatch(html, /type="module"/);
  assert.doesNotMatch(html, /^\s*(import|export)\s/m);
});

test(`${DASHBOARD_FILE} está actualizado (correr: npm run build)`, () => {
  const committed = readFileSync(new URL(`../${DASHBOARD_FILE}`, import.meta.url), 'utf8');
  assert.equal(committed, buildDashboard());
  assert.doesNotMatch(committed, /type="module"/);
});

test('los kioscos leen menu-datos.js antes de arrancar', () => {
  const html = buildStandalone();
  assert.ok(html.indexOf('<script src="menu-datos.js"></script>') < html.indexOf('FATBOY_KIOSK_LETTER'));
});

test(`${SCREEN_FILE} está actualizado (correr: npm run build)`, () => {
  const committed = readFileSync(new URL(`../${SCREEN_FILE}`, import.meta.url), 'utf8');
  assert.equal(committed, buildScreen());
  assert.doesNotMatch(committed, /type="module"/);
});
