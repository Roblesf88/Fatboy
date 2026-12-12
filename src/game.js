// Juego escondido "FATBOY ¡A LA CIMA!": el leñador FATBOY sube a puro pedo.
//
// Plataformas verticales: salta con ARRIBA y, en el aire, cada pedo lo
// impulsa más. Come burgers, se pone más gordo y tiene más pedos. Sin
// burgers no hay pedos (solo el salto normal).
// Cuantas más comió, más fuerte es el pedo. Cada pedo lo desinfla un poco.
// Si se cae, o lo toca el brócoli sin burgers en la panza, pierde una vida.
//
// Todo es original: dibujos hechos con código, sonidos sintetizados en el
// momento y música en music.js (pista "trepada").
//
//   Palanca ◀ ▶   caminar
//   Palanca ▲     saltar (sin pedo, desde una plataforma)
//   Botón 1       en el aire: ¡pedo-salto! (hasta 2 por salto)
//   Botón 2       pausa / salir
//   2P (W A S D, F, G o el segundo joystick): se suma con su botón 1.
//   3 vidas = 3 intentos. El brócoli te saca una burger; si te toca sin
//   burgers (o te caés), se pierde una vida
//   (con 2P, cuando se quemaron los dos). Al brócoli se lo aplasta
//   cayéndole encima. Sin vidas, vuelve solo al inicio del kiosco.
//   1P camisa roja, 2P camisa azul.
//
// Se vuelve solo al inicio del kiosco tras EXIT_IDLE_MS sin tocar nada.

export const VIEW_W = 480;
export const VIEW_H = 270;
export const PLAY_L = 120; // la columna donde se juega (el resto es el tablero)
export const PLAY_R = 360;
export const GRAVITY = 900;
export const MAX_GAS = 9;
export const EXIT_IDLE_MS = 20_000;
export const FINAL_MS = 7000; // cartel de GAME OVER antes de volver al kiosco
const FART_COOLDOWN = 0.12;
export const FARTS_PER_JUMP = 2; // pedos en el aire por salto
export const LIVES = 3; // intentos por código; después vuelve al inicio del kiosco
export const JUMP_POWER = 315; // salto normal con ARRIBA (sin pedo)
const PX_PER_METER = 10;

/** Impulso del pedo según cuántas burgers tiene en la panza. */
export function fartPower(gas) {
  return gas > 0 ? 270 + 24 * gas : 0;
}

/** Más gordo, más lento para caminar. */
export function walkSpeed(gas) {
  return Math.max(55, 120 - gas * 7);
}

/** Tamaño del leñador: crece con cada burger. */
export function bodySize(gas) {
  return { w: 13 + gas * 3, h: 25 + gas * 1.2 };
}

// Números al azar repetibles (para que los tests sean siempre iguales).
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SHIRTS = { 1: '#c8282d', 2: '#2a5bd7' }; // 1P camisa roja, 2P azul

function makePlayer(id, x, y = 0) {
  return {
    id,
    x,
    y,
    vx: 0,
    vy: 0,
    onGround: y === 0,
    on: null,
    gas: 0,
    face: id === 2 ? -1 : 1,
    hurt: 0,
    cooldown: 0,
    puff: 0,
    airFarts: 0,
    eaten: 0,
    dead: false, // afuera hasta el próximo intento
    nag: -9,
  };
}

export function createWorld(seed = Date.now(), players = 1) {
  const mid = (PLAY_L + PLAY_R) / 2;
  const world = {
    rand: rng(seed),
    time: 0,
    over: false,
    players: [makePlayer(1, players === 2 ? mid - 30 : mid)],
    platforms: [{ x: PLAY_L, y: 0, w: PLAY_R - PLAY_L, vx: 0, floor: true }],
    burgers: [],
    enemies: [],
    clouds: [],
    popups: [],
    events: [],
    camTop: -VIEW_H + 40,
    nextY: -42,
    best: 0, // altura máxima en px
    eaten: 0,
  };
  if (players === 2) world.players.push(makePlayer(2, mid + 30));
  // Burgers en el piso para arrancar.
  for (const dx of [-80, -40, 40, 80]) world.burgers.push({ x: mid + dx, y: -6 });
  generate(world);
  return world;
}

/** Se suma el jugador 2 en medio de la partida (aparece al lado del 1P). */
export function addPlayer2(world) {
  if (world.players.some((p) => p.id === 2)) return world;
  const p1 = world.players[0];
  const p2 = makePlayer(2, Math.min(PLAY_R - 20, p1.x + 20), p1.y - 30);
  p2.hurt = 1.5;
  world.players.push(p2);
  world.events.push('join');
  popup(world, p2.x, p2.y - 30, '¡LLEGÓ EL 2P!', SHIRTS[2]);
  return world;
}

export const meters = (world) => Math.floor(world.best / PX_PER_METER);

