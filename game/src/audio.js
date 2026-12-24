// audio.js — procedural sound, no files: wind over the vale, soft
// footsteps, pickup chimes, a delivery fanfare and the beacon's deep
// bell. Everything is oscillators and filtered noise, started on the
// player's first interaction as browsers require.

let ctx = null;
let master = null;
let muted = false;

export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch { return; }
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  startWind();
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

// Looping filtered noise whose gain breathes like gusts over the hills.
function startWind() {
  const len = ctx.sampleRate * 3;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = last * 0.96 + white * 0.04;      // brown-ish, soft
    data[i] = last * 6;
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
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

function tone(freq, at, dur, type = 'sine', vol = 0.22) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, ctx.currentTime + at);
  gain.gain.linearRampToValueAtTime(vol, ctx.currentTime + at + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + dur);
  osc.connect(gain).connect(master);
  osc.start(ctx.currentTime + at);
  osc.stop(ctx.currentTime + at + dur + 0.05);
}

export const sfx = {
  step(riding) {
    tone(riding ? 82 : 118 + Math.random() * 26, 0, 0.09, 'triangle', riding ? 0.1 : 0.05);
  },
  pickup() { [880, 1174, 1568].forEach((f, i) => tone(f, i * 0.07, 0.5, 'sine', 0.16)); },
  talk() { tone(660, 0, 0.14, 'sine', 0.1); tone(880, 0.09, 0.18, 'sine', 0.1); },
  deliver() {
    [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.11, 0.65, 'triangle', 0.2));
  },
  discover() { [392, 587, 784].forEach((f, i) => tone(f, i * 0.13, 0.8, 'sine', 0.15)); },
  mount() { tone(196, 0, 0.25, 'triangle', 0.16); tone(294, 0.1, 0.3, 'triangle', 0.14); },
  splash() { tone(240, 0, 0.3, 'sine', 0.08); },
  beacon() {
    [131, 196, 262, 392, 523].forEach((f, i) => tone(f, i * 0.22, 2.4, 'sine', 0.24));
    tone(65, 0, 3.2, 'sine', 0.3);
  },
};
