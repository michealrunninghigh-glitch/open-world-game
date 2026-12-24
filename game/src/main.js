// main.js — The Lantern Vale: game state and the main loop. You are the
// vale's courier: walk or ride the wind cart between village, farm, lake,
// lighthouse, ruins and shrine, deliver five parcels, gather star shards,
// read the signposts, and light the Ember Beacon. Keyboard + mouse,
// no network, no assets. The camera leads the courier's motion a little,
// so the road ahead is framed before you reach it.

import { WORLD, LANDMARKS, heightAt, onRoad, slopeAt, buildProps, SHARDS } from './world.js';
import { newQuestState, questTarget, talkTo, lightBeacon } from './quests.js';
import { makeNpcs, updateNpcs, makeDeer, updateDeer, makeBirds, updateBirds, spawnFireflies } from './entities.js';
import { renderWorld } from './render.js';
import { drawHud, drawBigMap, drawTitle, drawPause, drawWin } from './hud.js';
import { makeInput } from './input.js';
import { initAudio, toggleMute, setRain, sfx } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
let W = 1280, H = 720;
// Adaptive resolution: full quality by default; if a machine cannot hold
// a smooth frame rate the backing store scales down (the game logic and
// HUD layout stay at CSS pixels) rather than the world stuttering.
let renderScale = 1;
let frameEma = 16;
let framesSinceAdjust = 0;

function resize() {
  const dpr = Math.min(1.25, window.devicePixelRatio || 1) * renderScale;
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// --- state ------------------------------------------------------------------
const S = {
  mode: 'title',            // title | play | pause | map | win
  t: 0, elapsed: 0,
  timeOfDay: 0.44,          // a bright morning to start the route
  weather: 'clear', weatherTimer: 150,
  props: buildProps(),
  shards: SHARDS.map((s) => ({ ...s })),
  shardsTaken: 0,
  npcs: makeNpcs(),
  deer: makeDeer(),
  birds: makeBirds(),
  particles: [],
  quest: newQuestState(),
  questTarget: null,
  carrying: false,
  beaconLit: false,
  player: { x: 2, z: 30, y: 0, vy: 0, yaw: Math.PI, walk: 0, moving: false, grounded: true },
  cart: { x: 7.5, z: 26, yaw: -0.4, wheel: 0, speed: 0 },
  riding: false,
  camera: { yaw: 0.4, pitch: 0.34, dist: 19 },
  focus: { x: 0, y: 4, z: 16 },
  stamina: 1,
  prompt: null, dialogue: null, toast: null, waypoint: null,
  discovered: new Set(['village']),
  titleButton: null,
  stepTimer: 0, birdTimer: 6, deerToastAt: -99, smokeTimer: 0,
};
S.player.y = heightAt(S.player.x, S.player.z);
S.questTarget = questTarget(S.quest);

function toast(text) {
  S.toast = { text, life: 3.2 };
  statusEl.textContent = text;
}
function burst(x, y, z, color, n = 22, speed = 3.2) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    S.particles.push({
      x, y, z,
      vx: Math.cos(a) * speed * Math.random(),
      vy: 1.6 + Math.random() * 3,
      vz: Math.sin(a) * speed * Math.random(),
      life: 0.9 + Math.random() * 0.7, size: 0.8, color, kind: 'spark',
    });
  }
}
function dust(x, z, n = 8, color = '#d9c8a8') {
  for (let i = 0; i < n; i++) {
    S.particles.push({
      x: x + (Math.random() - 0.5) * 1.4, z: z + (Math.random() - 0.5) * 1.4,
      y: heightAt(x, z) + 0.4,
      vx: (Math.random() - 0.5) * 1.6, vy: 0.7 + Math.random(),
      vz: (Math.random() - 0.5) * 1.6,
      life: 0.7, size: 1.1, color, kind: 'dust',
    });
  }
}

