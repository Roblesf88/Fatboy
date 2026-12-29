// Registro de pausas: a qué hora se pausó y a qué hora volvió a la venta cada
// artículo. Queda en `pausas.json`, en la carpeta del kiosco. Solo lo escribe
// el dashboard, cada vez que guarda el menú (ver saveNow en dashboard.js): así
// se anota cualquier pausa, con o sin PIN.
//
// Lo que se agota solo por stock no es una pausa y no se anota acá.

import { CATEGORIES } from './menu-store.js';

export const PAUSES_FILE = 'pausas.json';
export const PAUSES_KEEP_MS = 90 * 24 * 60 * 60_000;

const isoOrNull = (v) => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : null);

/** Lista de { cat, id, name, from, to, open }. `from` / `to` null = no se sabe la hora. */
export function parsePausesFile(text) {
  try {
    const data = JSON.parse(text);
    if (!Array.isArray(data?.pauses)) return null;
    return data.pauses
      .filter((p) => p && CATEGORIES.includes(p.cat) && typeof p.id === 'string')
      .map((p) => ({ cat: p.cat, id: p.id, name: String(p.name ?? p.id), from: isoOrNull(p.from), to: isoOrNull(p.to), open: p.open === true }));
  } catch {
    return null;
  }
}

export function serializePauses(pauses, savedAt = new Date().toISOString()) {
  return JSON.stringify({ version: 1, savedAt, pauses }, null, 1);
}

export function openPause(pauses, cat, id) {
  return pauses.find((p) => p.open && p.cat === cat && p.id === id) ?? null;
}

/**
 * Pone el registro al día con el menú: abre una pausa por cada artículo que
 * quedó pausado y cierra las de los que volvieron a la venta (o se borraron).
 * `at` es la hora del cambio, o null si el cambio se hizo antes y no se sabe.
 * Devuelve la misma lista si no hubo cambios.
 */
export function syncPauses(pauses, menu, at, now = new Date()) {
  const stamp = at == null ? null : new Date(at).toISOString();
  let changed = false;
  const paused = new Map();
  for (const cat of CATEGORIES) {
    for (const item of menu[cat] ?? []) if (item.available === false) paused.set(`${cat}:${item.id}`, { cat, item });
  }
  const out = pauses.map((p) => {
    if (!p.open) return p;
    if (paused.delete(`${p.cat}:${p.id}`)) return p;
    changed = true;
    return { ...p, to: stamp, open: false };
  });
  for (const { cat, item } of paused.values()) {
    changed = true;
    out.push({ cat, id: item.id, name: item.name, from: stamp, to: null, open: true });
  }
  if (!changed) return pauses;
  const limit = new Date(now).getTime() - PAUSES_KEEP_MS;
  return out.filter((p) => p.open || Date.parse(p.to ?? p.from) >= limit);
}

/** Para mostrar: primero las que siguen pausadas, después de la más nueva a la más vieja. */
export function sortedPauses(pauses) {
  const time = (p) => p.from ?? p.to ?? '';
  return [...pauses].sort((a, b) => b.open - a.open || (time(a) < time(b) ? 1 : time(a) > time(b) ? -1 : 0));
}

/** "8 min", "2 h 05 min", "3 días". Vacío si falta alguna hora. */
export function pauseDuration(p, now = new Date()) {
  const end = p.open ? new Date(now).getTime() : Date.parse(p.to);
  const mins = Math.floor((end - Date.parse(p.from)) / 60_000);
  if (!p.from || !Number.isFinite(mins) || mins < 0) return '';
  if (mins < 1) return 'menos de 1 min';
  if (mins < 60) return `${mins} min`;
  if (mins < 48 * 60) return `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, '0')} min`;
  return `${Math.floor(mins / 1440)} días`;
}
