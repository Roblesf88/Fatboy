// Mapeo del panel arcade (4 direcciones + 6 botones) a entradas del kiosco.
//
// Los encoders USB para arcade ("zero delay" y similares) aparecen en la PC
// como joystick (Gamepad API) o, según el modelo, como teclado. Soportamos
// las dos cosas.
//
//   Palanca       -> up / down / left / right
//   Botón 1       -> confirm  (teclado: Enter, Z, 1, Espacio)
//   Botón 2       -> back     (teclado: Escape, X, 2, Backspace)
//   Botones 3-6   -> libres por ahora (teclado: 3-6)
//
// Jugador 2 (modo 2P): W A S D para moverse, F avanzar, G volver.
// Con una sola placa USB, el 2P usa botones de la misma placa: de fábrica
// los botones 9, 10, 11 y 12 (numeración de Windows) son arriba, abajo,
// izquierda y derecha, y los botones 3 y 4 son avanzar y volver. Se cambian
// desde la prueba de joystick del kiosco (Ctrl+Shift+K). Con dos placas USB,
// la segunda conectada es entera del jugador 2.

export const KEY_MAP = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Enter: 'confirm',
  ' ': 'confirm',
  z: 'confirm',
  Z: 'confirm',
  1: 'confirm',
  Escape: 'back',
  Backspace: 'back',
  x: 'back',
  X: 'back',
  2: 'back',
  3: 'button3',
  4: 'button4',
  5: 'button5',
  6: 'button6',
};

export const KEY_MAP_P2 = {
  w: 'up',
  a: 'left',
  s: 'down',
  d: 'right',
  f: 'confirm',
  g: 'back',
};

export function mapKey(key) {
  return KEY_MAP[key] ?? null;
}

/** Tecla -> [entrada, jugador]. null si la tecla no se usa. */
export function mapKeyPlayer(key) {
  const p1 = KEY_MAP[key];
  if (p1) return [p1, 1];
  const p2 = typeof key === 'string' ? KEY_MAP_P2[key.toLowerCase()] : undefined;
  return p2 ? [p2, 2] : null;
}

/** Jugador de cada joystick: el primero conectado es 1P, el segundo 2P. */
export function padPlayers(pads) {
  const players = new Map();
  pads.filter(Boolean).forEach((pad, i) => players.set(pad.index, i === 1 ? 2 : 1));
  return players;
}

// Índices de botón según el mapeo "standard" de la Gamepad API.
const PAD_BUTTONS = {
  0: 'confirm',
  1: 'back',
  2: 'button3',
  3: 'button4',
  4: 'button5',
  5: 'button6',
  12: 'up',
  13: 'down',
  14: 'left',
  15: 'right',
};

const AXIS_THRESHOLD = 0.5;

// Botones de la placa del 1P que maneja el jugador 2. Índice de la Gamepad
// API (empieza en 0): el botón 9 de Windows es el índice 8.
export const P2_INPUTS = ['up', 'down', 'left', 'right', 'confirm', 'back'];
export const DEFAULT_P2_BUTTONS = { 8: 'up', 9: 'down', 10: 'left', 11: 'right', 2: 'confirm', 3: 'back' };
export const P2_BUTTONS_KEY = 'fatboy.joystick.p2';

/** Lee los botones del 2P guardados en esta PC (o los de fábrica). */
export function loadP2Buttons(storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(P2_BUTTONS_KEY));
    if (saved && typeof saved === 'object') {
      const map = {};
      for (const [index, input] of Object.entries(saved)) {
        if (/^\d+$/.test(index) && P2_INPUTS.includes(input)) map[index] = input;
      }
      if (Object.keys(map).length) return map;
    }
  } catch {}
  return { ...DEFAULT_P2_BUTTONS };
}

/** Guarda los botones del 2P. Con null vuelve a los de fábrica. */
export function saveP2Buttons(map, storage = globalThis.localStorage) {
  try {
    if (map) storage.setItem(P2_BUTTONS_KEY, JSON.stringify(map));
    else storage.removeItem(P2_BUTTONS_KEY);
  } catch {}
}

