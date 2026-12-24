// audio.js — every sound in the vale is synthesised live with WebAudio:
// no audio files, no network. A tiny master chain (gain + gentle
// compressor) keeps overlapping chimes from clipping, rain is filtered
// noise that fades in and out with the weather, and each courier action
// gets a short, recognisable motif: paper for pickups, coins for
// deliveries, a rising arpeggio for shards, a bell for the beacon.

let ctx = null;
let master = null;
let muted = false;
let rainNodes = null;
let rainWanted = false;

// Browsers only let audio start after a gesture, so initAudio is wired
// to the first key press / pointer down and is safe to call repeatedly.
export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.ratio.value = 6;
  comp.connect(ctx.destination);
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.55;
  master.connect(comp);
  if (rainWanted) startRain();
}

export function toggleMute() {
  muted = !muted;
  if (master && ctx) {
    master.gain.setTargetAtTime(muted ? 0 : 0.55, ctx.currentTime, 0.03);
  }
  return muted;
}

export const isMuted = () => muted;

// --- rain: looped brown-ish noise through a lowpass, gain-faded --------
function startRain() {
  if (!ctx || rainNodes) return;
  const seconds = 2;
  const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.03 * white) / 1.03;      // soften into patter
    data[i] = last * 3.2;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1400;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.gain.setTargetAtTime(0.16, ctx.currentTime, 1.2);
  source.connect(filter).connect(gain).connect(master);
  source.start();
  rainNodes = { source, gain };
}

function stopRain() {
  if (!ctx || !rainNodes) return;
  const { source, gain } = rainNodes;
  gain.gain.setTargetAtTime(0, ctx.currentTime, 0.8);
  window.setTimeout(() => { try { source.stop(); } catch { /* done */ } }, 2600);
  rainNodes = null;
}

export function setRain(on) {
  rainWanted = on;
  if (!ctx) return;
  if (on) startRain();
  else stopRain();
}

// --- note helpers --------------------------------------------------------
// One enveloped oscillator note. `when` is seconds from now; a slight
// detuned second partial makes bells and chimes feel struck, not beeped.
function note(freq, { when = 0, dur = 0.35, type = 'sine', vol = 0.22, slide = 0 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + when;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function bell(freq, when = 0, vol = 0.2) {
  note(freq, { when, dur: 1.5, vol });
  note(freq * 2.76, { when, dur: 0.7, vol: vol * 0.32 });
  note(freq * 5.4, { when, dur: 0.28, vol: vol * 0.12 });
}

// Short filtered-noise burst: footsteps, splashes, paper, hooves.
function noiseBurst({ when = 0, dur = 0.12, vol = 0.12, freq = 900, q = 0.8 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + when;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
  source.connect(filter).connect(gain).connect(master);
  source.start(t0);
}

// Pentatonic ladder the shard chime climbs as the collection grows.
const LADDER = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.7, 1318.5, 1568, 1760, 2093, 2349.3];

export const sfx = {
  // Talking: two soft paper-and-voice blips, pitch wandering a little.
  talk() {
    const base = 340 + Math.random() * 70;
    note(base, { dur: 0.09, type: 'triangle', vol: 0.1 });
    note(base * 1.24, { when: 0.09, dur: 0.11, type: 'triangle', vol: 0.09 });
    noiseBurst({ dur: 0.06, vol: 0.035, freq: 2600 });
  },
  // Delivery paid: a little coin cascade over a warm major third.
  deliver() {
    [1318.5, 1760, 2093].forEach((f, i) => note(f, { when: i * 0.07, dur: 0.32, vol: 0.13 }));
    note(659.25, { dur: 0.5, type: 'triangle', vol: 0.12 });
    note(987.77, { when: 0.05, dur: 0.5, type: 'triangle', vol: 0.1 });
  },
  // Star shard: the next rung of the ladder, brighter every time.
  shard(count = 1) {
    const f = LADDER[Math.min(LADDER.length - 1, Math.max(0, count - 1))];
    bell(f, 0, 0.16);
    note(f * 2, { when: 0.06, dur: 0.5, vol: 0.07 });
  },
  // New landmark discovered: a small fanfare fifth.
  discover() {
    note(587.33, { dur: 0.4, type: 'triangle', vol: 0.14 });
    note(880, { when: 0.13, dur: 0.55, type: 'triangle', vol: 0.14 });
  },
  waypoint() {
    note(1046.5, { dur: 0.16, vol: 0.1 });
    note(1568, { when: 0.08, dur: 0.22, vol: 0.08 });
  },
  mount() {
    noiseBurst({ dur: 0.16, vol: 0.09, freq: 520 });
    note(196, { dur: 0.24, type: 'triangle', vol: 0.13, slide: 60 });
    note(392, { when: 0.1, dur: 0.3, type: 'triangle', vol: 0.1 });
  },
  jump() {
    note(300, { dur: 0.18, type: 'sine', vol: 0.08, slide: 260 });
  },
  land() {
    noiseBurst({ dur: 0.1, vol: 0.1, freq: 380 });
    note(120, { dur: 0.14, vol: 0.09, slide: -40 });
  },
  step(riding = false) {
    if (riding) {
      // Cart wheels: a soft wooden rumble-clack.
      noiseBurst({ dur: 0.07, vol: 0.045, freq: 640, q: 2 });
      noiseBurst({ when: 0.05, dur: 0.05, vol: 0.03, freq: 980, q: 2 });
    } else {
      noiseBurst({ dur: 0.055, vol: 0.04, freq: 700 + Math.random() * 250 });
    }
  },
  splash() {
    noiseBurst({ dur: 0.22, vol: 0.09, freq: 1500, q: 0.5 });
    noiseBurst({ when: 0.05, dur: 0.16, vol: 0.05, freq: 2300, q: 0.5 });
  },
  deerBolt() {
    // Startled hooves scattering away.
    for (let i = 0; i < 5; i++) {
      noiseBurst({ when: i * 0.09, dur: 0.05, vol: 0.07 - i * 0.01, freq: 800 + i * 120, q: 1.6 });
    }
  },
  birdsong() {
    const base = 2400 + Math.random() * 900;
    const chirps = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < chirps; i++) {
      note(base * (1 + Math.random() * 0.16), {
        when: i * 0.13, dur: 0.09, vol: 0.035, slide: 500,
      });
    }
  },
  // The Ember Beacon: a deep bell, then the vale answering in thirds.
  beacon() {
    bell(196, 0, 0.3);
    bell(293.66, 0.35, 0.22);
    bell(392, 0.7, 0.22);
    bell(587.33, 1.1, 0.18);
    [783.99, 987.77, 1174.7, 1568].forEach((f, i) =>
      note(f, { when: 1.35 + i * 0.14, dur: 0.9, vol: 0.09 }));
  },
};