function generate(world) {
  const { rand } = world;
  while (world.nextY > world.camTop - 120) {
    const y = world.nextY;
    const height = -y;
    const w = Math.max(30, 74 - height / 120 - rand() * 26);
    const x = PLAY_L + 4 + rand() * (PLAY_R - PLAY_L - 8 - w);
    const moving = height > 700 && rand() < Math.min(0.45, height / 6000);
    const plat = { x, y, w, vx: moving ? (rand() < 0.5 ? -1 : 1) * (25 + rand() * 25) : 0 };
    world.platforms.push(plat);
    // Burger arriba de la plataforma (casi siempre).
    if (rand() < Math.max(0.7, 0.95 - height / 8000)) {
      plat.burger = { x: x + w / 2, y: y - 6, plat };
      world.burgers.push(plat.burger);
    }
    // Burgers flotando en el aire.
    if (rand() < 0.35) world.burgers.push({ x: PLAY_L + 12 + rand() * (PLAY_R - PLAY_L - 24), y: y + 22 });
    // Brócoli caminando en plataformas anchas, más arriba.
    if (height > 450 && w > 46 && !moving && rand() < Math.min(0.3, height / 5000)) {
      world.enemies.push({ plat, x: x + 8, vx: 22 + rand() * 14 });
    }
    world.nextY -= 38 + rand() * 12 + Math.min(16, height / 250);
  }
  // Lo que quedó muy abajo se borra.
  const bottom = world.camTop + VIEW_H + 60;
  world.platforms = world.platforms.filter((p) => p.y < bottom);
  world.burgers = world.burgers.filter((b) => !b.eaten && b.y < bottom);
  world.enemies = world.enemies.filter((e) => e.plat.y < bottom);
}

function popup(world, x, y, text, color = '#ffc21a') {
  world.popups.push({ x, y, text, color, life: 1 });
}

function nag(world, p, text) {
  if (world.time - p.nag < 1.2) return;
  p.nag = world.time;
  popup(world, p.x, p.y - 34, text, '#3fd8ff');
}

// Salto normal con ARRIBA: sin pedo, solo desde una plataforma.
function jump(world, p) {
  if (!p.onGround) return;
  p.vy = -JUMP_POWER;
  p.onGround = false;
  p.on = null;
  p.airFarts = 0;
  world.events.push('jump');
}

// Pedo-salto con el BOTÓN 1: solo en el aire, para saltar más.
function fart(world, p) {
  if (p.cooldown > 0) return;
  if (p.onGround) {
    nag(world, p, '¡PRIMERO SALTÁ CON ▲!');
    return;
  }
  if (p.gas <= 0) {
    world.events.push('empty');
    nag(world, p, '¡SIN PEDOS! COMÉ UNA BURGER');
    p.cooldown = FART_COOLDOWN;
    return;
  }
  if (p.airFarts >= FARTS_PER_JUMP) return;
  // Cada pedo suma al impulso que ya traía (llega más lejos).
  p.vy = Math.min(p.vy, 0) * 0.45 - fartPower(p.gas);
  p.airFarts += 1;
  world.events.push({ fart: p.gas });
  p.gas -= 1;
  p.cooldown = FART_COOLDOWN;
  p.puff = 0.25;
  for (let i = 0; i < 5 + p.gas; i++) {
    world.clouds.push({
      x: p.x - p.face * 4 + (world.rand() - 0.5) * 10,
      y: p.y - 4 + world.rand() * 4,
      vx: (world.rand() - 0.5) * 40,
      vy: 20 + world.rand() * 40,
      r: 3 + world.rand() * 4,
      life: 1,
    });
  }
}

const overlaps = (ax, ay, aw, ah, bx, by, bw, bh) => ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
const NO_INPUT = { held: new Set(), pressed: [] };

function stepPlayer(world, p, { held, pressed }, dt) {
  p.cooldown = Math.max(0, p.cooldown - dt);
  p.hurt = Math.max(0, p.hurt - dt);
  p.puff = Math.max(0, p.puff - dt);

  for (const input of pressed) {
    if (input === 'up') jump(world, p);
    else if (input === 'confirm') fart(world, p);
  }

  // Caminar (también se maneja un poco en el aire).
  const dir = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
  if (dir) p.face = dir;
  const target = dir * walkSpeed(p.gas);
  p.vx += (target - p.vx) * Math.min(1, dt * (p.onGround ? 14 : 6));
  if (p.onGround && p.on?.vx) p.x += p.on.vx * dt;

  // Gravedad y movimiento.
  const prevY = p.y;
  p.vy = Math.min(p.vy + GRAVITY * dt, 520);
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  const { w, h } = bodySize(p.gas);
  p.x = Math.max(PLAY_L + w / 2, Math.min(PLAY_R - w / 2, p.x));

  // Aterrizar (las plataformas se atraviesan desde abajo).
  const falling = p.vy > 0;
  p.onGround = false;
  p.on = null;
  if (p.vy >= 0) {
    for (const plat of world.platforms) {
      if (prevY <= plat.y + 0.5 && p.y >= plat.y && p.x + w / 2 > plat.x && p.x - w / 2 < plat.x + plat.w) {
        p.y = plat.y;
        p.vy = 0;
        p.onGround = true;
        p.on = plat;
        p.airFarts = 0;
        break;
      }
    }
  }

  // Comer burgers.
  for (const b of world.burgers) {
    if (b.eaten || !overlaps(p.x - w / 2, p.y - h, w, h, b.x - 7, b.y - 6, 14, 12)) continue;
    b.eaten = true;
    world.eaten += 1;
    p.eaten += 1;
    if (p.gas >= MAX_GAS) {
      world.events.push('burp');
      popup(world, b.x, b.y - 12, '¡PANZA LLENA!', '#ff3fa4');
    } else {
      p.gas += 1;
      world.events.push('eat');
      popup(world, b.x, b.y - 12, p.gas >= 6 ? '¡SÚPER PEDO!' : '¡ÑAM!');
    }
  }

  // Brócoli: si le caés encima, lo aplastás; si te toca, perdés una vida.
  for (const e of world.enemies) {
    if (e.dead || !overlaps(p.x - w / 2, p.y - h, w, h, e.x, e.plat.y - 12, 10, 12)) continue;
    if (falling && prevY <= e.plat.y - 12 + 5) {
      e.dead = true;
      p.vy = -260;
      p.onGround = false;
      p.on = null;
      p.airFarts = 0;
      world.events.push('stomp');
      popup(world, e.x + 5, e.plat.y - 20, '¡CHAU BRÓCOLI!', '#5fd34a');
    } else if (p.hurt <= 0) {
      if (p.gas > 0) {
        // Le saca una burger de la panza y lo empuja; titila un rato.
        p.gas -= 1;
        p.hurt = 1.5;
        p.vy = -170;
        p.vx = (p.x < e.x + 5 ? -1 : 1) * 160;
        world.events.push('hurt');
        popup(world, p.x, p.y - h - 10, '¡PUAJ! −1 BURGER', '#5fd34a');
      } else knockOut(world, p, '¡PUAJ, BRÓCOLI!');
    }
  }
  world.enemies = world.enemies.filter((e) => !e.dead);
}

