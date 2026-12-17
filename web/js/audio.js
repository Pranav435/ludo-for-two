// Sound for the game. Everything is synthesised with Web Audio, so there are no sound files.
// Every sound is a function (ctx, out, t, o) so the same code plays live, in sounds.html and in an offline render.
// Each board has a "voice" (wood, chip, glass, pluck, bongo, spooky) that changes the waveforms, scale and attitude.
// Moves climb a scale one hop at a time and are panned left to right by where the token is on the board.

export const settings = { on: true, vol: 0.7, voice: 'wood', haptics: true, calm: false };

// In calm mode these are left out: the step-by-step hops, other players' dice and turn ticks, and the swish of a
// captured token flying home. What is left is one soft thud per move and the sounds that mean something.
// A caller can still force one with {force: true}.
const CALM_SKIP = new Set(['hop', 'turn', 'rattle', 'column', 'fly']);

let ctx = null, master = null;
const noiseBufs = new WeakMap();

export function configure(o) {
  Object.assign(settings, o);
  if (master) master.gain.value = settings.on ? settings.vol : 0;
}

export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.15;
    master = ctx.createGain();
    master.gain.value = settings.on ? settings.vol : 0;
    master.connect(comp); comp.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function play(name, o = {}) {
  if (!settings.on) return;
  if (settings.calm && CALM_SKIP.has(name) && !o.force) return;
  const c = unlock();
  const f = SOUNDS[name];
  if (c && f) f(c, master, c.currentTime + 0.01, { voice: settings.voice, ...o });
}

export function buzz(pattern) {
  // phones only allow vibration after the person has tapped the page
  if (!settings.haptics || !navigator.vibrate || (navigator.userActivation && !navigator.userActivation.hasBeenActive)) return;
  try { navigator.vibrate(pattern); } catch (_) { /* not supported */ }
}

/* ---------- building blocks ---------- */

function noiseBuf(c) {
  let b = noiseBufs.get(c);
  if (!b) {
    b = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noiseBufs.set(c, b);
  }
  return b;
}

function route(c, out, node, pan) {
  if (pan && c.createStereoPanner) {
    const p = c.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    node.connect(p); p.connect(out);
  } else node.connect(out);
}

// A pitched blip: type, f (to f2), dur, vol, optional lowpass lp and vibrato.
function tone(c, out, t, { type = 'sine', f = 440, f2 = null, dur = 0.15, vol = 0.25, a = 0.004, pan = 0, lp = 0, vib = 0 }) {
  const osc = c.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(f, t);
  if (f2) osc.frequency.exponentialRampToValueAtTime(f2, t + dur * 0.92);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = osc;
  if (lp) { const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; osc.connect(fl); node = fl; }
  node.connect(g);
  route(c, out, g, pan);
  if (vib) {
    const l = c.createOscillator(), lg = c.createGain();
    l.frequency.value = vib; lg.gain.value = f * 0.04;
    l.connect(lg); lg.connect(osc.frequency); l.start(t); l.stop(t + dur + 0.02);
  }
  osc.start(t); osc.stop(t + dur + 0.03);
}

// A burst of filtered noise.
function noise(c, out, t, { dur = 0.05, vol = 0.2, f = 3000, f2 = null, q = 1, type = 'bandpass', pan = 0, a = 0.002 }) {
  const src = c.createBufferSource();
  src.buffer = noiseBuf(c);
  const fl = c.createBiquadFilter();
  fl.type = type; fl.Q.value = q;
  fl.frequency.setValueAtTime(f, t);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(fl); fl.connect(g);
  route(c, out, g, pan);
  src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.03);
}

/* ---------- voices ---------- */

