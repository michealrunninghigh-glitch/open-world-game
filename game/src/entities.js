// entities.js — the living vale: villagers going about their day, deer
// that graze, lift their heads and bolt, birds wheeling in loose skeins
// over the lake, and fireflies that come out when the lanterns do.

import { heightAt, seededRandom } from './world.js';
import { PEOPLE } from './quests.js';

// Villagers wander a small circuit around their home spot, pausing to
// look around; the quest giver/receiver stands still and turns to face
// the courier, so they are easy to find and feel aware of you.
export function makeNpcs() {
  return PEOPLE.map((p, i) => ({
    ...p,
    homeX: p.x, homeZ: p.z,
    yaw: i * 1.1, walk: i * 2.3, moving: false,
    tx: p.x, tz: p.z, wait: i * 1.7, seed: i * 13.7, wave: 0,
  }));
}

function turnToward(npc, targetYaw, dt, rate = 4) {
  let dy = targetYaw - npc.yaw;
  while (dy > Math.PI) dy -= Math.PI * 2;
  while (dy < -Math.PI) dy += Math.PI * 2;
  npc.yaw += dy * Math.min(1, dt * rate);
}

export function updateNpcs(npcs, dt, t, questTargetId, player = null) {
  for (const npc of npcs) {
    const isTarget = npc.id === questTargetId;
    if (isTarget) {
      npc.moving = false;
      if (player) {
        const d = Math.hypot(player.x - npc.x, player.z - npc.z);
        if (d < 22) turnToward(npc, Math.atan2(player.x - npc.x, player.z - npc.z), dt);
        npc.wave = d < 9 ? Math.min(1, npc.wave + dt * 3) : Math.max(0, npc.wave - dt * 2);
      }
      continue;
    }
    npc.wave = Math.max(0, npc.wave - dt * 2);
    npc.wait -= dt;
    const dx = npc.tx - npc.x, dz = npc.tz - npc.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.6) {
      npc.moving = false;
      // Idle look-around: slow head-turns toward home, then away.
      turnToward(npc, Math.sin(t * 0.4 + npc.seed) * 1.6 + npc.seed, dt, 1.2);
      if (npc.wait <= 0) {
        const a = Math.sin(t * 0.37 + npc.seed) * 6.28;
        const r = 3 + (Math.sin(t * 0.21 + npc.seed * 2) * 0.5 + 0.5) * 6;
        npc.tx = npc.homeX + Math.cos(a) * r;
        npc.tz = npc.homeZ + Math.sin(a) * r;
        if (heightAt(npc.tx, npc.tz) < 0.6) { npc.tx = npc.homeX; npc.tz = npc.homeZ; }
        npc.wait = 2.5 + (Math.sin(npc.seed + t) * 0.5 + 0.5) * 4;
      }
    } else {
      npc.moving = true;
      turnToward(npc, Math.atan2(dx, dz), dt, 6);
      const speed = 1.7;
      npc.x += (dx / dist) * speed * dt;
      npc.z += (dz / dist) * speed * dt;
      npc.walk += dt * 7.5;
    }
  }
}

// Deer herds in Pinewood, Sunfield, the eastern meadow and the west vale.
// States: graze (head down), alert (head up, watching you), amble, flee.
export function makeDeer() {
  const rnd = seededRandom(777);
  const herds = [[-70, 44], [30, -44], [86, 8], [-38, -22]];
  const deer = [];
  for (const [hx, hz] of herds) {
    for (let i = 0; i < 4; i++) {
      deer.push({
        x: hx + (rnd() - 0.5) * 16, z: hz + (rnd() - 0.5) * 16,
        homeX: hx, homeZ: hz,
        yaw: rnd() * 6.28, state: 'graze', seed: rnd() * 20,
        tx: hx, tz: hz, timer: rnd() * 6, alert: 0,
      });
    }
  }
  return deer;
}