/** Se quemó: queda afuera hasta el próximo intento. */
function knockOut(world, p, text) {
  if (p.dead) return;
  p.dead = true;
  world.events.push('hurt');
  popup(world, p.x, Math.min(p.y, world.camTop + VIEW_H - 20) - 30, text, SHIRTS[p.id]);
}

/**
 * Avanza el mundo `dt` segundos.
 * @param {{held:Set<string>, pressed:string[]}[]} controls  uno por jugador (1P, 2P)
 */
export function stepWorld(world, controls, dt) {
  if (world.over) return world;
  world.time += dt;

  // Plataformas que se mueven y brócolis que caminan.
  for (const plat of world.platforms) {
    if (!plat.vx) continue;
    plat.x += plat.vx * dt;
    if (plat.x < PLAY_L + 2 || plat.x + plat.w > PLAY_R - 2) {
      plat.vx = -plat.vx;
      plat.x = Math.max(PLAY_L + 2, Math.min(PLAY_R - 2 - plat.w, plat.x));
    }
    if (plat.burger && !plat.burger.eaten) plat.burger.x = plat.x + plat.w / 2;
  }
  for (const e of world.enemies) {
    e.x += e.vx * dt;
    if (e.x < e.plat.x + 2 || e.x > e.plat.x + e.plat.w - 12) {
      e.vx = -e.vx;
      e.x = Math.max(e.plat.x + 2, Math.min(e.plat.x + e.plat.w - 12, e.x));
    }
  }

  const active = () => world.players.filter((p) => !p.dead);
  for (const p of world.players) {
    if (p.dead) continue;
    stepPlayer(world, p, controls[p.id - 1] ?? NO_INPUT, dt);
  }

  // Cámara: sigue al más alto y, después de arrancar, sube sola.
  const alive = active();
  const top = alive.length ? Math.min(...alive.map((p) => p.y)) : world.camTop + VIEW_H;
  world.best = Math.max(world.best, -top);
  const follow = top - VIEW_H * 0.55;
  if (follow < world.camTop) world.camTop += (follow - world.camTop) * Math.min(1, dt * 5);
  if (world.best > 40) world.camTop -= Math.min(26, 7 + world.best / 160) * dt;
  generate(world);

  // Nubes y carteles.
  for (const c of world.clouds) {
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.r += dt * 8;
    c.life -= dt * 1.6;
  }
  world.clouds = world.clouds.filter((c) => c.life > 0);
  for (const t of world.popups) {
    t.y -= dt * 22;
    t.life -= dt * 0.9;
  }
  world.popups = world.popups.filter((t) => t.life > 0);

  // Se cayó por abajo de la pantalla.
  for (const p of active()) {
    if (p.y - bodySize(p.gas).h > world.camTop + VIEW_H + 10) knockOut(world, p, `¡${p.id}P SE CAYÓ!`);
  }
  // Se quemaron todos: se termina este intento (una vida menos).
  if (world.players.every((p) => p.dead)) {
    world.over = true;
    world.events.push('over');
  }
  return world;
}

// ===================== dibujo =====================

const C = {
  pink: '#ff3fa4',
  cyan: '#3fd8ff',
  yellow: '#ffc21a',
  orange: '#ff6a2b',
  green: '#5fd34a',
  purple: '#6b3fd8',
  skin: '#f3c39d',
  ink: '#0b0b0f',
};
const PLAT_COLORS = [C.pink, C.yellow, C.cyan, C.green, C.orange, C.purple];
const FONT = "'Anton', Impact, 'Arial Black', sans-serif";

function ellipse(ctx, x, y, rx, ry, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2);
  ctx.fill();
}

