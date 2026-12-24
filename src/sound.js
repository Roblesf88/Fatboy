// Sonidos arcade sintetizados en el momento con Web Audio (ondas cuadradas y
// triangulares tipo chip de 8 bits). No hay archivos de audio: todo es
// original y generado acá.

// Cada sonido es una lista de notas: [frecuencia Hz, inicio s, duración s, onda, volumen].
export const SOUNDS = {
  // moverse por la grilla o las opciones
  move: [[1320, 0, 0.035, 'square', 0.18]],
  // elegir: dos notas hacia arriba
  confirm: [
    [660, 0, 0.06, 'square', 0.2],
    [990, 0.06, 0.09, 'square', 0.2],
  ],
  // volver: dos notas hacia abajo
  back: [
    [740, 0, 0.06, 'square', 0.18],
    [440, 0.06, 0.09, 'square', 0.18],
  ],
  // agotado / no disponible: zumbido grave
  error: [
    [110, 0, 0.16, 'sawtooth', 0.22],
    [104, 0, 0.16, 'square', 0.12],
  ],
  // arrancar desde la pantalla de inicio: "ficha" brillante
  coin: [
    [988, 0, 0.07, 'square', 0.2],
    [1319, 0.07, 0.07, 'square', 0.2],
    [1976, 0.14, 0.22, 'square', 0.18],
  ],
  // pedido finalizado: fanfarria corta
  fanfare: [
    [523, 0, 0.1, 'square', 0.2],
    [659, 0.1, 0.1, 'square', 0.2],
    [784, 0.2, 0.1, 'square', 0.2],
    [1047, 0.3, 0.32, 'square', 0.22],
    [262, 0, 0.3, 'triangle', 0.3],
    [392, 0.3, 0.32, 'triangle', 0.3],
  ],
  // se acabó el tiempo: escala que cae
  timeout: [
    [784, 0, 0.12, 'square', 0.18],
    [659, 0.12, 0.12, 'square', 0.18],
    [523, 0.24, 0.12, 'square', 0.18],
    [392, 0.36, 0.3, 'square', 0.18],
  ],
};

/**
 * Decide qué sonido corresponde a un cambio de estado. Pura, testeable.
 * @param {object} prev  estado anterior
 * @param {object} next  estado nuevo
 * @param {string|null} input  entrada del panel, o null si el cambio vino del reloj
 * @returns {keyof SOUNDS | null}
 */
export function soundFor(prev, next, input) {
  if (input == null) {
    if (next.screen === 'done' && prev.screen !== 'done') return 'fanfare'; // se confirmó el pago con QR
    return prev.screen !== 'attract' && next.screen === 'attract' ? 'timeout' : null;
  }
  if (prev.screen === 'attract' && next.screen !== 'attract') return 'coin';
  if (next.screen === 'done' && prev.screen !== 'done') return 'fanfare';
  if (input === 'confirm' && next.message && next.screen === prev.screen) return 'error';
  if (input === 'back' && next.screen !== prev.screen) return 'back';
  if (input === 'confirm' && next.screen !== prev.screen) return 'confirm';
  if (next.cursor !== prev.cursor) return 'move';
  return null;
}

/** Crea un reproductor. Silencioso si el navegador no tiene Web Audio. */
export function createSoundPlayer(win = globalThis, { volume = 0.5 } = {}) {
  const AudioCtx = win.AudioContext || win.webkitAudioContext;
  if (!AudioCtx) return { play() {} };
  let ctx = null;
  let master = null;

  function ensure() {
    if (!ctx) {
      ctx = new AudioCtx();
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function note([freq, start, dur, wave, vol]) {
    const t0 = ctx.currentTime + start;
    const gain = ctx.createGain();
    // ataque corto y caída: sin "clicks"
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    gain.connect(master);
    const src = ctx.createOscillator();
    src.type = wave;
    src.frequency.setValueAtTime(freq, t0);
    src.connect(gain);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  return {
    play(name) {
      const notes = SOUNDS[name];
      if (!notes) return;
      try {
        ensure();
        notes.forEach(note);
      } catch {
        // Sin audio no se rompe el kiosco.
      }
    },
  };
}
