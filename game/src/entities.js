// entities.js — the living vale: villagers going about their day, deer
// that graze and bolt, birds wheeling over the lake, and fireflies that
// come out when the lanterns do.

import { heightAt, seededRandom } from './world.js';
import { PEOPLE } from './quests.js';

// Villagers wander a small circuit around their home spot, pausing to
// chat; the quest giver/receiver stand still so they are easy to find.
export function makeNpcs() {
  return PEOPLE.map((p, i) => ({
    ...p,
    homeX: p.x, homeZ: p.z,
    yaw: i * 1.1, walk: i * 2.3, moving: false,
    tx: p.x, tz: p.z, wait: i * 1.7, seed: i * 13.7,
  }));
}

export function updateNpcs(npcs, dt, t, questTargetId) {
  for (const npc of npcs) {
    const isTarget = npc.id === questTargetId;
    if (isTarget) { npc.moving = false; continue; }
    npc.wait -= dt;
    const dx = npc.tx - npc.x, dz = npc.tz - npc.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.6) {
      npc.moving = false;
      if (npc.wait <= 0) {
        const a = Math.sin(t * 0.37 + npc.seed) * 6.28;
        const r = 3 + (Math.sin(t * 0.21 + npc.seed * 2) * 0.5 + 0.5) * 6;
        npc.tx = npc.homeX + Math.cos(a) * r;
        npc.tz = npc.homeZ + Math.sin(a) * r;
        npc.wait = 2.5 + (Math.sin(npc.seed + t) * 0.5 + 0.5) * 4;
      }
    } else {
      npc.moving = true;
      npc.yaw = Math.atan2(dx, dz);
      const speed = 1.7;
      npc.x += (dx / dist) * speed * dt;
      npc.z += (dz / dist) * speed * dt;
      npc.walk += dt * 7.5;
    }
  }
}

// Deer herds in Pinewood, Sunfield and the eastern meadow.
export function makeDeer() {
  const rnd = seededRandom(777);
  const herds = [[-70, 44], [30, -44], [86, 8], [-38, -22]];
  const deer = [];
  for (const [hx, hz] of herds) {
    for (let i = 0; i < 4; i++) {
      deer.push({
        x: hx + (rnd() - 0.5) * 16, z: hz + (rnd() - 0.5) * 16,
        yaw: rnd() * 6.28, state: 'graze', seed: rnd() * 20,
        tx: hx, tz: hz, timer: rnd() * 6,
      });
    }
  }
  return deer;
}

export function updateDeer(deer, dt, player) {
  for (const d of deer) {
    const dx = d.x - player.x, dz = d.z - player.z;
    const dist = Math.hypot(dx, dz);
    d.timer -= dt;
    if (dist < 13 && d.state !== 'flee') {
      d.state = 'flee';
      d.timer = 2.6;
      d.tx = d.x + (dx / (dist || 1)) * 34;
      d.tz = d.z + (dz / (dist || 1)) * 34;
    }
    if (d.state === 'flee') {
      const tx = d.tx - d.x, tz = d.tz - d.z;
      const td = Math.hypot(tx, tz) || 1;
      d.yaw = Math.atan2(tx, tz);
      d.x += (tx / td) * 11.5 * dt;
      d.z += (tz / td) * 11.5 * dt;
      if (d.timer <= 0 || td < 2) { d.state = 'graze'; d.timer = 4 + Math.random() * 5; }
    } else if (d.timer <= 0) {
      // Amble to a fresh patch of grass.
      d.tx = d.x + (Math.random() - 0.5) * 22;
      d.tz = d.z + (Math.random() - 0.5) * 22;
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
    }
    d.x = Math.max(-124, Math.min(124, d.x));
    d.z = Math.max(-124, Math.min(124, d.z));
    if (heightAt(d.x, d.z) < 0.6) { d.x -= dx * dt; d.z -= dz * dt; }
  }
}

// Birds circle thermals over the lake, farm and harbour.
export function makeBirds() {
  const rnd = seededRandom(4242);
  const birds = [];
  const thermals = [[74, 38], [46, -66], [0, 16], [28, 100]];
  for (const [cx, cz] of thermals) {
    for (let i = 0; i < 6; i++) {
      birds.push({
        cx, cz, r: 12 + rnd() * 22, a: rnd() * 6.28,
        speed: 0.12 + rnd() * 0.12, h: 26 + rnd() * 16,
        x: cx, y: 30, z: cz, seed: rnd() * 20,
      });
    }
  }
  return birds;
}

export function updateBirds(birds, dt, t) {
  for (const b of birds) {
    b.a += b.speed * dt;
    b.x = b.cx + Math.cos(b.a) * b.r;
    b.z = b.cz + Math.sin(b.a) * b.r;
    b.y = b.h + Math.sin(t * 0.7 + b.seed) * 2.4;
  }
}

// Fireflies drift near the player after dark; chimney smoke by day is
// handled by the same particle pool in main.js.
export function spawnFireflies(particles, player, dt) {
  if (Math.random() < dt * 7 && particles.length < 260) {
    const a = Math.random() * 6.28, r = 4 + Math.random() * 20;
    const x = player.x + Math.cos(a) * r, z = player.z + Math.sin(a) * r;
    particles.push({
      x, z, y: heightAt(x, z) + 0.8 + Math.random() * 2,
      vx: (Math.random() - 0.5) * 0.7, vy: Math.random() * 0.35,
      vz: (Math.random() - 0.5) * 0.7,
      life: 2.5 + Math.random() * 2.5, size: 0.55,
      color: '#ffe98a', kind: 'firefly',
    });
  }
}