const PENT = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
const VOICES = {
  wood:   { wave: 'triangle', root: 330, scale: PENT, dec: 0.13, drop: 1.35, lp: 2600, click: 1, rattle: 'noise', rf: [1700, 4200], cap: ['sawtooth', 520, 70], capLp: 1800, bell: 2, arp: [0, 4, 7, 12] },
  chip:   { wave: 'square',   root: 392, scale: PENT, dec: 0.08, drop: 1,    lp: 6000, click: 0, rattle: 'bleep', rf: [500, 1800], cap: ['square', 900, 50], capLp: 6000, bell: 2, arp: [0, 4, 7, 12, 16] },
  glass:  { wave: 'sine',     root: 440, scale: [0, 2, 4, 6, 7, 9, 11, 14, 16, 18], dec: 0.4, drop: 1, lp: 9000, click: 0, echo: 1, rattle: 'noise', rf: [4500, 9000], cap: ['sine', 1500, 70], capLp: 9000, bell: 3.01, arp: [0, 4, 7, 11, 14] },
  pluck:  { wave: 'triangle', root: 523, scale: PENT, dec: 0.1, drop: 1, lp: 7000, click: 0, harm: 1, rattle: 'noise', rf: [2500, 5200], cap: ['triangle', 180, 560], capLp: 5000, bell: 2.5, arp: [0, 4, 7, 12, 16] },
  bongo:  { wave: 'sine',     root: 196, scale: [0, 3, 5, 7, 10, 12, 15, 17, 19, 22], dec: 0.16, drop: 1.9, lp: 1900, click: 1, rattle: 'noise', rf: [320, 1100], cap: ['sine', 330, 55], capLp: 1200, bell: 1.5, arp: [0, 3, 7, 12] },
  fair:   { wave: 'square',   root: 349, scale: [0, 2, 4, 5, 7, 9, 11, 12, 14, 16], dec: 0.11, drop: 1, lp: 3400, click: 0, harm: 1, rattle: 'bleep', rf: [600, 2000], cap: ['square', 700, 90], capLp: 3500, bell: 2, arp: [0, 4, 7, 12, 16] },
  spooky: { wave: 'sawtooth', root: 220, scale: [0, 2, 3, 5, 7, 8, 10, 12, 14, 15], dec: 0.32, drop: 0.97, lp: 900, click: 0, rattle: 'noise', rf: [500, 1700], cap: ['sawtooth', 260, 38], capLp: 600, bell: 1.5, arp: [0, 3, 7, 12] },
};
const V = o => VOICES[o.voice] || VOICES.wood;
const hz = (v, k) => v.root * 2 ** (v.scale[k % v.scale.length] / 12 + Math.floor(k / v.scale.length));
const rnd = (a, b) => a + Math.random() * (b - a);

/* ---------- the sounds ---------- */