export function updateDeer(deer, dt, player) {
  let fled = 0;
  for (const d of deer) {
    const dx = d.x - player.x, dz = d.z - player.z;
    const dist = Math.hypot(dx, dz);
    d.timer -= dt;
    // Awareness ring: inside 24 m heads come up; inside 13 m they bolt.
    d.alert = dist < 24 ? Math.min(1, d.alert + dt * 2.2) : Math.max(0, d.alert - dt * 0.8);
    if (dist < 13 && d.state !== 'flee') {
      d.state = 'flee';
      d.timer = 2.6;
      d.tx = d.x + (dx / (dist || 1)) * 34;
      d.tz = d.z + (dz / (dist || 1)) * 34;
      fled++;
    }
    if (d.state === 'flee') {
      const tx = d.tx - d.x, tz = d.tz - d.z;
      const td = Math.hypot(tx, tz) || 1;
      d.yaw = Math.atan2(tx, tz);
      d.x += (tx / td) * 11.5 * dt;
      d.z += (tz / td) * 11.5 * dt;
      if (d.timer <= 0 || td < 2) { d.state = 'graze'; d.timer = 4 + Math.random() * 5; }
    } else if (d.alert > 0.65 && dist < 24) {
      d.state = 'alert';
      d.yaw = Math.atan2(player.x - d.x, player.z - d.z);   // watch the courier
    } else if (d.timer <= 0) {
      // Amble toward a fresh patch, biased back toward the herd's home.
      d.tx = d.x + (Math.random() - 0.5) * 22 + (d.homeX - d.x) * 0.25;
      d.tz = d.z + (Math.random() - 0.5) * 22 + (d.homeZ - d.z) * 0.25;
      d.timer = 5 + Math.random() * 6;
      d.state = 'amble';
    } else if (d.state === 'amble') {
      const tx = d.tx - d.x, tz = d.tz - d.z;
      const td = Math.hypot(tx, tz);
      if (td < 0.8) d.state = 'graze';
      else {
        d.yaw = Math.atan2(tx, tz);
        d.x += (tx / td) * 2.1 * dt;
        d.z += (tz / td) * 2.1 * dt;
      }
    } else if (d.state === 'alert') {
      d.state = 'graze';
    }
    d.x = Math.max(-124, Math.min(124, d.x));
    d.z = Math.max(-124, Math.min(124, d.z));
    if (heightAt(d.x, d.z) < 0.6) { d.x -= dx * dt; d.z -= dz * dt; }
  }
  return fled;   // main.js uses this for a soft "deer bolt!" cue
}

// Birds circle thermals over the lake, farm, village and harbour, each
// skein offset so the flock reads as a loose spiral, not a ring.
export function makeBirds() {
  const rnd = seededRandom(4242);
  const birds = [];
  const thermals = [[74, 38], [46, -66], [0, 16], [28, 100]];
  for (const [cx, cz] of thermals) {
    for (let i = 0; i < 6; i++) {
      birds.push({
        cx, cz, r: 12 + rnd() * 22, a: rnd() * 6.28,
        speed: 0.12 + rnd() * 0.12, h: 26 + rnd() * 16,
        x: cx, y: 30, z: cz, seed: rnd() * 20, bank: 0,
      });
    }
  }
  return birds;
}

export function updateBirds(birds, dt, t) {
  for (const b of birds) {
    b.a += b.speed * dt;
    const wobble = Math.sin(t * 0.5 + b.seed) * 2.2;
    b.x = b.cx + Math.cos(b.a) * (b.r + wobble);
    b.z = b.cz + Math.sin(b.a) * (b.r + wobble);
    b.y = b.h + Math.sin(t * 0.7 + b.seed) * 2.4;
    b.bank = Math.sin(b.a) * 0.4;   // renderer tilts wings into the turn
  }
}

// Fireflies drift near the player after dark, pulsing as they go;
// chimney smoke by day shares the same particle pool in main.js.
export function spawnFireflies(particles, player, dt) {
  if (Math.random() < dt * 7 && particles.length < 260) {
    const a = Math.random() * 6.28, r = 4 + Math.random() * 20;
    const x = player.x + Math.cos(a) * r, z = player.z + Math.sin(a) * r;
    particles.push({
      x, z, y: heightAt(x, z) + 0.8 + Math.random() * 2,
      vx: (Math.random() - 0.5) * 0.7, vy: Math.random() * 0.35,
      vz: (Math.random() - 0.5) * 0.7,
      life: 2.5 + Math.random() * 2.5, size: 0.55,
      color: '#ffe98a', kind: 'firefly', seed: Math.random() * 9,
    });
  }
}