function resetGame() {
  S.quest = newQuestState();
  S.questTarget = questTarget(S.quest);
  S.shards = SHARDS.map((s) => ({ ...s }));
  S.shardsTaken = 0;
  S.player = { x: 2, z: 30, y: 0, vy: 0, yaw: Math.PI, walk: 0, moving: false, grounded: true };
  S.player.y = heightAt(2, 30);
  S.cart = { x: 7.5, z: 26, yaw: -0.4, wheel: 0, speed: 0 };
  S.riding = false;
  S.carrying = false;
  S.beaconLit = false;
  S.timeOfDay = 0.44;
  S.elapsed = 0;
  S.weather = 'clear';
  setRain(false);
  S.discovered = new Set(['village']);
  S.dialogue = null;
  S.waypoint = null;
  S.camera = { yaw: 0.15, pitch: 0.34, dist: 19 };
}

// --- input ------------------------------------------------------------------
const input = makeInput(canvas, {
  onAnyKey: () => initAudio(),
  onPointerDown: () => initAudio(),
  onDrag: (dx, dy) => {
    S.camera.yaw -= dx * 0.0052;
    S.camera.pitch = Math.max(0.06, Math.min(1.05, S.camera.pitch + dy * 0.004));
  },
  onZoom: (dir) => {
    S.camera.dist = Math.max(9, Math.min(34, S.camera.dist + dir * 2.4));
  },
  onClick: (e) => {
    if (S.mode === 'title') {
      const b = S.titleButton;
      if (b && e.clientX >= b.x && e.clientX <= b.x + b.w && e.clientY >= b.y && e.clientY <= b.y + b.h) {
        startGame();
      }
      return;
    }
    if (S.mode !== 'play') return;
    const hit = groundHit(e.clientX, e.clientY);
    if (hit) {
      S.waypoint = hit;
      sfx.waypoint();
      toast('⚑ Waypoint set — follow the flag');
    }
  },
});

function groundHit(sx, sy) {
  const cam = S.camera;
  const fwd = [Math.sin(cam.yaw) * Math.cos(cam.pitch), -Math.sin(cam.pitch), -Math.cos(cam.yaw) * Math.cos(cam.pitch)];
  const right = [Math.cos(cam.yaw), 0, Math.sin(cam.yaw)];
  const up = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
  const eye = [S.focus.x - fwd[0] * cam.dist, S.focus.y - fwd[1] * cam.dist + 1.6, S.focus.z - fwd[2] * cam.dist];
  const focal = H * 0.95;
  const nx = (sx - W / 2) / focal, ny = (H / 2 - sy) / focal;
  const dir = [0, 1, 2].map((i) => fwd[i] + right[i] * nx + up[i] * ny);
  for (let d = 2; d < 220; d += 1.6) {
    const x = eye[0] + dir[0] * d, y = eye[1] + dir[1] * d, z = eye[2] + dir[2] * d;
    if (Math.abs(x) > WORLD.half || Math.abs(z) > WORLD.half) return null;
    if (y <= heightAt(x, z) + 0.2) return { x, z };
  }
  return null;
}

function startGame() {
  initAudio();
  S.mode = 'play';
  S.timeOfDay = 0.44;
  S.camera = { yaw: 0.15, pitch: 0.34, dist: 19 };
  S.focus = { x: S.player.x, y: S.player.y + 2.2, z: S.player.z };
  toast('✉ Speak with Mara the Baker');
  sfx.discover();
}

