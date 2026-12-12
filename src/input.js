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

export function mapKey(key) {
  return KEY_MAP[key] ?? null;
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

/** Entradas que se presionaron recién (flanco de subida). */
export function newlyPressed(previous, current) {
  return [...current].filter((input) => !previous.has(input));
}

/**
 * Conecta teclado y gamepads del navegador. `onInput` recibe cada entrada.
 * Devuelve una función para desconectar.
 */
export function attachInputs(onInput, win = globalThis) {
  const onKey = (event) => {
    const input = mapKey(event.key);
    if (!input) return;
    event.preventDefault();
    if (!event.repeat) onInput(input);
  };
  win.addEventListener('keydown', onKey);

  const previous = new Map();
  let frame = null;
  const poll = () => {
    const pads = win.navigator.getGamepads ? win.navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad) continue;
      const current = padSnapshot(pad);
      for (const input of newlyPressed(previous.get(pad.index) ?? new Set(), current)) {
        onInput(input);
      }
      previous.set(pad.index, current);
    }
    frame = win.requestAnimationFrame(poll);
  };
  frame = win.requestAnimationFrame(poll);

  return () => {
    win.removeEventListener('keydown', onKey);
    win.cancelAnimationFrame(frame);
  };
}