export const SOUNDS = {
  // a button press
  tap(c, out, t) {
    noise(c, out, t, { dur: 0.012, vol: 0.14, f: 3200, q: 2 });
    tone(c, out, t, { f: 760, f2: 520, dur: 0.05, vol: 0.1 });
  },

  // the dice tumbling: a quick burst of clacks that slows down as it settles
  rattle(c, out, t, o) {
    const v = V(o);
    let at = t;
    for (let i = 0; i < 10; i++) {
      const vol = 0.2 * (1 - i * 0.06), pan = rnd(-0.35, 0.35);
      if (v.rattle === 'bleep') tone(c, out, at, { type: 'square', f: rnd(v.rf[0], v.rf[1]), dur: 0.035, vol: vol * 0.45, pan, lp: 4000 });
      else {
        noise(c, out, at, { dur: 0.022, vol: vol * 2, f: rnd(v.rf[0], v.rf[1]), q: 2.5, pan });
        tone(c, out, at, { f: rnd(150, 230), f2: 90, dur: 0.035, vol: vol * 0.6, pan });
      }
      at += 0.034 + i * 0.011;
    }
  },

  // the die settling: a thock, then a soft blip whose pitch says the number
  land(c, out, t, o) {
    const v = V(o), n = (o.value || 1) - 1;
    tone(c, out, t, { f: 200, f2: 70, dur: 0.1, vol: 0.34 });
    noise(c, out, t, { dur: 0.04, vol: 0.12, f: 900, type: 'lowpass' });
    tone(c, out, t + 0.06, { type: 'sine', f: hz(v, n + 3), dur: 0.2, vol: 0.1 });
  },

  six(c, out, t, o) {
    const v = V(o);
    [0, 2, 4, 5, 7].forEach((k, i) => tone(c, out, t + i * 0.045, { type: v.wave === 'sawtooth' ? 'triangle' : v.wave, f: hz(v, k + 5), dur: 0.2, vol: 0.12, lp: 7000 }));
    noise(c, out, t, { dur: 0.35, vol: 0.05, f: 7000, type: 'highpass' });
  },

  // one hop of a token. k counts up through a move so a long move climbs the scale
  hop(c, out, t, o) {
    const v = V(o), k = o.k || 0, f = hz(v, k) * (o.mine === false ? 0.8 : 1);
    const type = o.mine === false && v.wave !== 'square' ? 'sine' : v.wave;
    tone(c, out, t, { type, f: f * v.drop, f2: f, dur: v.dec, vol: 0.2, pan: o.pan, lp: v.lp });
    if (v.harm) tone(c, out, t, { type: 'sine', f: f * 3, dur: v.dec * 0.5, vol: 0.06, pan: o.pan });
    if (v.click) noise(c, out, t, { dur: 0.012, vol: 0.12, f: v.rf[1], q: 2, pan: o.pan });
    if (v.echo) tone(c, out, t + 0.17, { type, f, dur: v.dec, vol: 0.06, pan: o.pan });
  },

  // the token comes to rest
  settle(c, out, t, o) {
    tone(c, out, t, { f: 170, f2: 95, dur: 0.08, vol: 0.2, pan: o.pan });
    noise(c, out, t, { dur: 0.02, vol: 0.06, f: 700, type: 'lowpass', pan: o.pan });
  },

  // a token leaves the yard
  out(c, out, t, o) {
    const v = V(o);
    tone(c, out, t, { type: 'sine', f: 280, f2: 940, dur: 0.14, vol: 0.2, pan: o.pan });
    tone(c, out, t + 0.1, { type: v.wave, f: hz(v, 5), dur: 0.12, vol: 0.12, pan: o.pan, lp: v.lp });
    noise(c, out, t + 0.02, { dur: 0.05, vol: 0.08, f: 2600, q: 1.5, pan: o.pan });
  },

  // captured: a bonk, a sweep and a sad little slide for whoever lost the token
  capture(c, out, t, o) {
    const v = V(o), [w, f1, f2] = v.cap;
    tone(c, out, t, { f: 150, f2: 55, dur: 0.18, vol: 0.4, pan: o.pan });
    tone(c, out, t, { type: w, f: f1, f2, dur: 0.34, vol: 0.2, lp: v.capLp, pan: o.pan, vib: v.wave === 'triangle' ? 18 : 0 });
    noise(c, out, t, { dur: 0.3, vol: 0.18, f: 3000, f2: 300, q: 0.8, pan: o.pan });
    [0, -2, -5].forEach((k, i) => tone(c, out, t + 0.25 + i * 0.1, { type: 'triangle', f: hz(v, 4 + k + 3), dur: 0.14, vol: 0.1, pan: o.pan }));
  },

  // a captured token flying back to its yard
  fly(c, out, t, o) {
    noise(c, out, t, { dur: 0.4, vol: 0.6, f: 300, f2: 2600, q: 1.2, pan: o.pan, a: 0.12 });
  },

  // the first step into your own home column
  column(c, out, t, o) {
    const v = V(o), f = hz(v, 7);
    tone(c, out, t, { f, dur: 0.5, vol: 0.15, pan: o.pan });
    tone(c, out, t, { f: f * v.bell, dur: 0.35, vol: 0.07, pan: o.pan });
  },

  // a token gets home: a little rising run and a shimmer
  home(c, out, t, o) {
    const v = V(o);
    v.arp.forEach((k, i) => {
      tone(c, out, t + i * 0.07, { type: v.wave === 'sawtooth' ? 'triangle' : v.wave, f: hz(v, k + 5), dur: 0.35, vol: 0.14, lp: 7000, pan: o.pan });
      tone(c, out, t + i * 0.07, { f: hz(v, k + 5) * v.bell, dur: 0.25, vol: 0.04 });
    });
    noise(c, out, t + 0.1, { dur: 0.5, vol: 0.05, f: 8000, type: 'highpass' });
  },

  yourTurn(c, out, t, o) {
    const v = V(o);
    tone(c, out, t, { type: 'sine', f: hz(v, 4), dur: 0.18, vol: 0.2 });
    tone(c, out, t + 0.1, { type: 'sine', f: hz(v, 6), dur: 0.3, vol: 0.2 });
  },

  // someone else's turn begins: a quiet tick whose pitch is that seat's own
  turn(c, out, t, o) {
    const v = V(o);
    tone(c, out, t, { type: 'sine', f: hz(v, 1 + (o.seat || 0) * 2) , dur: 0.07, vol: 0.05, pan: o.pan });
  },

  nomove(c, out, t) {
    tone(c, out, t, { type: 'triangle', f: 270, f2: 160, dur: 0.24, vol: 0.2, lp: 1500 });
  },

  lost3(c, out, t) {
    [330, 262, 208].forEach((f, i) => tone(c, out, t + i * 0.13, { type: 'triangle', f, f2: f * 0.9, dur: 0.18, vol: 0.18, lp: 1800 }));
  },

  // board tricks
  boost(c, out, t, o) {
    tone(c, out, t, { type: 'sawtooth', f: 260, f2: 1500, dur: 0.3, vol: 0.12, lp: 3500, pan: o.pan });
    tone(c, out, t + 0.22, { type: 'sine', f: 1568, dur: 0.18, vol: 0.12, pan: o.pan });
    noise(c, out, t, { dur: 0.3, vol: 0.06, f: 600, f2: 6000, q: 0.8, pan: o.pan });
  },
  slip(c, out, t, o) {
    tone(c, out, t, { type: 'triangle', f: 900, f2: 160, dur: 0.42, vol: 0.2, vib: 14, pan: o.pan });
    tone(c, out, t + 0.4, { f: 120, f2: 70, dur: 0.1, vol: 0.2, pan: o.pan });
  },
  warp(c, out, t, o) {
    tone(c, out, t, { type: 'sine', f: 180, f2: 2000, dur: 0.38, vol: 0.18, vib: 24, pan: o.pan });
    noise(c, out, t, { dur: 0.38, vol: 0.07, f: 400, f2: 5000, q: 2, pan: o.pan });
    tone(c, out, t + 0.4, { type: 'sine', f: 1200, f2: 300, dur: 0.22, vol: 0.14, pan: o.pan });
  },

  // new squares
  // a coin: two quick bright notes
  bonus(c, out, t, o) {
    tone(c, out, t, { type: 'square', f: 988, dur: 0.07, vol: 0.1, lp: 5000, pan: o.pan });
    tone(c, out, t + 0.07, { type: 'square', f: 1319, dur: 0.4, vol: 0.1, lp: 5000, pan: o.pan });
    tone(c, out, t + 0.07, { type: 'sine', f: 2637, dur: 0.3, vol: 0.05, pan: o.pan });
  },
  // glue: a wet squelch that sags
  stick(c, out, t, o) {
    tone(c, out, t, { type: 'sawtooth', f: 420, f2: 80, dur: 0.5, vol: 0.14, lp: 700, vib: 22, pan: o.pan });
    noise(c, out, t, { dur: 0.2, vol: 0.12, f: 500, f2: 150, q: 3, pan: o.pan });
    tone(c, out, t + 0.45, { f: 90, f2: 60, dur: 0.12, vol: 0.18, pan: o.pan });
  },
  // two tokens trade places: one sweep up on the left, one down on the right
  swap(c, out, t, o) {
    tone(c, out, t, { type: 'triangle', f: 300, f2: 1300, dur: 0.38, vol: 0.14, pan: -0.7 });
    tone(c, out, t, { type: 'triangle', f: 1300, f2: 300, dur: 0.38, vol: 0.14, pan: 0.7 });
    tone(c, out, t + 0.4, { f: 880, dur: 0.14, vol: 0.12 });
    tone(c, out, t + 0.5, { f: 1175, dur: 0.22, vol: 0.12 });
  },
  // a lucky dip spinning: a ratchet that slows and stops on a bell
  dip(c, out, t, o) {
    let at = t;
    for (let i = 0; i < 9; i++) { tone(c, out, at, { type: 'square', f: 500 + (i % 3) * 180, dur: 0.04, vol: 0.07, lp: 3000, pan: o.pan }); at += 0.05 + i * 0.016; }
    tone(c, out, at + 0.03, { type: 'sine', f: 1047, dur: 0.5, vol: 0.14, pan: o.pan });
    tone(c, out, at + 0.03, { type: 'sine', f: 2093, dur: 0.3, vol: 0.05, pan: o.pan });
  },
  // the ghost drifts: a hollow sliding howl
  ghost(c, out, t, o) {
    tone(c, out, t, { type: 'sine', f: 520, f2: 260, dur: 1, vol: 0.14, vib: 6, lp: 1400, pan: o.pan });
    tone(c, out, t + 0.05, { type: 'sine', f: 783, f2: 390, dur: 0.9, vol: 0.06, vib: 5, lp: 1400, pan: o.pan });
    noise(c, out, t, { dur: 0.9, vol: 0.06, f: 700, f2: 1800, q: 4, pan: o.pan, a: 0.25 });
  },
  // the carousel: a whirr and a run of calliope notes
  carousel(c, out, t, o) {
    const v = V(o);
    noise(c, out, t, { dur: 1.1, vol: 0.07, f: 300, f2: 2500, q: 1.4, a: 0.3 });
    [0, 2, 4, 7, 9, 12, 9, 7, 12].forEach((k, i) => tone(c, out, t + 0.2 + i * 0.1, { type: 'square', f: hz(v, k + 4), dur: 0.2, vol: 0.09, lp: 3600, pan: Math.sin(i) * 0.5 }));
    tone(c, out, t + 1.2, { type: 'square', f: hz(v, 16), dur: 0.7, vol: 0.09, lp: 3600 });
  },
  // the same number twice: three quick notes up
  combo(c, out, t, o) {
    const v = V(o);
    [0, 2, 4].forEach((k, i) => tone(c, out, t + i * 0.06, { type: v.wave === 'sawtooth' ? 'triangle' : v.wave, f: hz(v, k + 6), dur: 0.16, vol: 0.12, lp: 6000 }));
    tone(c, out, t + 0.2, { type: 'sine', f: hz(v, 10), dur: 0.35, vol: 0.1 });
  },
  // a captured token slung across the board
  fling(c, out, t, o) {
    tone(c, out, t, { type: 'sine', f: 200, f2: 2200, dur: 0.3, vol: 0.14, pan: o.pan });
    noise(c, out, t, { dur: 0.35, vol: 0.08, f: 500, f2: 6000, q: 1, pan: o.pan });
    tone(c, out, t + 0.3, { type: 'sine', f: 1800, f2: 600, dur: 0.25, vol: 0.1, pan: -(o.pan || 0) });
  },

  join(c, out, t, o) {
    const v = V(o);
    tone(c, out, t, { f: hz(v, 4), dur: 0.25, vol: 0.18 });
    tone(c, out, t + 0.14, { f: hz(v, 6), dur: 0.4, vol: 0.18 });
  },
  leave(c, out, t, o) {
    const v = V(o);
    tone(c, out, t, { f: hz(v, 6), dur: 0.2, vol: 0.14 });
    tone(c, out, t + 0.12, { f: hz(v, 3), dur: 0.35, vol: 0.14 });
  },
  start(c, out, t, o) {
    const v = V(o);
    noise(c, out, t, { dur: 0.3, vol: 0.1, f: 400, f2: 4000, q: 0.8 });
    [0, 4, 7, 12].forEach(k => tone(c, out, t + 0.22, { type: v.wave === 'sawtooth' ? 'triangle' : v.wave, f: hz(v, k + 3), dur: 0.55, vol: 0.1, lp: 5000 }));
  },
  react(c, out, t) {
    tone(c, out, t, { f: rnd(500, 800), f2: 1300, dur: 0.09, vol: 0.14 });
  },
  error(c, out, t) {
    tone(c, out, t, { type: 'square', f: 150, dur: 0.1, vol: 0.1, lp: 900 });
    tone(c, out, t + 0.13, { type: 'square', f: 130, dur: 0.14, vol: 0.1, lp: 900 });
  },

  win(c, out, t, o) {
    const v = V(o), ty = v.wave === 'sawtooth' ? 'triangle' : v.wave;
    [0, 4, 7, 12, 7, 12, 16].forEach((k, i) => tone(c, out, t + i * 0.11, { type: ty, f: hz(v, k + 5), dur: 0.2, vol: 0.14, lp: 7000 }));
    [0, 4, 7, 12].forEach(k => tone(c, out, t + 0.8, { type: ty, f: hz(v, k + 4), dur: 1.1, vol: 0.1, lp: 6000 }));
    noise(c, out, t + 0.8, { dur: 0.9, vol: 0.05, f: 8000, type: 'highpass' });
  },
  lose(c, out, t, o) {
    const v = V(o);
    [7, 5, 3, 0].forEach((k, i) => tone(c, out, t + i * 0.2, { type: 'triangle', f: hz(v, k + 2), dur: 0.3, vol: 0.14, lp: 2200 }));
  },
};

export const SOUND_LIST = Object.keys(SOUNDS);