// --- interaction --------------------------------------------------------------
function nearestInteractable() {
  const p = S.player;
  if (S.riding) return { kind: 'dismount', label: 'E — hop off the wind cart' };
  let best = null, bestD = 4.6;
  for (const npc of S.npcs) {
    const d = Math.hypot(npc.x - p.x, npc.z - p.z);
    if (d < bestD) { bestD = d; best = { kind: 'npc', npc, label: `E — talk to ${npc.name}` }; }
  }
  const cartD = Math.hypot(S.cart.x - p.x, S.cart.z - p.z);
  if (cartD < bestD) { bestD = cartD; best = { kind: 'cart', label: 'E — ride the wind cart' }; }
  for (const prop of S.props) {
    if (prop.kind !== 'signpost') continue;
    const d = Math.hypot(prop.x - p.x, prop.z - p.z);
    if (d < bestD) { bestD = d; best = { kind: 'signpost', prop, label: 'E — read the signpost' }; }
  }
  const beaconD = Math.hypot(-66 - p.x, -60 - p.z);
  if (beaconD < 5.2 && S.quest.phase === 'beacon') {
    best = { kind: 'beacon', label: 'E — light the Ember Beacon 🔥' };
  }
  return best;
}

function interact() {
  if (S.dialogue) { S.dialogue = null; return; }
  const hit = nearestInteractable();
  if (!hit) return;
  if (hit.kind === 'npc') {
    const event = talkTo(S.quest, hit.npc.id);
    S.dialogue = { speaker: event.speaker, line: event.line };
    S.questTarget = questTarget(S.quest);
    S.carrying = S.quest.phase === 'carry';
    if (event.kind === 'pickup') { sfx.talk(); toast(`✉ Picked up ${event.item}`); }
    else if (event.kind === 'deliver') {
      sfx.deliver();
      toast(`✉ Delivered! +${event.coins} 🪙`);
      burst(hit.npc.x, heightAt(hit.npc.x, hit.npc.z) + 3, hit.npc.z, '#ffd166', 30);
    } else sfx.talk();
    statusEl.textContent = `${event.speaker}: ${event.line}`;
  } else if (hit.kind === 'signpost') {
    S.dialogue = { speaker: '🪧 Signpost', line: hit.prop.label + '. Roads are faster than fields; the wind cart is faster still.' };
    sfx.talk();
  } else if (hit.kind === 'cart') {
    S.riding = true;
    S.player.x = S.cart.x; S.player.z = S.cart.z;
    sfx.mount();
    toast('🛞 Wind cart — roads and sails make you swift');
  } else if (hit.kind === 'dismount') {
    S.riding = false;
    const side = [Math.cos(S.cart.yaw), -Math.sin(S.cart.yaw)];
    S.player.x = S.cart.x + side[0] * 3;
    S.player.z = S.cart.z + side[1] * 3;
    S.player.y = heightAt(S.player.x, S.player.z);
    dust(S.player.x, S.player.z, 6);
    sfx.mount();
  } else if (hit.kind === 'beacon') {
    if (lightBeacon(S.quest)) {
      S.beaconLit = true;
      S.questTarget = null;
      S.carrying = false;
      sfx.beacon();
      burst(-66, heightAt(-66, -60) + 4, -60, '#ffb36b', 90, 6);
      burst(-66, heightAt(-66, -60) + 6, -60, '#ffd166', 60, 4);
      S.mode = 'win';
    }
  }
}

// --- movement -----------------------------------------------------------------
function collide(x, z, radius) {
  let nx = Math.max(-WORLD.half + 2, Math.min(WORLD.half - 2, x));
  let nz = Math.max(-WORLD.half + 2, Math.min(WORLD.half - 2, z));
  for (const p of S.props) {
    if (!p.r || p.kind === 'cart') continue;
    const dx = nx - p.x, dz = nz - p.z;
    if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue;   // cheap reject
    const d = Math.hypot(dx, dz);
    const min = p.r + radius;
    if (d > 0.001 && d < min) {
      nx = p.x + (dx / d) * min;
      nz = p.z + (dz / d) * min;
    }
  }
  return [nx, nz];
}

