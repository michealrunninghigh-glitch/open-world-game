// audio.js — procedural sound for The Lantern Vale.
//
// Everything the courier hears is synthesized live with WebAudio: a soft
// ambient pad under the whole vale, rain that fades in with the weather,
// and a small family of cues for talking, delivering, riding, splashing
// through the lake shallows, gathering star shards, and finally lighting
// the Ember Beacon. There are no audio assets and no network requests;
// pitches lean on a warm pentatonic palette so cues sit comfortably
// together however they overlap.
//
// Browsers only allow an AudioContext after a user gesture, so the engine
// is created lazily by initAudio() and every cue is a safe no-op until
// then (and whenever muted). Headless environments without WebAudio are
// tolerated silently.

// ---------------------------------------------------------------------------
// Engine state
// ---------------------------------------------------------------------------

let ctx = null; // AudioContext, created on first gesture
let master = null; // master gain everything routes through
let rainGain = null; // gain node for the looping rain noise
let muted = false;
let lastStepAt = 0; // throttle timestamps, in ctx.currentTime seconds
let lastBirdAt = 0;

const MASTER_LEVEL = 0.5;
const RAIN_LEVEL = 0.05;

// Pentatonic-ish pitch palette (Hz), roughly D major pentatonic.
const NOTE = {
  D3: 146.83,
  A3: 220.0,
  D4: 293.66,
  E4: 329.63,
  F4: 369.99, // F#4
  A4: 440.0,
  B4: 493.88,
  D5: 587.33,
  E5: 659.25,
  F5: 739.99, // F#5
  A5: 880.0,
  D6: 1174.66,
};

// ---------------------------------------------------------------------------
// Low-level helpers
// ---------------------------------------------------------------------------

// One oscillator note with a soft attack and exponential decay.
// glideTo, when given, slides the pitch over the note's life.
function tone(freq, dur, type = 'sine', gain = 0.15, when = 0, glideTo = null) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + when;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (glideTo) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, glideTo), t0 + dur);
  }
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(env).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

// One burst of filtered white noise (rain ticks, splashes, rustles).
// sweepTo, when given, slides the filter cutoff across the burst.
function noise(dur, filterFreq = 1200, gain = 0.1, when = 0, type = 'lowpass', sweepTo = null) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + when;
  const frames = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(filterFreq, t0);
  if (sweepTo) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, sweepTo), t0 + dur);
  }
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(env).connect(master);
  src.start(t0);
}

// A bell-like tone: fundamental plus two quieter inharmonic partials.
function bell(freq, dur = 1.2, gain = 0.18, when = 0) {
  tone(freq, dur, 'sine', gain, when);
  tone(freq * 2.76, dur * 0.55, 'sine', gain * 0.35, when);
  tone(freq * 5.4, dur * 0.28, 'sine', gain * 0.14, when);
}

// ---------------------------------------------------------------------------
// Ambient layers: pad chord and rain
// ---------------------------------------------------------------------------

// Slow-breathing pad: detuned triangle/sine voices on a D major chord,
// through a lowpass whose cutoff wanders on a very slow LFO.
function startPad() {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 620;
  filter.Q.value = 0.4;
  const padGain = ctx.createGain();
  padGain.gain.value = 0.035;
  filter.connect(padGain).connect(master);

  const voices = [
    [NOTE.D3, 'triangle', -4],
    [NOTE.A3, 'sine', 3],
    [NOTE.F4, 'triangle', -6],
    [NOTE.D4, 'sine', 5],
  ];
  for (const [freq, type, detune] of voices) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    osc.detune.value = detune;
    osc.connect(filter);
    osc.start();
  }

  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.045; // one slow breath every ~22 seconds
  const lfoDepth = ctx.createGain();
  lfoDepth.gain.value = 180;
  lfo.connect(lfoDepth).connect(filter.frequency);
  lfo.start();
}

// Looping rain: two seconds of white noise, lowpassed, gain parked at
// zero until setRain() fades it in with the weather.
function startRain() {
  const frames = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < frames; i++) {
    // Slightly brown-tilted noise so the rain sounds soft, not hissy.
    const white = Math.random() * 2 - 1;
    last = last * 0.72 + white * 0.28;
    data[i] = last * 2.4;
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1400;
  rainGain = ctx.createGain();
  rainGain.gain.value = 0;
  src.connect(filter).connect(rainGain).connect(master);
  src.start();
}

// ---------------------------------------------------------------------------
// Public engine controls
// ---------------------------------------------------------------------------

// Create the context on first gesture; safe to call on every key/pointer.
export function initAudio() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : MASTER_LEVEL;
      master.connect(ctx.destination);
      startPad();
      startRain();
    }
    if (ctx.state === 'suspended') ctx.resume();
  } catch (err) {
    // No audio in this environment; the vale stays quiet, never broken.
    ctx = null;
  }
}

// Flip the mute flag; returns the new muted state for the HUD toast.
export function toggleMute() {
  muted = !muted;
  if (ctx && master) {
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setTargetAtTime(muted ? 0 : MASTER_LEVEL, t, 0.03);
  }
  return muted;
}