/**
 * Convierte una "foto" de un gamepad en el conjunto de entradas presionadas.
 * @param {{buttons: {pressed:boolean}[], axes: number[]}} pad
 * @returns {Set<string>}
 */
export function padSnapshot(pad) {
  const pressed = new Set();
  pad.buttons.forEach((b, i) => {
    if (b && b.pressed && PAD_BUTTONS[i]) pressed.add(PAD_BUTTONS[i]);
  });
  const [x = 0, y = 0] = pad.axes;
  if (x <= -AXIS_THRESHOLD) pressed.add('left');
  if (x >= AXIS_THRESHOLD) pressed.add('right');
  if (y <= -AXIS_THRESHOLD) pressed.add('up');
  if (y >= AXIS_THRESHOLD) pressed.add('down');
  return pressed;
}

/**
 * Como padSnapshot, pero con el jugador: devuelve claves "1:up", "2:confirm"…
 * En la placa del 1P, los botones de `p2Buttons` son del jugador 2. Una placa
 * que ya es del 2P (segundo joystick conectado) es toda del jugador 2.
 */
export function padPlayerSnapshot(pad, player = 1, p2Buttons = DEFAULT_P2_BUTTONS) {
  if (player === 2) return new Set([...padSnapshot(pad)].map((input) => `2:${input}`));
  const p2 = new Set();
  // Ojo: un Gamepad real de Chrome no se puede copiar con {...pad} (sus
  // datos son getters), así que se arma un objeto nuevo con lo que se usa.
  const own = {
    axes: [...pad.axes],
    buttons: [...pad.buttons].map((b, i) => {
      if (p2Buttons[i] === undefined) return b;
      if (b && b.pressed) p2.add(`2:${p2Buttons[i]}`);
      return { pressed: false };
    }),
  };
  return new Set([...[...padSnapshot(own)].map((input) => `1:${input}`), ...p2]);
}

/** "2:up" -> ['up', 2] */
export function splitPlayerKey(key) {
  const [player, input] = key.split(':');
  return [input, Number(player)];
}

/** Entradas que se presionaron recién (flanco de subida). */
export function newlyPressed(previous, current) {
  return [...current].filter((input) => !previous.has(input));
}

/** Entradas que se soltaron recién. */
export function newlyReleased(previous, current) {
  return [...previous].filter((input) => !current.has(input));
}

/**
 * Conecta teclado y gamepads del navegador. `onInput` recibe cada entrada.
 * `onRelease` (opcional) recibe cada entrada que se suelta: sirve para
 * "mantener presionado" (código secreto, caminar en el juego).
 * Devuelve una función para desconectar.
 */
export function attachInputs(onInput, win = globalThis, onRelease = () => {}, getP2Buttons = () => DEFAULT_P2_BUTTONS) {
  const onKey = (event) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const mapped = mapKeyPlayer(event.key);
    if (!mapped) return;
    event.preventDefault();
    if (!event.repeat) onInput(mapped[0], mapped[1]);
  };
  const onKeyUp = (event) => {
    const mapped = mapKeyPlayer(event.key);
    if (mapped) onRelease(mapped[0], mapped[1]);
  };
  win.addEventListener('keydown', onKey);
  win.addEventListener('keyup', onKeyUp);

  const previous = new Map();
  let frame = null;
  const poll = () => {
    const pads = win.navigator.getGamepads ? [...win.navigator.getGamepads()] : [];
    const players = padPlayers(pads);
    const p2Buttons = getP2Buttons();
    for (const pad of pads) {
      if (!pad) continue;
      const current = padPlayerSnapshot(pad, players.get(pad.index), p2Buttons);
      for (const key of newlyPressed(previous.get(pad.index) ?? new Set(), current)) {
        onInput(...splitPlayerKey(key));
      }
      for (const key of newlyReleased(previous.get(pad.index) ?? new Set(), current)) {
        onRelease(...splitPlayerKey(key));
      }
      previous.set(pad.index, current);
    }
    frame = win.requestAnimationFrame(poll);
  };
  frame = win.requestAnimationFrame(poll);

  return () => {
    win.removeEventListener('keydown', onKey);
    win.removeEventListener('keyup', onKeyUp);
    win.cancelAnimationFrame(frame);
  };
}
