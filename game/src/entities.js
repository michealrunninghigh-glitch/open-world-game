// entities.js — the vale's living things. Villagers stroll a small
// patrol around their home spot, pause to chat, and wave when the
// courier (or their own parcel) comes near. Deer graze in Pinewood and
// the meadows, lift their heads as you approach, and bolt if you rush
// them. Birds wheel in loose flocks over the lake and fields, banking
// into their turns. Fireflies drift up around the courier after dark.
// Everything is plain data + update functions; render.js draws it.

import { heightAt, seededRandom } from './world.js';
import { PEOPLE } from './quests.js';

// --- villagers -----------------------------------------------------------
// Each NPC keeps a home anchor (their quest spot), wanders to nearby
// points of interest, idles, then wanders again. The quest target stays
// closer to home and waves, so the person you need is easy to spot.
export function makeNpcs() {
  const rand = seededRandom(7411);
  return PEOPLE.map((p, i) => ({
    id: p.id,
    name: p.name,
    role: p.role,
    place: p.place,
    cloak: p.cloak,
    hat: p.hat,
    homeX: p.x,
    homeZ: p.z,
    x: p.x,
    z: p.z,
    yaw: rand() * Math.PI * 2,
    walk: rand() * 6,
    moving: false,
    wave: 0,
    state: 'idle',
    timer: 1 + rand() * 3,
    tx: p.x,
    tz: p.z,
    seed: i * 1.618 + 0.37,
  }));
}

function turnToward(npc, targetYaw, dt, rate = 3.2) {
  let diff = targetYaw - npc.yaw;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  npc.yaw += diff * Math.min(1, dt * rate);
  return Math.abs(diff);
}

export function updateNpcs(npcs, dt, t, questTargetId, player = null) {
  for (const npc of npcs) {
    const isTarget = npc.id === questTargetId;
    const playerDist = player
      ? Math.hypot(player.x - npc.x, player.z - npc.z)
      : Infinity;

    // Wave at the courier when close, or while they hold your parcel.
    const wantsWave = playerDist < 9 || (isTarget && playerDist < 26);
    npc.wave += ((wantsWave ? 1 : 0) - npc.wave) * Math.min(1, dt * 5);

    // Stand and face the courier for a chat instead of wandering off.
    if (playerDist < 4.2) {
      npc.moving = false;
      turnToward(npc, Math.atan2(player.x - npc.x, player.z - npc.z), dt, 4.5);
      continue;
    }

    npc.timer -= dt;
    if (npc.state === 'idle') {
      npc.moving = false;
      // Idle sway: look around the green, the dock, the fields.
      npc.yaw += Math.sin(t * 0.35 + npc.seed * 7) * dt * 0.22;
      if (npc.timer <= 0) {
        const radius = isTarget ? 3.2 : 7.5;
        const a = Math.random() * Math.PI * 2;
        const r = radius * (0.35 + Math.random() * 0.65);
        npc.tx = npc.homeX + Math.sin(a) * r;
        npc.tz = npc.homeZ + Math.cos(a) * r;
        npc.state = 'walk';
      }
    } else {
      const dx = npc.tx - npc.x;
      const dz = npc.tz - npc.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.35) {
        npc.state = 'idle';
        npc.timer = 2.2 + Math.random() * 4.5;
        npc.moving = false;
      } else {
        const heading = Math.atan2(dx, dz);
        const off = turnToward(npc, heading, dt);
        const speed = 1.55 * Math.max(0.25, 1 - off / Math.PI);
        npc.x += Math.sin(npc.yaw) * speed * dt;
        npc.z += Math.cos(npc.yaw) * speed * dt;
        npc.walk += dt * speed * 3.4;
        npc.moving = true;
      }
    }
  }
}

// --- deer ------------------------------------------------------------------
// A small herd with a graze → alert → flee state machine. Alertness is
// a 0..1 value the renderer uses for ear lift and head height, so the
// player can read how close they are to spooking the herd.
const DEER_GROUNDS = [
  [-70, 34], [-62, 18], [-88, 8],          // Pinewood edge
  [26, -44], [58, -30],                    // Sunfield meadows
  [-30, -18], [12, 66],                    // west meadow, south pasture
  [78, 6],                                 // east shore grass
];

export function makeDeer() {
  const rand = seededRandom(90210);
  const deer = [];
  for (const [gx, gz] of DEER_GROUNDS) {
    const count = 2 + Math.floor(rand() * 2);
    for (let i = 0; i < count; i++) {
      deer.push({
        x: gx + (rand() - 0.5) * 14,
        z: gz + (rand() - 0.5) * 14,
        homeX: gx,
        homeZ: gz,
        yaw: rand() * Math.PI * 2,
        state: 'graze',
        alert: 0,
        timer: rand() * 5,
        tx: gx,
        tz: gz,
        seed: rand() * 20,
        speed: 0,
      });
    }
  }
  return deer;
}

