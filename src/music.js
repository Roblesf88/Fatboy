// Música de fondo chiptune, compuesta para FATBOY y generada en el momento
// con Web Audio (sin archivos de audio).
//
//   calma    pantalla de inicio: arpegios tranquilos
//   aventura mientras se arma el pedido: ritmo de aventura
//   trepada  el juego escondido FATBOY KID
//
// Cada voz es una cadena de pasos (corcheas): una nota ("A4", "C#5", "Bb3"),
// "-" sostiene la nota anterior, "." es silencio. "k" = bombo, "h" = platillo.

export const TRACKS = {
  calma: {
    bpm: 84,
    voices: [
      {
        wave: 'triangle',
        vol: 0.1,
        notes: `
          E5 -  -  -  C5 -  D5 -   C5 -  -  -  A4 -  -  -
          G4 -  C5 -  E5 -  D5 -   D5 -  -  -  B4 -  -  -
          E5 -  -  -  A5 -  G5 -   F5 -  E5 -  C5 -  -  -
          D5 -  E5 -  F5 -  D5 -   E5 -  -  -  G#4 - B4 -`,
      },
      {
        wave: 'triangle',
        vol: 0.05,
        notes: `
          A3 C4 E4 A4 E4 C4 A3 C4  F3 A3 C4 F4 C4 A3 F3 A3
          C4 E4 G4 C5 G4 E4 C4 E4  G3 B3 D4 G4 D4 B3 G3 B3
          A3 C4 E4 A4 E4 C4 A3 C4  F3 A3 C4 F4 C4 A3 F3 A3
          G3 B3 D4 G4 D4 B3 G3 B3  E3 G#3 B3 E4 B3 G#3 E3 G#3`,
      },
      {
        wave: 'sine',
        vol: 0.16,
        notes: `
          A2 -  -  -  -  -  -  -   F2 -  -  -  -  -  -  -
          C3 -  -  -  -  -  -  -   G2 -  -  -  -  -  -  -
          A2 -  -  -  -  -  -  -   F2 -  -  -  -  -  -  -
          G2 -  -  -  -  -  -  -   E2 -  -  -  -  -  -  -`,
      },
    ],
  },
  aventura: {
    bpm: 132,
    voices: [
      {
        wave: 'square',
        vol: 0.06,
        notes: `
          D5 .  D5 F5 A5 -  G5 F5  F5 -  D5 -  Bb4 - D5 F5
          E5 .  E5 G5 C6 -  Bb5 A5 A5 -  -  -  C#5 - E5 -
          D5 F5 A5 D6 C6 A5 F5 A5  Bb5 - A5 -  G5 -  F5 G5
          A5 -  G5 -  E5 -  C5 E5  D5 -  -  -  .  .  A4 C#5`,
      },
      {
        wave: 'triangle',
        vol: 0.14,
        notes: `
          D2 D3 D2 D3 D2 D3 D2 D3  Bb1 Bb2 Bb1 Bb2 Bb1 Bb2 Bb1 Bb2
          C2 C3 C2 C3 C2 C3 C2 C3  A1 A2 A1 A2 A1 A2 A1 A2
          D2 D3 D2 D3 D2 D3 D2 D3  Bb1 Bb2 Bb1 Bb2 Bb1 Bb2 Bb1 Bb2
          C2 C3 C2 C3 C2 C3 C2 C3  D2 D3 D2 D3 A1 A2 C#2 C#3`,
      },
      {
        wave: 'drums',
        vol: 0.12,
        notes: `
          k  h  .  h  k  h  .  h   k  h  .  h  k  h  k  h
          k  h  .  h  k  h  .  h   k  h  .  h  k  h  k  h
          k  h  .  h  k  h  .  h   k  h  .  h  k  h  k  h
          k  h  .  h  k  h  .  h   k  h  .  h  k  k  k  h`,
      },
    ],
  },
  // Juego escondido FATBOY KID: rápida y saltarina.
  trepada: {
    bpm: 150,
    voices: [
      {
        wave: 'square',
        vol: 0.06,
        notes: `
          G4 .  B4 D5 G5 -  D5 B4  C5 -  E5 -  G5 -  E5 C5
          D5 .  F#5 A5 D6 - A5 F#5 G5 -  -  -  .  .  D5 .
          E5 .  G5 B5 E6 -  B5 G5  C5 -  E5 G5 C6 -  B5 A5
          G5 -  D5 -  B4 -  D5 -   A4 -  B4 C5 D5 -  -  .`,
      },
      {
        wave: 'triangle',
        vol: 0.14,
        notes: `
          G2 G3 G2 G3 G2 G3 G2 G3  C2 C3 C2 C3 C2 C3 C2 C3
          D2 D3 D2 D3 D2 D3 D2 D3  G2 G3 G2 G3 G2 G3 G2 G3
          E2 E3 E2 E3 E2 E3 E2 E3  C2 C3 C2 C3 A1 A2 A1 A2
          G2 G3 G2 G3 D2 D3 D2 D3  D2 D3 D2 D3 D2 D3 F#2 F#3`,
      },
      {
        wave: 'drums',
        vol: 0.12,
        notes: `
          k  .  h  .  k  k  h  .   k  .  h  .  k  k  h  h
          k  .  h  .  k  k  h  .   k  .  h  .  k  k  h  h
          k  .  h  .  k  k  h  .   k  .  h  .  k  k  h  h
          k  .  h  .  k  k  h  .   k  k  h  k  k  k  k  h`,
      },
    ],
  },
};

