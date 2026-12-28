import { test } from 'node:test';
import assert from 'node:assert/strict';

import { MENU } from '../src/menu.js';
import { normalizeMenu } from '../src/menu-store.js';
import { parsePausesFile, serializePauses, syncPauses, openPause, sortedPauses, pauseDuration, PAUSES_KEEP_MS } from '../src/pauses.js';

const T1 = '2026-12-28T20:00:00.000Z';
const T2 = '2026-12-28T21:05:00.000Z';

function menuWith(pausedIds) {
  const menu = normalizeMenu(MENU, MENU);
  for (const b of menu.burgers) b.available = !pausedIds.includes(b.id);
  return menu;
}
const [A, B] = MENU.burgers.map((b) => b.id);

test('anota la hora en que se pausó y la hora en que volvió', () => {
  let log = syncPauses([], menuWith([]), T1, T1);
  assert.equal(log.length, 0);
  log = syncPauses(log, menuWith([A]), T1, T1);
  assert.deepEqual([log[0].id, log[0].from, log[0].to, log[0].open], [A, T1, null, true]);
  assert.equal(syncPauses(log, menuWith([A]), T2, T2), log, 'guardar otra cosa no toca el registro');
  log = syncPauses(log, menuWith([]), T2, T2);
  assert.deepEqual([log[0].from, log[0].to, log[0].open], [T1, T2, false]);
  assert.equal(pauseDuration(log[0]), '1 h 05 min');
  // Pausar de nuevo es otro renglón.
  log = syncPauses(log, menuWith([A]), T2, T2);
  assert.equal(log.length, 2);
  assert.equal(openPause(log, 'burgers', A).from, T2);
});

test('pausado desde antes del registro: queda sin hora de inicio', () => {
  let log = syncPauses([], menuWith([A]), null, T1);
  assert.equal(log[0].from, null);
  assert.equal(pauseDuration(log[0]), '');
  log = syncPauses(log, menuWith([]), T2, T2);
  assert.equal(log.length, 1);
  assert.equal(log[0].to, T2);
});

test('borrar un artículo pausado cierra su pausa', () => {
  const log = syncPauses([], menuWith([A]), T1, T1);
  const menu = menuWith([]);
  menu.burgers = menu.burgers.filter((b) => b.id !== A);
  assert.equal(syncPauses(log, menu, T2, T2)[0].open, false);
});

test('pausas.json: ida y vuelta, archivo roto y limpieza de lo viejo', () => {
  const log = syncPauses([], menuWith([A, B]), T1, T1);
  assert.deepEqual(parsePausesFile(serializePauses(log)), log);
  assert.equal(parsePausesFile('{roto'), null);
  const later = new Date(Date.parse(T2) + PAUSES_KEEP_MS + 1000);
  const closed = syncPauses(log, menuWith([B]), T2, T2);
  const after = syncPauses(closed, menuWith([]), later, later);
  assert.deepEqual(after.map((p) => p.id), [B]);
});

test('primero las que siguen pausadas', () => {
  let log = syncPauses([], menuWith([A]), T1, T1);
  log = syncPauses(log, menuWith([A, B]), T2, T2);
  log = syncPauses(log, menuWith([A]), '2026-12-28T22:00:00.000Z', T2);
  assert.deepEqual(sortedPauses(log).map((p) => p.id), [A, B]);
});
