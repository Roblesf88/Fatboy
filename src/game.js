// Juego escondido "FATBOY KID": un pibe que sube a puro pedo.
//
// Plataformas verticales: el pibe come burgers, se pone más gordo y cada
// pedo lo impulsa hacia arriba. Sin burgers no hay pedos (y no salta).
// Cuantas más comió, más fuerte es el pedo. Cada pedo lo desinfla un poco.
// Si se cae por abajo de la pantalla, se termina.
//
// Todo es original: dibujos hechos con código, sonidos sintetizados en el
// momento y música en music.js (pista "trepada").
//
//   Palanca ◀ ▶   caminar
//   Botón 1 (o ▲) ¡pedo-salto! Un segundo toque en el aire = doble pedo
//   Botón 2       pausa / salir
//
// Se vuelve solo al inicio del kiosco tras EXIT_IDLE_MS sin tocar nada.

export const VIEW_W = 480;
export const VIEW_H = 270;
export const PLAY_L = 120; // la columna donde se juega (el resto es el tablero)
export const PLAY_R = 360;
export const GRAVITY = 900;
export const MAX_GAS = 9;
export const EXIT_IDLE_MS = 20_000;
const FART_COOLDOWN = 0.12;
export const FARTS_PER_JUMP = 2; // pedo desde el piso + uno más en el aire
const PX_PER_METER = 10;

/** Impulso del pedo según cuántas burgers tiene en la panza. */
export function fartPower(gas) {
  return gas > 0 ? 270 + 24 * gas : 0;
}

/** Más gordo, más lento para caminar. */
export function walkSpeed(gas) {
  return Math.max(55, 120 - gas * 7);
}