const STEPS_PER_BEAT = 2; // corcheas
const NOTE_INDEX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "A4" -> 440, "C#5" -> 554.37, "Bb3" -> 233.08. null si no es nota. */
export function noteFreq(token) {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(token);
  if (!m) return null;
  const semitone = NOTE_INDEX[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  const midi = (Number(m[3]) + 1) * 12 + semitone;
  return 440 * 2 ** ((midi - 69) / 12);
}

/**
 * Pasa una pista a eventos por paso: { stepDur, length, steps: [[{freq|drum, steps, wave, vol}]] }.
 * Todas las voces tienen que tener el mismo largo.
 */
export function compileTrack(track) {
  const voices = track.voices.map((v) => ({ ...v, tokens: v.notes.trim().split(/\s+/) }));
  const length = voices[0].tokens.length;
  for (const v of voices) {
    if (v.tokens.length !== length) throw new Error(`Voz ${v.wave} con ${v.tokens.length} pasos (se esperaban ${length})`);
  }
  const steps = Array.from({ length }, () => []);
  for (const v of voices) {
    v.tokens.forEach((token, i) => {
      if (token === '-' || token === '.') return;
      if (v.wave === 'drums') {
        steps[i].push({ drum: token, vol: v.vol });
        return;
      }
      const freq = noteFreq(token);
      if (freq == null) throw new Error(`Nota inválida: ${token}`);
      let hold = 1;
      while (v.tokens[i + hold] === '-') hold++;
      steps[i].push({ freq, steps: hold, wave: v.wave, vol: v.vol });
    });
  }
  return { stepDur: 60 / track.bpm / STEPS_PER_BEAT, length, steps };
}

/** Pista que corresponde a cada pantalla del kiosco. */
export function trackFor(screen) {
  if (screen === 'attract') return 'calma';
  if (screen === 'done') return null; // suena la fanfarria
  return 'aventura';
}

export const DEFAULT_MUSIC = { on: true, volume: 40 };

/** Ajustes de música guardados por el dashboard. */
export function cleanMusic(music) {
  const volume = Number(music?.volume);
  return {
    on: music?.on !== false,
    volume: Number.isFinite(volume) ? Math.max(0, Math.min(100, Math.round(volume))) : DEFAULT_MUSIC.volume,
  };
}

/** Reproductor. Silencioso si el navegador no tiene Web Audio. */
export function createMusicPlayer(win = globalThis) {
  const AudioCtx = win.AudioContext || win.webkitAudioContext;
  const noop = { setTrack() {}, setSettings() {}, wake() {} };
  if (!AudioCtx) return noop;

  const compiled = Object.fromEntries(Object.entries(TRACKS).map(([name, t]) => [name, compileTrack(t)]));
  let ctx = null;
  let master = null;
  let bus = null; // por pista, para hacer fundidos
  let noise = null;
  let current = null;
  let step = 0;
  let nextTime = 0;
  let settings = { ...DEFAULT_MUSIC };
  let timer = null;

  function ensure() {
    if (!ctx) {
      ctx = new AudioCtx();
      master = ctx.createGain();
      master.connect(ctx.destination);
      const buffer = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      noise = buffer;
    }
    master.gain.setTargetAtTime(settings.on ? (settings.volume / 100) * 0.9 : 0, ctx.currentTime, 0.1);
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function envelope(t0, dur, vol) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
    gain.gain.setValueAtTime(vol, t0 + Math.max(0.01, dur * 0.7));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    gain.connect(bus);
    return gain;
  }

  function playNote(ev, t0, stepDur) {
    const dur = ev.steps * stepDur * 0.92;
    const osc = ctx.createOscillator();
    osc.type = ev.wave;
    osc.frequency.setValueAtTime(ev.freq, t0);
    osc.connect(envelope(t0, dur, ev.vol));
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function playDrum(ev, t0) {
    if (ev.drum === 'k') {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, t0);
      osc.frequency.exponentialRampToValueAtTime(45, t0 + 0.12);
      osc.connect(envelope(t0, 0.14, ev.vol * 1.6));
      osc.start(t0);
      osc.stop(t0 + 0.16);
    } else {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 7000;
      src.connect(filter);
      filter.connect(envelope(t0, 0.04, ev.vol * 0.5));
      src.start(t0);
      src.stop(t0 + 0.05);
    }
  }

  function tick() {
    if (!current || !ctx || ctx.state !== 'running') return;
    const track = compiled[current];
    while (nextTime < ctx.currentTime + 0.15) {
      for (const ev of track.steps[step]) {
        if (ev.drum) playDrum(ev, nextTime);
        else playNote(ev, nextTime, track.stepDur);
      }
      nextTime += track.stepDur;
      step = (step + 1) % track.length;
    }
  }

  function start(name) {
    if (bus) {
      // Fundido corto de la pista anterior.
      const old = bus;
      old.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      setTimeout(() => old.disconnect(), 600);
    }
    bus = ctx.createGain();
    bus.connect(master);
    current = name;
    step = 0;
    nextTime = ctx.currentTime + 0.1;
  }

  return {
    setTrack(name) {
      if (name === current && bus) return;
      try {
        ensure();
        if (name) start(name);
        else {
          if (bus) bus.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
          current = null;
          bus = null;
        }
        if (!timer) timer = win.setInterval(tick, 40);
      } catch {
        // Sin audio no se rompe el kiosco.
      }
    },
    setSettings(next) {
      settings = cleanMusic(next);
      if (ctx) ensure();
    },
    // Chrome arranca el audio recién después de tocar algo (salvo con el .bat).
    wake() {
      try {
        ensure();
        if (current && !bus) start(current);
      } catch {}
    },
  };
}