function updateMovement(dt) {
  const axes = input.axes();
  const p = S.player;
  const sprinting = input.sprinting() && S.stamina > 0.02 && axes.active;
  if (sprinting) S.stamina = Math.max(0, S.stamina - dt * 0.32);
  else S.stamina = Math.min(1, S.stamina + dt * 0.16);

  const fwdX = Math.sin(S.camera.yaw), fwdZ = -Math.cos(S.camera.yaw);
  const rightX = Math.cos(S.camera.yaw), rightZ = Math.sin(S.camera.yaw);
  const wishX = fwdX * axes.f + rightX * axes.r;
  const wishZ = fwdZ * axes.f + rightZ * axes.r;

  if (S.riding) {
    const cart = S.cart;
    const targetSpeed = axes.active ? (sprinting ? 27 : 19) : 0;
    cart.speed += (targetSpeed - cart.speed) * Math.min(1, dt * 1.8);
    if (axes.active) {
      const targetYaw = Math.atan2(wishX, wishZ);
      let dy = targetYaw - cart.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      cart.yaw += dy * Math.min(1, dt * 2.6);
    }
    const roadBonus = onRoad(cart.x, cart.z) ? 1.18 : 0.82;
    const uphill = Math.max(0.55, 1 - slopeAt(cart.x, cart.z) * 0.35);
    const vx = Math.sin(cart.yaw) * cart.speed * roadBonus * uphill;
    const vz = Math.cos(cart.yaw) * cart.speed * roadBonus * uphill;
    const [nx, nz] = collide(cart.x + vx * dt, cart.z + vz * dt, 1.5);
    cart.x = nx; cart.z = nz;
    cart.wheel += cart.speed * dt * 0.95;
    p.x = cart.x; p.z = cart.z;
    p.yaw = cart.yaw;
    p.moving = cart.speed > 1;
    p.y = heightAt(p.x, p.z) + 1.15;
    if (cart.speed > 6 && Math.random() < dt * 22) {
      dust(cart.x - Math.sin(cart.yaw) * 2, cart.z - Math.cos(cart.yaw) * 2, 1);
    }
  } else {
    p.moving = axes.active;
    if (axes.active) {
      // Turn smoothly toward the wish direction: movement has weight.
      const targetYaw = Math.atan2(wishX, wishZ);
      let dy = targetYaw - p.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      p.yaw += dy * Math.min(1, dt * 11);
      const groundY = heightAt(p.x, p.z);
      const inWater = groundY < WORLD.waterY;
      const slope = Math.abs(heightAt(p.x + wishX * 2, p.z + wishZ * 2) - groundY);
      let speed = sprinting ? 13.5 : 8.2;
      if (onRoad(p.x, p.z)) speed *= 1.22;
      if (inWater) speed *= 0.45;
      if (slope > 1.6) speed *= 0.62;
      const [nx, nz] = collide(p.x + wishX * speed * dt, p.z + wishZ * speed * dt, 0.65);
      p.x = nx; p.z = nz;
      p.walk += dt * (sprinting ? 13 : 10);
      if (inWater && Math.random() < dt * 5) sfx.splash();
      if (sprinting && p.grounded && Math.random() < dt * 9) dust(p.x, p.z, 1);
    }
    if (input.consume(' ') && p.grounded) {
      p.vy = 8.6;
      p.grounded = false;
      sfx.jump();
    }
    const groundY = heightAt(p.x, p.z);
    if (!p.grounded) {
      p.vy -= 24 * dt;
      p.y += p.vy * dt;
      if (p.y <= groundY) {
        p.y = groundY; p.vy = 0; p.grounded = true;
        dust(p.x, p.z, 7);
        sfx.land();
      }
    } else {
      p.y = groundY;
    }
  }

  S.stepTimer -= dt;
  if (p.moving && S.stepTimer <= 0) {
    sfx.step(S.riding);
    S.stepTimer = S.riding ? 0.34 : 0.3;
  }

  for (const sh of S.shards) {
    if (sh.taken) continue;
    if (Math.hypot(sh.x - p.x, sh.z - p.z) < 2.6) {
      sh.taken = true;
      S.shardsTaken += 1;
      S.quest.coins += 8;
      sfx.shard(S.shardsTaken);
      toast(`✦ Star shard ${S.shardsTaken}/${S.shards.length} — ${sh.hint}  +8 🪙`);
      burst(sh.x, sh.y + 2.4, sh.z, '#ffe27a', 34, 4);
    }
  }
  for (const lm of LANDMARKS) {
    if (!S.discovered.has(lm.id) && Math.hypot(lm.x - p.x, lm.z - p.z) < 23) {
      S.discovered.add(lm.id);
      sfx.discover();
      toast(`${lm.icon} ${lm.name} — ${lm.blurb}`);
    }
  }
  if (S.waypoint && Math.hypot(S.waypoint.x - p.x, S.waypoint.z - p.z) < 3) {
    S.waypoint = null;
    sfx.waypoint();
    toast('⚑ Waypoint reached');
  }
}