export function drawBurger(ctx, x, y, s = 1) {
  ellipse(ctx, x, y + 4 * s, 7 * s, 2 * s, '#d88a2c'); // pan de abajo
  ctx.fillStyle = '#5b2b14'; // carne
  ctx.fillRect(x - 7 * s, y + 0.5 * s, 14 * s, 3 * s);
  ctx.fillStyle = C.green; // lechuga
  ctx.fillRect(x - 7.5 * s, y - 0.5 * s, 15 * s, 1.5 * s);
  ctx.fillStyle = C.yellow; // queso
  ctx.fillRect(x - 6 * s, y + 0.5 * s, 12 * s, 1 * s);
  ctx.fillStyle = '#f0a540'; // pan de arriba
  ctx.beginPath();
  ctx.ellipse(x, y - 1 * s, 7 * s, 5 * s, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#fff3c4'; // sésamo
  for (const [dx, dy] of [[-3, -3.5], [0, -4.5], [3, -3], [-1, -2]]) ctx.fillRect(x + dx * s, y + dy * s, 1.2 * s, 0.8 * s);
}

// El leñador FATBOY: barba, anteojos, camisa a cuadros (roja 1P, azul 2P),
// tiradores, delantal, jean y botas. La panza crece con cada burger.
function drawLumberjack(ctx, p, sy, time, showTag) {
  const { w, h } = bodySize(p.gas);
  if (p.hurt > 0 && Math.floor(time * 16) % 2) return; // parpadea
  const x = p.x;
  const f = p.face;
  const feet = sy;
  const shirt = SHIRTS[p.id];
  const check = p.id === 2 ? '#0d1f4a' : '#3a0d10';
  const walking = p.onGround && Math.abs(p.vx) > 10;
  const step = walking ? Math.sin(time * 18) * 2 : 0;
  const legH = 5;
  // jean y botas
  for (const [lx, s] of [[x - w / 4, Math.max(0, step)], [x + w / 4, Math.max(0, -step)]]) {
    ctx.fillStyle = '#4a6fa5';
    ctx.fillRect(lx - 2, feet - legH - 3 + s, 4, legH - s);
    ctx.fillStyle = '#6b3a1e';
    ctx.fillRect(lx - 2.5 + f * 0.5, feet - 3, 5, 3);
  }
  // torso: camisa a cuadros
  const bodyH = h - 14;
  const cy = feet - legH - 3 - bodyH / 2 + 2;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x, cy, w / 2, bodyH / 2, 0, 0, Math.PI * 2);
  ctx.fillStyle = shirt;
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = check;
  ctx.globalAlpha = 0.55;
  for (let gx = x - w / 2; gx < x + w / 2; gx += 4) ctx.fillRect(gx, cy - bodyH / 2, 1.6, bodyH);
  for (let gy = cy - bodyH / 2; gy < cy + bodyH / 2; gy += 4) ctx.fillRect(x - w / 2, gy, w, 1.6);
  ctx.globalAlpha = 1;
  // remera blanca en el cuello
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(x - 2.5, cy - bodyH / 2);
  ctx.lineTo(x + 2.5, cy - bodyH / 2);
  ctx.lineTo(x, cy - bodyH / 2 + 4);
  ctx.fill();
  // delantal FATBOY
  const apronW = Math.max(7, w * 0.55);
  ctx.fillStyle = '#c9a57a';
  ctx.fillRect(x - apronW / 2, cy - 1, apronW, bodyH / 2 + 2);
  ctx.restore();
  ctx.fillStyle = '#c9a57a';
  ctx.fillRect(x - apronW / 2, cy + bodyH / 2 - 1, apronW, 4); // falda del delantal
  ctx.fillStyle = '#8a5a2b'; // hamburguesita del delantal
  ctx.fillRect(x - 1.5, cy + 1.5, 3, 1);
  ctx.fillStyle = '#5fd34a';
  ctx.fillRect(x - 1.5, cy + 2.5, 3, 0.6);
  // tiradores
  ctx.fillStyle = '#8a6a44';
  ctx.fillRect(x - apronW / 2 + 0.5, cy - bodyH / 2 + 1, 1, bodyH / 2);
  ctx.fillRect(x + apronW / 2 - 1.5, cy - bodyH / 2 + 1, 1, bodyH / 2);
  // brazos (mangas a cuadros y manos)
  const armUp = p.onGround ? 0 : 3;
  for (const side of [-1, 1]) {
    const ax = x + side * (w / 2 - 0.5) - 1.5;
    ctx.fillStyle = shirt;
    ctx.fillRect(ax, cy - 3 - armUp, 3, 5);
    ctx.fillStyle = check;
    ctx.fillRect(ax, cy - 1 - armUp, 3, 0.8);
    ctx.fillStyle = C.skin;
    ctx.fillRect(ax + 0.3, cy + 2 - armUp, 2.4, 2);
  }
  // cabeza
  const hr = 5 + p.gas * 0.35;
  const hy = cy - bodyH / 2 - hr + 2;
  ellipse(ctx, x, hy, hr, 5.2 + p.gas * 0.15, C.skin);
  // pelo
  ctx.fillStyle = '#5a3520';
  ctx.beginPath();
  ctx.ellipse(x - f * 0.5, hy - 3, hr - 0.5, 2.6, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillRect(x - hr + 0.5, hy - 3, 1.5, 3);
  ctx.fillRect(x + hr - 2, hy - 3, 1.5, 3);
  // barba
  ctx.fillStyle = '#5a3520';
  ctx.beginPath();
  ctx.ellipse(x + f * 0.5, hy + 2.8, hr - 0.3, 4 + p.gas * 0.1, 0, 0, Math.PI);
  ctx.fill();
  ctx.fillRect(x - hr + 0.3, hy + 0.5, 1.6, 2.5);
  ctx.fillRect(x + hr - 1.9, hy + 0.5, 1.6, 2.5);
  // sonrisa
  ctx.fillStyle = '#fff';
  ctx.fillRect(x + f * 1 - 1.5, hy + 2.4, 3, 1);
  // nariz
  ellipse(ctx, x + f * 1.6, hy + 0.8, 1.2, 1, '#e89a7c');
  // anteojos
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(x + f * 0.2 - 3.8, hy - 1.8, 3.2, 2.4);
  ctx.strokeRect(x + f * 0.2 + 0.6, hy - 1.8, 3.2, 2.4);
  ctx.fillStyle = '#111';
  ctx.fillRect(x + f * 0.2 - 0.6, hy - 1, 1.2, 0.6);
  // ojos (apretados al tirar un pedo)
  if (p.puff > 0) {
    ctx.fillRect(x + f * 0.2 - 3, hy - 0.6, 1.8, 0.6);
    ctx.fillRect(x + f * 0.2 + 1.4, hy - 0.6, 1.8, 0.6);
  } else {
    ctx.fillRect(x + f * 0.2 - 2.6 + f * 0.4, hy - 1, 1, 1.2);
    ctx.fillRect(x + f * 0.2 + 1.8 + f * 0.4, hy - 1, 1, 1.2);
  }
  if (showTag) text(ctx, `${p.id}P`, x, hy - hr - 3, 7, p.id === 2 ? C.cyan : C.pink, 'center', C.ink);
}

function drawBroccoli(ctx, e, sy, time) {
  const x = e.x + 5;
  const bob = Math.sin(time * 10 + e.x) * 0.8;
  ctx.fillStyle = '#9ccf6a';
  ctx.fillRect(x - 1.5, sy - 6, 3, 6);
  for (const [dx, dy, r] of [[-3, -8, 3.2], [3, -8, 3.2], [0, -10.5, 3.4]]) ellipse(ctx, x + dx, sy + dy + bob, r, r, '#2f8f2f');
  ctx.fillStyle = '#fff';
  ctx.fillRect(x - 2.5, sy - 9 + bob, 2, 2);
  ctx.fillRect(x + 0.5, sy - 9 + bob, 2, 2);
  ctx.fillStyle = C.ink;
  ctx.fillRect(x - 2 + (e.vx > 0 ? 0.6 : 0), sy - 8.5 + bob, 1, 1);
  ctx.fillRect(x + 1 + (e.vx > 0 ? 0.6 : 0), sy - 8.5 + bob, 1, 1);
}

function drawPlatform(ctx, plat, sy, index) {
  if (plat.floor) {
    ctx.fillStyle = '#2b1d3d';
    ctx.fillRect(plat.x, sy, plat.w, VIEW_H);
    ctx.fillStyle = C.pink;
    ctx.fillRect(plat.x, sy, plat.w, 2);
    return;
  }
  const color = PLAT_COLORS[Math.abs(Math.round(plat.y / 40)) % PLAT_COLORS.length] ?? PLAT_COLORS[index % 6];
  ctx.fillStyle = color;
  ctx.fillRect(plat.x, sy, plat.w, 5);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillRect(plat.x, sy, plat.w, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  for (let i = 6; i < plat.w; i += 8) ctx.fillRect(plat.x + i, sy + 1, 1, 4);
  if (plat.vx) {
    ctx.fillStyle = C.ink;
    ctx.fillRect(plat.x + plat.w / 2 - 3, sy + 2, 6, 1);
  }
}

function text(ctx, str, x, y, size, color, align = 'center', shadow = C.pink) {
  ctx.font = `${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  if (shadow) {
    ctx.fillStyle = shadow;
    ctx.fillText(str, x + Math.max(1, size / 14), y + Math.max(1, size / 14));
  }
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function drawBackground(ctx, world) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  const h = Math.min(1, world.best / 6000);
  grad.addColorStop(0, h > 0.5 ? '#05030f' : '#120a2a');
  grad.addColorStop(1, '#2a1240');
  ctx.fillStyle = grad;
  ctx.fillRect(PLAY_L, 0, PLAY_R - PLAY_L, VIEW_H);
  // estrellas con un poco de paralaje
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  for (let i = 0; i < 40; i++) {
    const sx = PLAY_L + ((i * 97) % (PLAY_R - PLAY_L));
    const sy = (((i * 53 - world.camTop * 0.3) % VIEW_H) + VIEW_H) % VIEW_H;
    ctx.fillRect(sx, sy, i % 5 ? 1 : 2, i % 5 ? 1 : 2);
  }
  // marcas de altura cada 10 metros
  const step = 10 * PX_PER_METER;
  for (let y = Math.floor(world.camTop / step) * step; y < world.camTop + VIEW_H; y += step) {
    if (y >= 0) continue;
    const sy = y - world.camTop;
    ctx.fillStyle = 'rgba(63,216,255,0.25)';
    for (let x = PLAY_L; x < PLAY_R; x += 8) ctx.fillRect(x, sy, 4, 1);
    text(ctx, `${-y / PX_PER_METER} M`, PLAY_R - 4, sy - 2, 8, 'rgba(63,216,255,0.7)', 'right', null);
  }
}

function drawHeart(ctx, x, y, on) {
  ctx.fillStyle = on ? C.pink : '#3a2f55';
  ctx.fillRect(x - 3, y - 2, 2, 2);
  ctx.fillRect(x + 1, y - 2, 2, 2);
  ctx.fillRect(x - 4, y - 1, 8, 2);
  ctx.fillRect(x - 3, y + 1, 6, 1);
  ctx.fillRect(x - 2, y + 2, 4, 1);
  ctx.fillRect(x - 1, y + 3, 2, 1);
}

function drawGasMeter(ctx, cx, top, p, label, color) {
  text(ctx, label, cx, top, 11, color, 'center', null);
  const gas = p ? p.gas : 0;
  for (let i = 0; i < MAX_GAS; i++) {
    const y = top + 14 + (MAX_GAS - 1 - i) * 13;
    ctx.fillStyle = '#1c1730';
    ctx.fillRect(cx - 18, y - 6, 36, 12);
    if (i < gas) drawBurger(ctx, cx, y, 0.85);
  }
}

function drawPanels(ctx, world, record, lives) {
  ctx.fillStyle = C.ink;
  ctx.fillRect(0, 0, PLAY_L, VIEW_H);
  ctx.fillRect(PLAY_R, 0, VIEW_W - PLAY_R, VIEW_H);
  ctx.fillStyle = C.pink;
  ctx.fillRect(PLAY_L - 2, 0, 2, VIEW_H);
  ctx.fillStyle = C.cyan;
  ctx.fillRect(PLAY_R, 0, 2, VIEW_H);

  const [p1, p2] = [1, 2].map((id) => world.players.find((p) => p.id === id));
  const blink = Math.floor(world.time * 3) % 2;

  // Izquierda: título y la panza del 1P.
  text(ctx, 'FATBOY', 60, 26, 20, C.yellow);
  text(ctx, '¡A LA CIMA!', 60, 44, 12, C.cyan, 'center', C.purple);
  for (let i = 0; i < LIVES; i++) drawHeart(ctx, 48 + i * 12, 53, i < lives);
  drawGasMeter(ctx, 60, 70, p1, '1P · PEDOS', '#ff6b6b');
  if (p1?.dead) text(ctx, 'AFUERA', 60, 220, 10, C.pink, 'center', null);
  else if (p1 && p1.gas === 0 && blink) text(ctx, '¡VACÍO!', 60, 220, 10, C.cyan, 'center', null);
  text(ctx, '▲ SALTAR', 60, 240, 9, C.cyan, 'center', null);
  text(ctx, 'BOTÓN 1 EN EL AIRE: ¡PEDO!', 60, 254, 7, C.yellow, 'center', null);

  // Derecha: altura, récord y la panza del 2P.
  text(ctx, 'ALTURA', 420, 24, 11, '#fff', 'center', null);
  text(ctx, `${meters(world)} M`, 420, 48, 22, C.yellow);
  text(ctx, `RÉCORD ${Math.max(record, meters(world))} M`, 420, 66, 10, C.pink, 'center', null);
  if (p2) {
    drawGasMeter(ctx, 420, 80, p2, '2P · PEDOS', '#6b9bff');
    if (p2.dead) text(ctx, 'AFUERA', 420, 228, 10, C.pink, 'center', null);
    else if (p2.gas === 0 && blink) text(ctx, '¡VACÍO!', 420, 228, 10, C.cyan, 'center', null);
  } else {
    text(ctx, '2P', 420, 120, 26, '#6b9bff', 'center', C.ink);
    if (blink) text(ctx, 'APRETÁ TU BOTÓN', 420, 140, 9, '#fff', 'center', null);
    text(ctx, 'PARA SUMARTE', 420, 152, 9, '#fff', 'center', null);
  }
  drawBurger(ctx, 404, 240, 1);
  text(ctx, `× ${world.eaten}`, 428, 246, 14, C.yellow, 'center', null);
  text(ctx, 'BOTÓN 2: PAUSA', 420, 262, 8, '#aaa', 'center', null);
}

export function drawWorld(ctx, world, record, lives = LIVES) {
  const { camTop } = world;
  ctx.save();
  drawBackground(ctx, world);
  ctx.beginPath();
  ctx.rect(PLAY_L, 0, PLAY_R - PLAY_L, VIEW_H);
  ctx.clip();
  world.platforms.forEach((plat, i) => drawPlatform(ctx, plat, plat.y - camTop, i));
  for (const b of world.burgers) {
    if (!b.eaten) drawBurger(ctx, b.x, b.y - camTop + Math.sin(world.time * 4 + b.x) * 0.8, 1);
  }
  for (const e of world.enemies) drawBroccoli(ctx, e, e.plat.y - camTop, world.time);
  for (const c of world.clouds) {
    ctx.globalAlpha = Math.max(0, c.life) * 0.75;
    ellipse(ctx, c.x, c.y - camTop, c.r, c.r * 0.8, c.life > 0.6 ? '#b6e86a' : '#7fbf4a');
  }
  ctx.globalAlpha = 1;
  const two = world.players.length > 1;
  for (const p of world.players) if (!p.dead) drawLumberjack(ctx, p, p.y - camTop, world.time, two);
  for (const t of world.popups) {
    ctx.globalAlpha = Math.max(0, Math.min(1, t.life * 2));
    text(ctx, t.text, Math.max(PLAY_L + 40, Math.min(PLAY_R - 40, t.x)), t.y - camTop, 10, t.color, 'center', C.ink);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  drawPanels(ctx, world, record, lives);
}

function drawCard(ctx, lines) {
  ctx.fillStyle = 'rgba(11,11,15,0.82)';
  ctx.fillRect(PLAY_L + 8, 50, PLAY_R - PLAY_L - 16, 170);
  ctx.strokeStyle = C.pink;
  ctx.lineWidth = 2;
  ctx.strokeRect(PLAY_L + 8, 50, PLAY_R - PLAY_L - 16, 170);
  for (const [str, y, size, color, shadow] of lines) text(ctx, str, VIEW_W / 2, y, size, color, 'center', shadow ?? null);
}

// ===================== sonidos del juego =====================

function createGameSounds(win) {
  const AudioCtx = win.AudioContext || win.webkitAudioContext;
  if (!AudioCtx) return { play() {} };
  let ctx = null;
  let master = null;
  let noise = null;

  function ensure() {
    if (!ctx) {
      ctx = new AudioCtx();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function env(t0, dur, vol) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    g.connect(master);
    return g;
  }

  function tone(f0, f1, start, dur, wave, vol) {
    const t0 = ctx.currentTime + start;
    const o = ctx.createOscillator();
    o.type = wave;
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    o.connect(env(t0, dur, vol));
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  function hiss(f0, f1, start, dur, vol, type = 'lowpass') {
    const t0 = ctx.currentTime + start;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = 4;
    filter.frequency.setValueAtTime(f0, t0);
    filter.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    src.connect(filter);
    filter.connect(env(t0, dur, vol));
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  const sounds = {
    // Pedo: más burgers, más largo y más grave.
    fart(gas) {
      const dur = 0.16 + gas * 0.035;
      const base = 150 - gas * 9;
      hiss(500 + gas * 30, 120, 0, dur, 0.5);
      tone(base, base * 0.6, 0, dur, 'sawtooth', 0.16);
      tone(base * 1.5, base * 0.8, 0.02, dur * 0.8, 'square', 0.05);
    },
    empty() {
      hiss(2500, 4000, 0, 0.07, 0.15, 'bandpass');
      tone(900, 1500, 0, 0.07, 'sine', 0.05);
    },
    eat() {
      tone(523, 523, 0, 0.05, 'square', 0.14);
      tone(784, 784, 0.07, 0.07, 'square', 0.14);
    },
    burp() {
      tone(130, 75, 0, 0.32, 'sawtooth', 0.18);
      hiss(400, 200, 0, 0.3, 0.2);
    },
    stomp() {
      tone(200, 900, 0, 0.12, 'square', 0.14);
      hiss(1500, 400, 0, 0.12, 0.2);
    },
    hurt() {
      tone(420, 140, 0, 0.25, 'square', 0.16);
    },
    over() {
      [784, 659, 523, 392, 262].forEach((f, i) => tone(f, f * 0.98, i * 0.13, 0.13, 'square', 0.14));
      hiss(300, 80, 0.62, 0.6, 0.4);
    },
    record() {
      [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, i * 0.09, 0.12, 'square', 0.14));
    },
    start() {
      tone(988, 988, 0, 0.07, 'square', 0.16);
      tone(1319, 1319, 0.07, 0.07, 'square', 0.16);
      tone(1976, 1976, 0.14, 0.2, 'square', 0.14);
    },
    jump() {
      tone(300, 620, 0, 0.1, 'square', 0.1);
    },
    join() {
      sounds.start();
    },
    blip() {
      tone(1320, 1320, 0, 0.035, 'square', 0.12);
    },
  };

  return {
    play(name, arg) {
      try {
        ensure();
        sounds[name]?.(arg);
      } catch {}
    },
  };
}

// ===================== el juego en pantalla =====================

const RECORD_KEY = 'fatboy.juego.record';

/**
 * Arranca el juego en un <canvas>. `onExit` se llama al salir (botón 2
 * desde el título, la pausa o el final, o por reposo).
 */
export function createGame({ canvas, win = globalThis, onExit = () => {}, silent = false }) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW_W * 2;
  canvas.height = VIEW_H * 2;
  const sfx = silent ? { play() {} } : createGameSounds(win);
  let record = 0;
  try {
    record = Number(win.localStorage.getItem(RECORD_KEY)) || 0;
  } catch {}

  let mode = 'title'; // title | play | pause | over (perdió una vida) | final (sin vidas)
  let world = createWorld();
  let lives = LIVES; // intentos: al perder el último vuelve solo al inicio del kiosco
  let best = 0; // mejor altura de los intentos
  let newRecord = false;
  let overAt = 0;
  // Controles por jugador: [1P, 2P].
  const controls = [
    { held: new Set(), pressed: [] },
    { held: new Set(), pressed: [] },
  ];
  let lastInputAt = Date.now();
  let last = null;
  let frame = null;
  let stopped = false;

  function exit() {
    stop();
    onExit();
  }

  function start(players) {
    mode = 'play';
    world = createWorld(Date.now(), players);
    newRecord = false;
    controls.forEach((c) => (c.pressed = []));
    sfx.play('start');
  }

  /** Entrada del panel. `player` 1 o 2 (el 2P se suma con su botón). */
  function input(name, player = 1) {
    lastInputAt = Date.now();
    const c = controls[player === 2 ? 1 : 0];
    c.held.add(name);
    if (mode === 'title') {
      if (name === 'confirm') start(player === 2 ? 2 : 1);
      else if (name === 'back') exit();
    } else if (mode === 'play') {
      const joined = world.players.some((p) => p.id === player);
      if (player === 2 && !joined) {
        if (name === 'confirm') addPlayer2(world);
      } else if (name === 'back') {
        mode = 'pause';
        sfx.play('blip');
      } else c.pressed.push(name);
    } else if (mode === 'pause') {
      if (name === 'confirm') mode = 'play';
      else if (name === 'back') exit();
    } else if (mode === 'over') {
      if (Date.now() - overAt < 900) return; // que no se saltee sin querer
      if (name === 'confirm') start(player === 2 || world.players.length > 1 ? 2 : 1);
      else if (name === 'back') exit();
    } else if (mode === 'final') {
      if (name === 'back' && Date.now() - overAt > 900) exit();
    }
  }

  function release(name, player = 1) {
    controls[player === 2 ? 1 : 0].held.delete(name);
  }

  function playEvents() {
    for (const ev of world.events) {
      if (typeof ev === 'object') sfx.play('fart', ev.fart);
      else sfx.play(ev);
    }
    world.events = [];
  }

  function loop(t) {
    if (stopped) return;
    const dt = last == null ? 0 : Math.min(1 / 30, (t - last) / 1000);
    last = t;
    if (mode === 'play') {
      stepWorld(world, controls, dt);
      controls.forEach((c) => (c.pressed = []));
      if (world.over) {
        lives -= 1;
        mode = lives > 0 ? 'over' : 'final';
        overAt = Date.now();
        const m = meters(world);
        best = Math.max(best, m);
        if (m > record) {
          record = m;
          newRecord = true;
          try {
            win.localStorage.setItem(RECORD_KEY, String(record));
          } catch {}
        }
      }
      playEvents();
      if (newRecord && mode !== 'play') setTimeout(() => sfx.play('record'), 900);
    } else if (mode === 'title') {
      world.time += dt;
    }
    draw();
    const idle = Date.now() - lastInputAt;
    if (idle > EXIT_IDLE_MS) return exit();
    // Sin vidas: muestra el resultado y vuelve solo al inicio del kiosco.
    if (mode === 'final' && Date.now() - overAt > FINAL_MS) return exit();
    frame = win.requestAnimationFrame(loop);
  }

  function draw() {
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    drawWorld(ctx, world, record, lives);
    const left = Math.max(0, Math.ceil((EXIT_IDLE_MS - (Date.now() - lastInputAt)) / 1000));
    const blink = Math.floor(Date.now() / 450) % 2 === 0;
    if (mode === 'title') {
      drawCard(ctx, [
        [`¡NIVEL SECRETO! · ${LIVES} VIDAS`, 72, 12, C.cyan],
        ['FATBOY ¡A LA CIMA!', 100, 24, C.yellow, C.pink],
        ['▲ SALTÁ · EN EL AIRE, BOTÓN 1 = ¡PEDO-SALTO!', 122, 8, '#fff'],
        ['CADA BURGER ES UN PEDO: MÁS BURGERS, MÁS FUERTE', 136, 8, '#fff'],
        ['SIN BURGERS... ¡NO HAY PEDOS!', 150, 9, C.cyan],
        ['EL BRÓCOLI TE SACA UNA BURGER; SIN BURGERS, PERDÉS', 162, 7, C.green],
        ['¡AL BRÓCOLI SALTALE ENCIMA!', 172, 8, C.green],
        ['2 JUGADORES: EL 2P APRETÁ SU BOTÓN', 186, 8, '#6b9bff'],
        [blink ? 'BOTÓN 1 PARA EMPEZAR' : '', 202, 13, C.yellow, C.pink],
        ['BOTÓN 2: SALIR', 214, 8, '#aaa'],
      ]);
    } else if (mode === 'pause') {
      drawCard(ctx, [
        ['PAUSA', 110, 30, C.yellow, C.pink],
        ['BOTÓN 1: SEGUIR', 150, 12, '#fff'],
        ['BOTÓN 2: SALIR DEL JUEGO', 170, 12, C.cyan],
        [`VUELVE AL INICIO EN ${left}`, 205, 8, '#aaa'],
      ]);
    } else if (mode === 'over') {
      drawCard(ctx, [
        ['¡PERDISTE UNA VIDA!', 80, 16, C.cyan],
        [`${meters(world)} METROS`, 114, 30, C.yellow, C.pink],
        [newRecord ? (blink ? '¡NUEVO RÉCORD!' : '') : `RÉCORD: ${record} M`, 134, 11, C.pink],
        [`TE ${lives === 1 ? 'QUEDA 1 VIDA' : `QUEDAN ${lives} VIDAS`}`, 158, 14, '#fff'],
        [blink ? 'BOTÓN 1: SEGUIR' : '', 186, 13, C.yellow, C.pink],
        ['BOTÓN 2: SALIR', 200, 9, '#aaa'],
        [`VUELVE AL INICIO EN ${left}`, 212, 7, '#777'],
      ]);
    } else if (mode === 'final') {
      const back = Math.max(0, Math.ceil((FINAL_MS - (Date.now() - overAt)) / 1000));
      drawCard(ctx, [
        ['¡GAME OVER!', 96, 28, C.yellow, C.pink],
        ['SIN VIDAS', 118, 12, C.cyan],
        [`TU MEJOR: ${best} METROS`, 146, 16, '#fff'],
        [newRecord ? (blink ? '¡NUEVO RÉCORD!' : '') : `RÉCORD: ${record} M`, 166, 11, C.pink],
        ['¡GRACIAS POR JUGAR! VOLVÉ CON TU PRÓXIMO PEDIDO', 190, 7, '#fff'],
        [`VOLVIENDO AL INICIO EN ${back}`, 210, 8, '#aaa'],
      ]);
    }
  }

  function stop() {
    stopped = true;
    if (frame != null) win.cancelAnimationFrame(frame);
  }

  frame = win.requestAnimationFrame(loop);
  return { input, release, stop, get mode() {
    return mode;
  } };
}
