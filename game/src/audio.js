// audio.js — procedural sound, no files: wind over the vale, soft
// footsteps, birdsong, pickup chimes, a delivery fanfare, the beacon's
// deep bell, and a sparse plucked-string theme that drifts in and out.
// Everything is oscillators and filtered noise, started on the player's
// first interaction as browsers require. Rain adds its own noise layer.

let ctx = null;
let master = null;
let muted = false;
let rainGain = null;
let musicTimer = null;
let noteIndex = 0;

export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch { return; }
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  startWind();
  startRainLayer();
  startTheme();
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export const isMuted = () => muted;

// Weather hook: main.js fades the rain layer in and out with showers.
export function setRain(on) {
  if (!ctx || !rainGain) return;
  rainGain.gain.linearRampToValueAtTime(on ? 0.11 : 0, ctx.currentTime + 1.6);
}

function noiseBuffer(seconds, soften) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = last * soften + white * (1 - soften);
    data[i] = last * 6;
  }
  return buffer;
}

// Looping filtered noise whose gain breathes like gusts over the hills.
function startWind() {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(3, 0.96);
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 420;
  const gain = ctx.createGain();
  gain.gain.value = 0.14;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 0.07;
  lfo.connect(lfoGain).connect(gain.gain);
  src.connect(filter).connect(gain).connect(master);
  src.start();
  lfo.start();
}
function startRainLayer() {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(2, 0.55);       // brighter hiss than the wind
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1800;
  rainGain = ctx.createGain();
  rainGain.gain.value = 0;
  src.connect(filter).connect(rainGain).connect(master);
  src.start();
}

// A wandering pentatonic pluck, one note every few seconds — the vale's
// theme, quiet enough to walk to. Pauses itself while muted.
const THEME = [392, 440, 523, 587, 659, 587, 523, 440, 392, 330, 392, 523];
function startTheme() {
  if (musicTimer) return;
  const play = () => {
    if (!muted && Math.random() < 0.82) {
      tone(THEME[noteIndex % THEME.length], 0, 1.9, 'triangle', 0.055);
      if (Math.random() < 0.3) tone(THEME[noteIndex % THEME.length] * 2, 0.16, 1.2, 'sine', 0.02);
    }
    noteIndex++;
    musicTimer = setTimeout(play, 2600 + Math.random() * 2400);
  };
  musicTimer = setTimeout(play, 1800);
}

function tone(freq, at, dur, type = 'sine', vol = 0.22, glideTo = null) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  const t0 = ctx.currentTime + at;
  osc.frequency.setValueAtTime(freq, t0);
  if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, t0 + dur);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

export const sfx = {
  step(riding) {
    tone(riding ? 82 : 118 + Math.random() * 26, 0, 0.09, 'triangle', riding ? 0.1 : 0.05);
    if (riding && Math.random() < 0.4) tone(240 + Math.random() * 60, 0.02, 0.07, 'sawtooth', 0.012);
  },
  jump() { tone(320, 0, 0.22, 'sine', 0.07, 520); },
  land() { tone(96, 0, 0.14, 'triangle', 0.1); },
  pickup() { [880, 1174, 1568].forEach((f, i) => tone(f, i * 0.07, 0.5, 'sine', 0.16)); },
  shard(n = 1) {
    const base = 660 + n * 40;             // each shard chimes a step higher
    [base, base * 1.335, base * 2].forEach((f, i) => tone(f, i * 0.09, 0.8, 'sine', 0.15));
  },
  talk() { tone(660, 0, 0.14, 'sine', 0.1); tone(880, 0.09, 0.18, 'sine', 0.1); },
  deliver() {
    [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.11, 0.65, 'triangle', 0.2));
    tone(1318, 0.48, 0.9, 'sine', 0.12);
  },
  discover() { [392, 587, 784].forEach((f, i) => tone(f, i * 0.13, 0.8, 'sine', 0.15)); },
  mount() { tone(196, 0, 0.25, 'triangle', 0.16); tone(294, 0.1, 0.3, 'triangle', 0.14); },
  splash() { tone(240, 0, 0.3, 'sine', 0.08, 150); },
  deerBolt() { tone(520, 0, 0.18, 'sine', 0.05, 760); tone(760, 0.14, 0.22, 'sine', 0.04, 980); },
  birdsong() {
    const f = 2100 + Math.random() * 900;
    tone(f, 0, 0.12, 'sine', 0.028, f * 1.25);
    tone(f * 1.18, 0.16, 0.14, 'sine', 0.024, f * 0.92);
  },
  waypoint() { tone(740, 0, 0.2, 'sine', 0.09); tone(1108, 0.1, 0.3, 'sine', 0.08); },
  beacon() {
    [131, 196, 262, 392, 523].forEach((f, i) => tone(f, i * 0.22, 2.4, 'sine', 0.24));
    tone(65, 0, 3.2, 'sine', 0.3);
    [784, 1046].forEach((f, i) => tone(f, 1.1 + i * 0.3, 2, 'sine', 0.1));
  },
};