// Returns how many deer bolted this frame (for the toast + hoofbeats).
export function updateDeer(deer, dt, player) {
  let bolted = 0;
  for (const d of deer) {
    const dx = d.x - player.x;
    const dz = d.z - player.z;
    const dist = Math.hypot(dx, dz);

    if (d.state === 'flee') {
      d.timer -= dt;
      d.speed = Math.min(11.5, d.speed + dt * 16);
      // Steer away from the player, curving back toward home ground.
      const away = Math.atan2(dx, dz);
      const home = Math.atan2(d.homeX - d.x, d.homeZ - d.z);
      let diff = away - d.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      d.yaw += diff * Math.min(1, dt * 2.6);
      if (d.timer < 1.2) {
        let hd = home - d.yaw;
        while (hd > Math.PI) hd -= Math.PI * 2;
        while (hd < -Math.PI) hd += Math.PI * 2;
        d.yaw += hd * Math.min(1, dt * 1.4);
      }
      d.x += Math.sin(d.yaw) * d.speed * dt;
      d.z += Math.cos(d.yaw) * d.speed * dt;
      d.alert = Math.max(0, d.alert - dt * 0.5);
      if (d.timer <= 0 && dist > 20) {
        d.state = 'graze';
        d.speed = 0;
        d.timer = 2 + Math.random() * 4;
      }
      continue;
    }

    // Alertness rises as the courier closes in; a fast approach (or
    // arriving by cart) spooks them from further away.
    const spookRange = 13;
    if (dist < spookRange) {
      d.alert = Math.min(1, d.alert + dt * (1.6 - dist / spookRange));
      d.state = 'alert';
      d.yaw += (Math.atan2(player.x - d.x, player.z - d.z) - d.yaw) * Math.min(1, dt * 3);
    } else {
      d.alert = Math.max(0, d.alert - dt * 0.45);
      if (d.alert < 0.25) d.state = 'graze';
    }
    if (dist < 6.5 || d.alert >= 1) {
      d.state = 'flee';
      d.timer = 2.6 + Math.random() * 1.6;
      d.yaw = Math.atan2(dx, dz) + (Math.random() - 0.5) * 0.7;
      bolted++;
      continue;
    }

    // Grazing drift: amble a few steps, dip the head, amble again.
    d.timer -= dt;
    if (d.state === 'graze') {
      if (d.timer <= 0) {
        const a = Math.random() * Math.PI * 2;
        d.tx = d.homeX + Math.sin(a) * 11;
        d.tz = d.homeZ + Math.cos(a) * 11;
        d.timer = 3.5 + Math.random() * 5;
      }
      const gx = d.tx - d.x;
      const gz = d.tz - d.z;
      const gd = Math.hypot(gx, gz);
      if (gd > 0.6) {
        const heading = Math.atan2(gx, gz);
        let diff = heading - d.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        d.yaw += diff * Math.min(1, dt * 1.8);
        d.x += Math.sin(d.yaw) * 0.85 * dt;
        d.z += Math.cos(d.yaw) * 0.85 * dt;
      }
    }
  }
  return bolted;
}

// --- birds -----------------------------------------------------------------
// Three loose flocks, each circling a thermal over lake, farm and bay.
// A bird's bank follows its turn rate so wings tilt into the circle.
const FLOCKS = [
  { cx: 58, cz: 46, r: 26, h: 34, n: 7 },     // Mirror Lake
  { cx: 40, cz: -58, r: 30, h: 38, n: 6 },    // Sunfield
  { cx: -34, cz: 108, r: 34, h: 30, n: 5 },   // south bay
  { cx: -6, cz: -6, r: 44, h: 46, n: 5 },     // high over the vale
];

export function makeBirds() {
  const rand = seededRandom(5150);
  const birds = [];
  for (const flock of FLOCKS) {
    for (let i = 0; i < flock.n; i++) {
      birds.push({
        cx: flock.cx + (rand() - 0.5) * 10,
        cz: flock.cz + (rand() - 0.5) * 10,
        r: flock.r * (0.75 + rand() * 0.5),
        h: flock.h + (rand() - 0.5) * 8,
        angle: rand() * Math.PI * 2,
        speed: (0.11 + rand() * 0.07) * (rand() < 0.5 ? 1 : -1),
        x: flock.cx,
        y: flock.h,
        z: flock.cz,
        bank: 0,
        seed: rand() * 20,
      });
    }
  }
  return birds;
}

export function updateBirds(birds, dt, t) {
  for (const b of birds) {
    b.angle += b.speed * dt;
    // The whole thermal drifts slowly, so flocks tour the vale.
    const driftX = Math.sin(t * 0.013 + b.seed) * 14;
    const driftZ = Math.cos(t * 0.011 + b.seed * 1.3) * 14;
    b.x = b.cx + driftX + Math.sin(b.angle) * b.r;
    b.z = b.cz + driftZ + Math.cos(b.angle) * b.r;
    b.y = b.h + Math.sin(t * 0.6 + b.seed * 3) * 2.4;
    b.bank = Math.max(-1, Math.min(1, b.speed * 4.5));
  }
}

// --- fireflies ---------------------------------------------------------------
// Spawned around the courier at night; the main loop integrates and
// fades them. Capped so a long night never floods the particle list.
export function spawnFireflies(particles, player, dt) {
  if (particles.length > 260) return;
  if (Math.random() > dt * 7) return;
  const a = Math.random() * Math.PI * 2;
  const r = 3 + Math.random() * 13;
  const x = player.x + Math.sin(a) * r;
  const z = player.z + Math.cos(a) * r;
  particles.push({
    x,
    z,
    y: heightAt(x, z) + 0.7 + Math.random() * 2.2,
    vx: (Math.random() - 0.5) * 0.5,
    vy: 0.12 + Math.random() * 0.25,
    vz: (Math.random() - 0.5) * 0.5,
    life: 2.6 + Math.random() * 2.4,
    size: 0.55 + Math.random() * 0.4,
    color: '#ffe98a',
    kind: 'firefly',
    seed: Math.random() * 20,
  });
}