// Chimney smoke: a few houses breathe soft puffs into the morning.
function updateSmoke(dt) {
  S.smokeTimer -= dt;
  if (S.smokeTimer > 0 || S.particles.length > 240) return;
  S.smokeTimer = 0.5;
  const houses = S.props.filter((p) => p.kind === 'house' || p.kind === 'hall');
  const h = houses[Math.floor(Math.random() * houses.length)];
  if (!h || Math.hypot(h.x - S.player.x, h.z - S.player.z) > 90) return;
  S.particles.push({
    x: h.x + 1.2, z: h.z, y: h.y + 6 * h.s,
    vx: 0.35, vy: 0.85, vz: 0.1,
    life: 2.6, size: 1.5, color: 'rgba(240,240,245,0.55)', kind: 'smoke',
  });
}

// --- screenshot staging ---------------------------------------------------------
// ?shot=cover|map|cart|beacon poses the real game for its screenshots:
// same renderer, same HUD, a chosen viewpoint and moment. Deterministic.
function applyShot(name) {
  S.mode = 'play';
  S.t = 12.5;
  S.discovered = new Set(LANDMARKS.map((l) => l.id));
  if (name === 'cover') {
    // Courier centre-frame with the wind cart foreground-right, looking
    // north-west up the harbor road so Lantern Village sits centred
    // behind them and the snow peak rises over its left shoulder.
    // Yaw -0.38 aims the camera axis almost exactly at the village
    // (0, 16) from this spot; the slightly longer, higher camera keeps
    // both figures clear of the quest card. buildProps() keeps tall
    // scatter out of this sightline (see the cover clearing there), so
    // no roadside pine can fill the centre of the frame.
    S.player.x = 14; S.player.z = 52; S.player.yaw = -0.5;
    S.player.y = heightAt(14, 52);
    S.cart.x = 19; S.cart.z = 56; S.cart.yaw = 0.85;
    S.camera = { yaw: -0.38, pitch: 0.3, dist: 20 };
    S.timeOfDay = 0.45;
    S.quest.step = 0; S.quest.phase = 'carry'; S.carrying = true;
    S.quest.coins = 24; S.shardsTaken = 2;
    S.shards[0].taken = true; S.shards[6].taken = true;
  } else if (name === 'map') {
    S.player.x = 2; S.player.z = 26; S.player.yaw = Math.PI;
    S.player.y = heightAt(2, 26);
    S.camera = { yaw: 0.15, pitch: 0.34, dist: 19 };
    S.timeOfDay = 0.5;
    S.quest.step = 0; S.quest.phase = 'carry'; S.carrying = true;
    S.mode = 'map';
  } else if (name === 'cart') {
    // Riding the wind cart up the Sunfield road; camera lifted and pulled
    // back so no single pine fills the frame, windmill on the horizon.
    S.cart.x = 31; S.cart.z = -30; S.cart.yaw = Math.atan2(0.45, -0.89);
    S.cart.wheel = 2.2; S.cart.speed = 16;
    S.player.x = 31; S.player.z = -30; S.player.yaw = S.cart.yaw;
    S.riding = true;
    S.camera = { yaw: 0.5, pitch: 0.34, dist: 23 };
    S.timeOfDay = 0.6;
    S.quest.step = 1; S.quest.phase = 'carry'; S.carrying = true;
    S.quest.coins = 38; S.quest.deliveries = 1; S.shardsTaken = 4;
  } else if (name === 'beacon') {
    S.player.x = -61; S.player.z = -57; S.player.yaw = -1.9;
    S.player.y = heightAt(-61, -57);
    S.cart.x = -54; S.cart.z = -50; S.cart.yaw = 2.2;
    // Wider and a touch higher than the first build, so shrine, beacon
    // flame and courier share the frame instead of a grey slope.
    S.camera = { yaw: -1.62, pitch: 0.24, dist: 25 };
    S.shotFocus = { x: -64.5, y: heightAt(-64.5, -59) + 2.6, z: -59 };
    S.timeOfDay = 0.815;
    S.quest.phase = 'done'; S.quest.deliveries = 5; S.quest.coins = 132;
    S.beaconLit = true;
    S.shardsTaken = 9;
    toast('🔥 The Ember Beacon is lit!');
    for (let i = 0; i < 42; i++) {
      const x = -63 + (Math.sin(i * 12.9) * 16), z = -56 + (Math.cos(i * 7.7) * 16);
      S.particles.push({
        x, z, y: heightAt(x, z) + 1 + (i % 5) * 0.7,
        vx: 0, vy: 0.1, vz: 0, life: 3, size: 0.7, color: '#ffe98a', kind: 'firefly', seed: i,
      });
    }
  }
  S.questTarget = questTarget(S.quest);
  S.focus = S.shotFocus || { x: S.player.x, y: S.player.y + 2.2, z: S.player.z };
}
const shotName = new URLSearchParams(location.search).get('shot');
if (shotName) applyShot(shotName);