/** Tamaño del pibe: crece con cada burger. */
export function bodySize(gas) {
  return { w: 10 + gas * 3, h: 17 + gas * 1.1 };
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

export function createWorld(seed = Date.now()) {
  const world = {
    rand: rng(seed),
    time: 0,
    over: false,
    player: { x: (PLAY_L + PLAY_R) / 2, y: 0, vx: 0, vy: 0, onGround: true, gas: 0, face: 1, hurt: 0, cooldown: 0, puff: 0, airFarts: 0 },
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
    emptyNag: 0,
  };
  // Tres burgers en el piso para arrancar.
  for (const dx of [-60, 0, 60]) world.burgers.push({ x: world.player.x + dx, y: -6 });
  generate(world);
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
    // Burger arriba de la plataforma (cada vez un poco menos).
    if (rand() < Math.max(0.7, 0.95 - height / 8000)) {
      plat.burger = { x: x + w / 2, y: y - 6, plat };
      world.burgers.push(plat.burger);
    }
    // A veces una burger flotando en el aire.
    if (rand() < 0.35) world.burgers.push({ x: PLAY_L + 12 + rand() * (PLAY_R - PLAY_L - 24), y: y + 22 });
    // Brócoli caminando en plataformas anchas, más arriba.
    if (height > 450 && w > 46 && !moving && rand() < Math.min(0.3, height / 5000)) {
      world.enemies.push({ plat, x: x + 8, vx: 22 + rand() * 14 });
    }
    world.nextY -= 38 + rand() * 12 + Math.min(14, height / 300);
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

function fart(world) {
  const p = world.player;
  if (p.cooldown > 0) return;
  if (p.gas <= 0) {
    world.events.push('empty');
    if (world.time - world.emptyNag > 1.2) {
      popup(world, p.x, p.y - 30, '¡SIN PEDOS! COMÉ UNA BURGER', '#3fd8ff');
      world.emptyNag = world.time;
    }
    p.cooldown = FART_COOLDOWN;
    return;
  }
  if (p.airFarts >= FARTS_PER_JUMP) return;
  // El segundo pedo en el aire suma al impulso que ya traía (llega más lejos).
  p.vy = Math.min(p.vy, 0) * 0.45 - fartPower(p.gas);
  p.airFarts += 1;
  world.events.push({ fart: p.gas });
  p.gas -= 1;
  p.onGround = false;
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

/**
 * Avanza el mundo `dt` segundos.
 * @param {Set<string>} held  entradas mantenidas ('left', 'right')
 * @param {string[]} pressed  entradas recién presionadas
 */
export function stepWorld(world, held, pressed, dt) {
  if (world.over) return world;
  const p = world.player;
  world.time += dt;
  p.cooldown = Math.max(0, p.cooldown - dt);
  p.hurt = Math.max(0, p.hurt - dt);
  p.puff = Math.max(0, p.puff - dt);

  for (const input of pressed) if (input === 'confirm' || input === 'up') fart(world);

  // Caminar (también se maneja un poco en el aire).
  const dir = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
  if (dir) p.face = dir;
  const target = dir * walkSpeed(p.gas);
  p.vx += (target - p.vx) * Math.min(1, dt * (p.onGround ? 14 : 6));

  // Plataformas que se mueven.
  for (const plat of world.platforms) {
    if (!plat.vx) continue;
    plat.x += plat.vx * dt;
    if (plat.x < PLAY_L + 2 || plat.x + plat.w > PLAY_R - 2) {
      plat.vx = -plat.vx;
      plat.x = Math.max(PLAY_L + 2, Math.min(PLAY_R - 2 - plat.w, plat.x));
    }
    if (plat.burger && !plat.burger.eaten) plat.burger.x = plat.x + plat.w / 2;
    if (p.onGround && p.on === plat) p.x += plat.vx * dt;
  }

  // Gravedad y movimiento.
  const prevY = p.y;
  p.vy = Math.min(p.vy + GRAVITY * dt, 520);
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  const { w, h } = bodySize(p.gas);
  p.x = Math.max(PLAY_L + w / 2, Math.min(PLAY_R - w / 2, p.x));

  // Aterrizar (las plataformas se atraviesan desde abajo).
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
    if (p.gas >= MAX_GAS) {
      world.events.push('burp');
      popup(world, b.x, b.y - 12, '¡PANZA LLENA!', '#ff3fa4');
    } else {
      p.gas += 1;
      world.events.push('eat');
      popup(world, b.x, b.y - 12, p.gas >= 6 ? '¡SÚPER PEDO!' : '¡ÑAM!');
    }
  }

  // Brócoli: camina y si te toca, te saca pedos.
  for (const e of world.enemies) {
    e.x += e.vx * dt;
    if (e.x < e.plat.x + 2 || e.x > e.plat.x + e.plat.w - 12) {
      e.vx = -e.vx;
      e.x = Math.max(e.plat.x + 2, Math.min(e.plat.x + e.plat.w - 12, e.x));
    }
    if (p.hurt <= 0 && overlaps(p.x - w / 2, p.y - h, w, h, e.x, e.plat.y - 12, 10, 12)) {
      p.hurt = 1.4;
      p.gas = Math.max(0, p.gas - 2);
      p.vy = -170;
      p.vx = (p.x < e.x + 5 ? -1 : 1) * 160;
      world.events.push('hurt');
      popup(world, p.x, p.y - h - 10, '¡PUAJ, VERDURA!', '#5fd34a');
    }
  }

  // Cámara: sigue al pibe hacia arriba y, después de arrancar, sube sola.
  world.best = Math.max(world.best, -p.y);
  const follow = p.y - VIEW_H * 0.55;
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
  if (p.y - h > world.camTop + VIEW_H + 10) {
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

function drawKid(ctx, p, sy, time) {
  const { w, h } = bodySize(p.gas);
  if (p.hurt > 0 && Math.floor(time * 16) % 2) return; // parpadea al golpearse
  const x = p.x;
  const feet = sy;
  const walking = p.onGround && Math.abs(p.vx) > 10;
  const step = walking ? Math.sin(time * 18) * 2 : 0;
  // piernas y zapatillas
  ctx.fillStyle = '#2a3a8f';
  ctx.fillRect(x - w / 4 - 1.5, feet - 5 + Math.max(0, step), 3, 5 - Math.max(0, step));
  ctx.fillRect(x + w / 4 - 1.5, feet - 5 + Math.max(0, -step), 3, 5 - Math.max(0, -step));
  ctx.fillStyle = '#fff';
  ctx.fillRect(x - w / 4 - 2.5 + p.face, feet - 1.5, 4, 1.5);
  ctx.fillRect(x + w / 4 - 2.5 + p.face, feet - 1.5, 4, 1.5);
  // panza (remera blanca con la F rosa)
  const bodyH = h - 11;
  const cy = feet - 4 - bodyH / 2;
  ellipse(ctx, x, cy, w / 2, bodyH / 2, '#fff');
  ellipse(ctx, x, cy + bodyH * 0.18, w / 2 - 1, bodyH * 0.3, '#e8e8f0');
  ctx.fillStyle = C.pink;
  ctx.font = `${Math.round(5 + p.gas * 0.4)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('F', x + p.face * 1, cy);
  // brazos
  ctx.fillStyle = C.skin;
  const armUp = p.onGround ? 0 : 3;
  ctx.fillRect(x - w / 2 - 1.5, cy - 1 - armUp, 2.5, 4);
  ctx.fillRect(x + w / 2 - 1, cy - 1 - armUp, 2.5, 4);
  // cabeza
  const hy = feet - h + 5;
  ellipse(ctx, x, hy, 5 + p.gas * 0.45, 5 + p.gas * 0.15, C.skin);
  // cachetes
  ellipse(ctx, x + p.face * 2.5, hy + 1.5, 1.4 + (p.puff > 0 ? 1 : 0), 1.1, '#ff8fb8');
  // ojos (cerrados con fuerza al tirar un pedo)
  ctx.fillStyle = C.ink;
  if (p.puff > 0) {
    ctx.fillRect(x + p.face * 1 - 1, hy - 1, 2, 0.8);
    ctx.fillRect(x + p.face * 3.5 - 1, hy - 1, 2, 0.8);
  } else {
    ctx.fillRect(x + p.face * 1 - 0.5, hy - 1.5, 1.2, 1.6);
    ctx.fillRect(x + p.face * 3.5 - 0.5, hy - 1.5, 1.2, 1.6);
  }
  // gorra rosa con visera celeste
  ctx.fillStyle = C.pink;
  ctx.beginPath();
  ctx.ellipse(x, hy - 2.5, 5.5 + p.gas * 0.45, 3.5, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = C.cyan;
  ctx.fillRect(p.face > 0 ? x + 2 : x - 8, hy - 3, 6, 1.6);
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

function drawPanels(ctx, world, record) {
  ctx.fillStyle = C.ink;
  ctx.fillRect(0, 0, PLAY_L, VIEW_H);
  ctx.fillRect(PLAY_R, 0, VIEW_W - PLAY_R, VIEW_H);
  ctx.fillStyle = C.pink;
  ctx.fillRect(PLAY_L - 2, 0, 2, VIEW_H);
  ctx.fillStyle = C.cyan;
  ctx.fillRect(PLAY_R, 0, 2, VIEW_H);

  // Izquierda: la panza (cuántos pedos quedan).
  text(ctx, 'FATBOY', 60, 26, 20, C.yellow);
  text(ctx, 'KID', 60, 44, 16, C.cyan, 'center', C.purple);
  text(ctx, 'PEDOS', 60, 70, 12, '#fff', 'center', null);
  const gas = world.player.gas;
  for (let i = 0; i < MAX_GAS; i++) {
    const y = 236 - i * 17;
    ctx.fillStyle = '#1c1730';
    ctx.fillRect(40, y - 8, 40, 15);
    if (i < gas) drawBurger(ctx, 60, y, 1);
  }
  if (gas === 0 && Math.floor(world.time * 3) % 2) text(ctx, '¡VACÍO!', 60, 258, 11, C.cyan, 'center', null);

  // Derecha: altura, récord y burgers.
  text(ctx, 'ALTURA', 420, 30, 12, '#fff', 'center', null);
  text(ctx, `${meters(world)} M`, 420, 56, 24, C.yellow);
  text(ctx, 'RÉCORD', 420, 88, 12, '#fff', 'center', null);
  text(ctx, `${Math.max(record, meters(world))} M`, 420, 110, 18, C.pink, 'center', C.purple);
  text(ctx, 'BURGERS', 420, 142, 12, '#fff', 'center', null);
  drawBurger(ctx, 404, 158, 1);
  text(ctx, `× ${world.eaten}`, 428, 164, 16, C.yellow, 'center', null);
  text(ctx, '◀ ▶ CAMINAR', 420, 214, 9, C.cyan, 'center', null);
  text(ctx, 'BOTÓN 1: ¡PEDO!', 420, 228, 9, C.yellow, 'center', null);
  text(ctx, 'BOTÓN 2: PAUSA', 420, 242, 9, '#aaa', 'center', null);
}

export function drawWorld(ctx, world, record) {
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
  drawKid(ctx, world.player, world.player.y - camTop, world.time);
  for (const t of world.popups) {
    ctx.globalAlpha = Math.max(0, Math.min(1, t.life * 2));
    text(ctx, t.text, Math.max(PLAY_L + 40, Math.min(PLAY_R - 40, t.x)), t.y - camTop, 10, t.color, 'center', C.ink);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  drawPanels(ctx, world, record);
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

  let mode = 'title'; // title | play | pause | over
  let world = createWorld();
  let newRecord = false;
  let overAt = 0;
  const held = new Set();
  let pressed = [];
  let lastInputAt = Date.now();
  let last = null;
  let frame = null;
  let stopped = false;

  function exit() {
    stop();
    onExit();
  }

  function input(name) {
    lastInputAt = Date.now();
    held.add(name);
    if (mode === 'title') {
      if (name === 'confirm') {
        mode = 'play';
        world = createWorld();
        sfx.play('start');
      } else if (name === 'back') exit();
    } else if (mode === 'play') {
      if (name === 'back') {
        mode = 'pause';
        sfx.play('blip');
      } else pressed.push(name);
    } else if (mode === 'pause') {
      if (name === 'confirm') mode = 'play';
      else if (name === 'back') exit();
    } else if (mode === 'over') {
      if (Date.now() - overAt < 900) return; // que no se saltee sin querer
      if (name === 'confirm') {
        mode = 'play';
        world = createWorld();
        newRecord = false;
        sfx.play('start');
      } else if (name === 'back') exit();
    }
  }

  function release(name) {
    held.delete(name);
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
      stepWorld(world, held, pressed, dt);
      pressed = [];
      if (world.over) {
        mode = 'over';
        overAt = Date.now();
        const m = meters(world);
        if (m > record) {
          record = m;
          newRecord = true;
          try {
            win.localStorage.setItem(RECORD_KEY, String(record));
          } catch {}
        }
      }
      playEvents();
      if (newRecord && mode === 'over') setTimeout(() => sfx.play('record'), 900);
    } else if (mode === 'title') {
      // De fondo, el pibe respira en el piso.
      world.time += dt;
    }
    draw();
    const idle = Date.now() - lastInputAt;
    if (idle > EXIT_IDLE_MS) return exit();
    frame = win.requestAnimationFrame(loop);
  }

  function draw() {
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    drawWorld(ctx, world, record);
    const left = Math.max(0, Math.ceil((EXIT_IDLE_MS - (Date.now() - lastInputAt)) / 1000));
    const blink = Math.floor(Date.now() / 450) % 2 === 0;
    if (mode === 'title') {
      drawCard(ctx, [
        ['¡NIVEL SECRETO!', 72, 12, C.cyan],
        ['FATBOY KID', 104, 30, C.yellow, C.pink],
        ['COMÉ BURGERS: CADA UNA ES UN PEDO', 128, 9, '#fff'],
        ['CUANTAS MÁS COMÉS, MÁS ALTO VOLÁS', 142, 9, '#fff'],
        ['SIN BURGERS... ¡NO HAY PEDOS!', 156, 9, C.cyan],
        ['¡CUIDADO CON EL BRÓCOLI!', 172, 9, C.green],
        [blink ? 'BOTÓN 1 PARA EMPEZAR' : '', 200, 13, C.yellow, C.pink],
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
        ['¡SE TE ACABÓ EL AIRE!', 82, 16, C.cyan],
        [`${meters(world)} METROS`, 118, 30, C.yellow, C.pink],
        [`${world.eaten} BURGERS COMIDAS`, 140, 11, '#fff'],
        [newRecord ? (blink ? '¡NUEVO RÉCORD!' : '') : `RÉCORD: ${record} M`, 160, 12, C.pink],
        ['BOTÓN 1: OTRA VEZ', 186, 12, '#fff'],
        ['BOTÓN 2: SALIR', 200, 9, '#aaa'],
        [`VUELVE AL INICIO EN ${left}`, 212, 7, '#777'],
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