// Fade the rain layer with the weather; no-op before initAudio().
export function setRain(on) {
  if (!ctx || !rainGain) return;
  const t = ctx.currentTime;
  rainGain.gain.cancelScheduledValues(t);
  rainGain.gain.setTargetAtTime(on ? RAIN_LEVEL : 0, t, 0.35);
}

// ---------------------------------------------------------------------------
// Cues
// ---------------------------------------------------------------------------

export const sfx = {
  // A friendly two-note blip when a villager starts talking.
  talk() {
    tone(NOTE.A4, 0.12, 'triangle', 0.1);
    tone(NOTE.D5, 0.16, 'triangle', 0.09, 0.07);
  },

  // Warm major arpeggio when a parcel reaches its hands.
  deliver() {
    tone(NOTE.D4, 0.35, 'triangle', 0.14);
    tone(NOTE.F4, 0.35, 'triangle', 0.14, 0.09);
    tone(NOTE.A4, 0.45, 'triangle', 0.15, 0.18);
    bell(NOTE.D5, 0.9, 0.1, 0.27);
  },

  // Wooden creak and low thump as the courier climbs onto the wind cart.
  mount() {
    tone(96, 0.22, 'sine', 0.2, 0, 64);
    tone(210, 0.3, 'sawtooth', 0.025, 0.03, 340); // rising creak
    noise(0.12, 500, 0.06, 0.02);
  },

  // The Ember Beacon: a deep bell, long decay, shimmering fifth above.
  beacon() {
    bell(NOTE.D3, 4.5, 0.25);
    bell(NOTE.A3, 3.6, 0.12, 0.04);
    tone(NOTE.D5, 2.8, 'sine', 0.05, 0.1);
    tone(NOTE.F5, 2.4, 'sine', 0.035, 0.35);
    noise(1.6, 900, 0.03, 0, 'bandpass', 2400); // kindling whoosh
  },

  // Wading the lake shallows: a soft downward-swept noise burst.
  splash() {
    noise(0.28, 1600, 0.09, 0, 'lowpass', 420);
    tone(320, 0.14, 'sine', 0.03, 0, 180);
  },

  // A quick upward sweep for the hop.
  jump() {
    tone(300, 0.18, 'sine', 0.09, 0, 620);
  },

  // Soft low thud on landing.
  land() {
    tone(110, 0.16, 'sine', 0.16, 0, 58);
    noise(0.1, 420, 0.05);
  },

  // Footsteps, or deeper double hoof-ticks while riding. Throttled so
  // fast movement never stacks into a rattle.
  step(riding) {
    if (!ctx || muted) return;
    const now = ctx.currentTime;
    if (now - lastStepAt < 0.09) return;
    lastStepAt = now;
    if (riding) {
      noise(0.07, 340, 0.07);
      noise(0.07, 300, 0.055, 0.11);
      tone(82, 0.09, 'sine', 0.06, 0, 60);
    } else {
      noise(0.06, 700, 0.035);
    }
  },

  // Crystalline ping for a star shard; each of the twelve sits a step
  // higher, walking up the pentatonic ladder as the set fills.
  shard(n) {
    const ladder = [NOTE.D5, NOTE.E5, NOTE.F5, NOTE.A5, NOTE.D6];
    const stepIdx = Math.max(0, Math.min(11, (n | 0) - 1));
    const freq = ladder[stepIdx % ladder.length] * (stepIdx >= 10 ? 1.5 : 1);
    bell(freq, 1.1, 0.13);
    tone(freq * 2, 0.5, 'sine', 0.04, 0.02);
  },

  // Gentle fifth-apart chime when a landmark is discovered.
  discover() {
    bell(NOTE.A4, 0.9, 0.1);
    bell(NOTE.E5, 1.1, 0.09, 0.16);
  },

  // One soft bell tone as a route waypoint is reached.
  waypoint() {
    bell(NOTE.F4, 0.8, 0.09);
  },

  // Two or three quick descending chirps, pitch wobbling per call.
  // Throttled so the vale's birds stay occasional, not a chorus.
  birdsong() {
    if (!ctx || muted) return;
    const now = ctx.currentTime;
    if (now - lastBirdAt < 1.4) return;
    lastBirdAt = now;
    const base = 2400 + Math.random() * 700;
    const chirps = 2 + (Math.random() < 0.5 ? 1 : 0);
    for (let i = 0; i < chirps; i++) {
      const f = base * (1 - i * 0.06);
      tone(f, 0.11, 'sine', 0.045, i * 0.16, f * 0.78);
    }
  },

  // A deer startles: leaf rustle plus a soft alarmed chirp.
  deerBolt() {
    noise(0.45, 2200, 0.07, 0, 'bandpass', 900);
    tone(1500, 0.14, 'sine', 0.05, 0.02, 1050);
    noise(0.3, 1600, 0.04, 0.18, 'bandpass', 700);
  },
};