// --- main loop ------------------------------------------------------------------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000);
  const rawMs = now - last;
  last = now;
  if (!shotName && rawMs > 0 && rawMs < 250) {
    frameEma = frameEma * 0.94 + rawMs * 0.06;
    if (++framesSinceAdjust > 80) {
      framesSinceAdjust = 0;
      if (frameEma > 26 && renderScale > 0.62) { renderScale = Math.max(0.62, renderScale - 0.13); resize(); }
      else if (frameEma < 13.5 && renderScale < 1) { renderScale = Math.min(1, renderScale + 0.09); resize(); }
    }
  }
  if (shotName) dt = 0;                    // frozen moment for screenshots
  S.t += dt;

  if (input.consume('enter')) {
    if (S.mode === 'title') startGame();
    else if (S.mode === 'win') S.mode = 'play';
  }
  if (input.consume('m')) {
    if (S.mode === 'play') S.mode = 'map';
    else if (S.mode === 'map') S.mode = 'play';
  }
  if (input.consume('p') || input.consume('escape')) {
    if (S.mode === 'play') S.mode = 'pause';
    else if (S.mode === 'pause' || S.mode === 'map') S.mode = 'play';
  }
  if (input.consume('r') && (S.mode === 'play' || S.mode === 'pause' || S.mode === 'win')) {
    resetGame();
    S.mode = 'play';
    toast('✉ A new route begins — speak with Mara');
  }
  if (input.consume('n')) toast(toggleMute() ? '🔇 Sound off' : '🔊 Sound on');
  if (input.consume('e') && S.mode === 'play') interact();

  const playing = S.mode === 'play';
  if (playing) {
    S.elapsed += dt;
    updateMovement(dt);
    S.timeOfDay = (S.timeOfDay + dt / 420) % 1;      // seven-minute day
    S.weatherTimer -= dt;
    if (S.weatherTimer <= 0) {
      S.weather = S.weather === 'rain' ? 'clear' : (Math.random() < 0.4 ? 'rain' : 'clear');
      S.weatherTimer = S.weather === 'rain' ? 38 : 130 + Math.random() * 90;
      setRain(S.weather === 'rain');
      if (S.weather === 'rain') toast('🌧 A shower sweeps the vale');
    }
    // Occasional birdsong on clear days.
    S.birdTimer -= dt;
    if (S.birdTimer <= 0) {
      S.birdTimer = 7 + Math.random() * 11;
      if (S.weather === 'clear' && S.timeOfDay > 0.3 && S.timeOfDay < 0.8) sfx.birdsong();
    }
    const hit = S.dialogue || shotName ? null : nearestInteractable();
    S.prompt = hit ? hit.label : null;
  } else {
    S.prompt = null;
  }

  if (dt > 0) {
    updateNpcs(S.npcs, dt, S.t, S.questTarget?.id, S.player);
    const fled = updateDeer(S.deer, dt, S.player);
    if (fled > 0 && S.mode === 'play' && S.t - S.deerToastAt > 25) {
      S.deerToastAt = S.t;
      sfx.deerBolt();
      toast('🦌 The deer bolt!');
    }
    updateBirds(S.birds, dt, S.t);
    const night = S.timeOfDay > 0.84 || S.timeOfDay < 0.27;
    if (night && S.mode === 'play') spawnFireflies(S.particles, S.player, dt);
    if (!night) updateSmoke(dt);
    for (const pt of S.particles) {
      pt.life -= dt;
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
      if (pt.kind === 'spark') pt.vy -= 5.5 * dt;
      if (pt.kind === 'smoke') { pt.size += dt * 0.9; pt.vy *= (1 - dt * 0.3); }
      if (pt.kind === 'firefly') {
        pt.x += Math.sin(S.t * 2.4 + pt.z) * dt * 0.9;
        pt.y += Math.cos(S.t * 3.1 + pt.x) * dt * 0.5;
      }
    }
    S.particles = S.particles.filter((pt) => pt.life > 0);
    if (S.toast) S.toast.life -= dt;
  }

  if (S.mode === 'title') {
    S.camera.yaw = 0.55 + Math.sin(S.t * 0.07) * 0.85;
    S.camera.pitch = 0.36;
    S.camera.dist = 46;
    S.focus = { x: 0, y: heightAt(0, 16) + 3, z: 16 };
    S.timeOfDay = 0.72 + Math.sin(S.t * 0.05) * 0.05;   // golden hour
  } else if (!shotName) {
    // Lead the focus toward where the courier is heading, more when
    // riding fast, so landmarks ahead stay framed.
    const lead = S.riding ? Math.min(7, S.cart.speed * 0.32) : (S.player.moving ? 2.2 : 0);
    const target = {
      x: S.player.x + Math.sin(S.player.yaw) * lead,
      y: (S.riding ? heightAt(S.cart.x, S.cart.z) + 2.6 : S.player.y + 2.2),
      z: S.player.z + Math.cos(S.player.yaw) * lead,
    };
    const k = Math.min(1, dt * 7 + 0.001);
    S.focus.x += (target.x - S.focus.x) * k;
    S.focus.y += (target.y - S.focus.y) * k;
    S.focus.z += (target.z - S.focus.z) * k;
    const camGround = heightAt(
      S.focus.x - Math.sin(S.camera.yaw) * S.camera.dist,
      S.focus.z + Math.cos(S.camera.yaw) * S.camera.dist);
    if (S.focus.y + Math.sin(S.camera.pitch) * S.camera.dist < camGround + 2.2) {
      S.focus.y = camGround + 2.2 - Math.sin(S.camera.pitch) * S.camera.dist;
    }
  }

  renderWorld(ctx, W, H, S);
  if (S.mode === 'title') drawTitle(ctx, W, H, S);
  else if (S.mode === 'map') drawBigMap(ctx, W, H, S);
  else {
    drawHud(ctx, W, H, S);
    if (S.mode === 'pause') drawPause(ctx, W, H, S);
    if (S.mode === 'win') drawWin(ctx, W, H, S);
  }
  input.endFrame();
}
requestAnimationFrame(frame);
