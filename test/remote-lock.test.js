import { test } from 'node:test';
import assert from 'node:assert/strict';

import { parseSheetLink, lockPlaceKey, cleanRemoteLock, lockFromTable, nextLockState, isLockedNow, lockSheetUrl, hashMasterPin } from '../src/remote-lock.js';
import { serializeMenu, parseMenuFile, readSettings } from '../src/menu-store.js';

const ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abc';
const row = (...cells) => ({ c: cells.map((v) => (v == null ? null : { v })) });

test('saca el id y la pestaña del link de la planilla', () => {
  assert.deepEqual(parseSheetLink(`https://docs.google.com/spreadsheets/d/${ID}/edit?usp=sharing`), { sheet: ID, gid: '' });
  assert.deepEqual(parseSheetLink(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=12345`), { sheet: ID, gid: '12345' });
  assert.equal(parseSheetLink('https://google.com'), null);
  assert.equal(parseSheetLink(''), null);
});

test('el nombre de la sucursal se compara sin acentos ni mayúsculas', () => {
  assert.equal(lockPlaceKey('  Parque   Sarmiento '), 'PARQUE SARMIENTO');
  assert.equal(lockPlaceKey('Peñón Céntrico'), 'PENON CENTRICO');
});

test('cada sucursal se bloquea por separado', () => {
  const table = { rows: [row('Centro', false), row('Parque', true, 'Llamar al dueño'), row('TODAS', false)] };
  assert.deepEqual(lockFromTable(table, 'PARQUE'), { locked: true, message: 'Llamar al dueño', found: true });
  assert.deepEqual(lockFromTable(table, 'CENTRO'), { locked: false, message: '', found: true });
  assert.deepEqual(lockFromTable(table, 'OTRA'), { locked: false, message: '', found: false });
});

test('la fila TODAS bloquea todas las sucursales', () => {
  const table = { rows: [row('CENTRO', false), row('PARQUE', false), row('Todas', true)] };
  assert.equal(lockFromTable(table, 'CENTRO').locked, true);
  assert.equal(lockFromTable(table, 'PARQUE').locked, true);
});

test('acepta casilla tildada o texto SI / X', () => {
  for (const v of [true, 'SI', 'sí', 'x', 'Bloqueada']) assert.equal(lockFromTable({ rows: [row('PARQUE', v)] }, 'PARQUE').locked, true, String(v));
  for (const v of [false, 'NO', '', null]) assert.equal(lockFromTable({ rows: [row('PARQUE', v)] }, 'PARQUE').locked, false, String(v));
});

test('sin internet se queda con el último estado (cortar el cable no destraba)', () => {
  const cfg = { sheet: ID, gid: '', place: 'PARQUE' };
  const locked = nextLockState({}, cfg, { locked: true, message: '', found: true }, 1);
  const offline = nextLockState(locked, cfg, { error: 'Sin conexión con Google.' }, 2);
  assert.equal(isLockedNow(offline), true);
  assert.equal(offline.error, 'Sin conexión con Google.');
});

test('el PIN maestro destraba hasta que el dueño destilde la planilla', () => {
  const cfg = { sheet: ID, gid: '', place: 'PARQUE' };
  const locked = nextLockState({}, cfg, { locked: true, message: '', found: true }, 1);
  const override = { ...locked, override: true };
  assert.equal(isLockedNow(override), false);
  // Sigue tildada: sigue destrabada acá.
  assert.equal(isLockedNow(nextLockState(override, cfg, { locked: true, message: '', found: true }, 2)), false);
  // La destilda y la vuelve a tildar: se traba de nuevo.
  const freed = nextLockState(override, cfg, { locked: false, message: '', found: true }, 3);
  assert.equal(isLockedNow(nextLockState(freed, cfg, { locked: true, message: '', found: true }, 4)), true);
});

test('los ajustes viajan en menu-datos.js a los kioscos', () => {
  const remoteLock = { sheet: ID, gid: '7', place: 'parque', master: 'abc123' };
  const data = parseMenuFile(serializeMenu({ burgers: [] }, 'x', { remoteLock }));
  assert.deepEqual(readSettings(data).remoteLock, { sheet: ID, gid: '7', place: 'PARQUE', salesUrl: '' });
  assert.equal(readSettings(parseMenuFile(serializeMenu({ burgers: [] }, 'x'))).remoteLock, null);
  assert.deepEqual(cleanRemoteLock({ sheet: ID, place: '' }), { sheet: '', gid: '', place: '', salesUrl: '' });
});

test('la dirección pide la planilla como script', () => {
  const url = lockSheetUrl({ sheet: ID, gid: '7' }, 'cb', 5);
  assert.equal(url, `https://docs.google.com/spreadsheets/d/${ID}/gviz/tq?tqx=out:json;responseHandler:cb&headers=1&gid=7&t=5`);
});

test('el PIN maestro no coincide con el mismo número como PIN de encargado', async () => {
  assert.notEqual(await hashMasterPin('1234'), await hashMasterPin('4321'));
  assert.match(await hashMasterPin('1234'), /^[0-9a-f]{64}$/);
});

import { salesPayload, cleanSalesUrl, scriptUrl, deviceAuthorized } from '../src/remote-lock.js';

test('ventas: manda el acumulado bruto del mes', () => {
  const orders = [
    { at: new Date(2026, 11, 1, 12).toISOString(), total: 1000 },
    { at: new Date(2026, 11, 15, 20).toISOString(), total: 2500 },
    { at: new Date(2026, 10, 30, 22).toISOString(), total: 999 },
  ];
  assert.equal(salesPayload(orders, new Date(2026, 11, 15, 23)), '2026-12:3500');
  // Los primeros 3 días también cierra el mes anterior.
  assert.equal(salesPayload(orders, new Date(2026, 11, 2, 9)), '2026-12:3500,2026-11:999');
  assert.equal(salesPayload([], new Date(2027, 0, 1)), '2027-01:0,2026-12:0');
});

test('ventas: solo acepta el link de "aplicación web" de Google', () => {
  const url = 'https://script.google.com/macros/s/AKfycbx1234567890abcdefghijklmnop/exec';
  assert.equal(cleanSalesUrl(` ${url} `), url);
  assert.equal(cleanSalesUrl('https://script.google.com/home/projects/abc/edit'), '');
  assert.equal(cleanSalesUrl('https://evil.com/macros/s/AKfycbx1234567890abcdefghijklmnop/exec'), '');
  assert.equal(scriptUrl(url, { accion: 'ventas', sucursal: 'PARQUE SUR', ventas: '2026-12:5' }, 'cb', 1), `${url}?accion=ventas&sucursal=PARQUE%20SUR&ventas=2026-12%3A5&callback=cb&t=1`);
});

test('ventas: el link del script viaja con la sucursal aunque no haya bloqueo', () => {
  const salesUrl = 'https://script.google.com/macros/s/AKfycbx1234567890abcdefghijklmnop/exec';
  assert.deepEqual(cleanRemoteLock({ place: 'parque', salesUrl }), { sheet: '', gid: '', place: 'PARQUE', salesUrl });
});

import { lockSheetError } from '../src/remote-lock.js';

test('si Google no deja leer, dice por qué y cómo compartirla', () => {
  assert.match(lockSheetError({ status: 'error', errors: [{ reason: 'access_denied', message: 'Access denied' }] }), /no está compartida.*Cualquier persona con el enlace/);
  assert.match(lockSheetError({ status: 'error', errors: [{ reason: 'invalid_query', detailed_message: 'Invalid <b>query</b>' }] }), /\(Invalid query\)/);
  assert.match(lockSheetError({ status: 'error' }), /Cualquier persona con el enlace/);
});

test('el PIN maestro no viaja en la carpeta (menu-datos.js)', () => {
  const remoteLock = { sheet: ID, place: 'RIVADAVIA', master: 'abc123', salesUrl: 'https://script.google.com/macros/s/AKfycbx1234567890abcdefghijklmnop/exec' };
  const text = serializeMenu({ burgers: [] }, 'x', { remoteLock });
  assert.doesNotMatch(text, /abc123|master/);
});

test('una carpeta copiada a otra PC no está autorizada', () => {
  const salesUrl = 'https://script.google.com/macros/s/AKfycbx1234567890abcdefghijklmnop/exec';
  const cfg = { sheet: ID, gid: '', place: 'RIVADAVIA', salesUrl };
  assert.equal(deviceAuthorized(cfg, null), false); // PC nueva: sin llave
  assert.equal(deviceAuthorized(cfg, { place: 'PARQUE', url: salesUrl, key: 'k' }), false);
  assert.equal(deviceAuthorized(cfg, { place: 'RIVADAVIA', url: salesUrl, key: 'k' }), true);
  assert.equal(deviceAuthorized({ place: '' }, null), true);
});
