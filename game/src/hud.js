// hud.js — everything drawn over the world: the quest card and compass
// that keep a courier oriented, a live minimap, coins / shards / clock,
// interaction prompts, dialogue, toasts, and the title, pause, map and
// win screens. Parchment panels, lantern-gold accents, Georgia type —
// the interface should feel like the courier's own route journal.

import { WORLD, LANDMARKS, ROAD, heightAt, terrainColor } from './world.js';
import { questText, courierRank, DELIVERIES } from './quests.js';

const INK = '#2c2114';
const PARCHMENT = 'rgba(252, 243, 218, 0.94)';
const PARCHMENT_EDGE = 'rgba(122, 84, 40, 0.85)';
const GOLD = '#e8a33d';
const SERIF = 'Georgia, "Times New Roman", serif';

function panel(ctx, x, y, w, h, radius = 14) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = PARCHMENT;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = PARCHMENT_EDGE;
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 4, w - 8, h - 8, Math.max(4, radius - 4));
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(122, 84, 40, 0.35)';
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = INK, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px ${SERIF}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

// Word-wrap into at most `maxLines` lines that fit `maxWidth`.
function wrap(ctx, str, maxWidth, maxLines = 3) {
  const words = String(str).split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) break;
    } else {
      line = trial;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

function clockLabel(timeOfDay) {
  const hours = (timeOfDay * 24 + 6) % 24;   // 0.25 ≈ sunrise in-world
  const hh = Math.floor(hours);
  const mm = Math.floor((hours - hh) * 60);
  const icon = timeOfDay > 0.84 || timeOfDay < 0.27 ? '☾'
    : timeOfDay < 0.36 || timeOfDay > 0.74 ? '🌅' : '☀';
  return `${icon} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function bearingTo(from, to) {
  return Math.atan2(to.x - from.x, to.z - from.z);
}

// Bearings here are atan2(dx, dz): south (+z) is 0, east (+x) is π/2,
// north (−z, camera yaw 0) is π. Screen offset for a bearing b while
// the camera faces yaw y is (π − y − b), wrapped to (−π, π].
const COMPASS_POINTS = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW'];

function screenRel(bearing, yaw) {
  let rel = Math.PI - yaw - bearing;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  return rel;
}

// --- quest card -------------------------------------------------------------
function drawQuestCard(ctx, W, S) {
  const q = questText(S.quest);
  const w = Math.min(372, W - 32);
  const x = 16;
  const y = 16;
  ctx.font = `700 17px ${SERIF}`;
  const bodyLines = wrap(ctx, q.body, w - 36, 2);
  const h = 96 + bodyLines.length * 21;
  panel(ctx, x, y, w, h);

  // Wax-seal delivery pips: filled for parcels already delivered.
  for (let i = 0; i < DELIVERIES.length; i++) {
    const px = x + 24 + i * 22;
    ctx.beginPath();
    ctx.arc(px, y + 24, 7, 0, Math.PI * 2);
    ctx.fillStyle = i < S.quest.deliveries ? GOLD : 'rgba(122,84,40,0.22)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = PARCHMENT_EDGE;
    ctx.stroke();
    if (i < S.quest.deliveries) text(ctx, '✓', px, y + 28, 10, '#fff8e6', 'center', 900);
  }
  text(ctx, q.title, x + w - 18, y + 30, 15, '#8a5a1e', 'right', 900);

  bodyLines.forEach((line, i) => {
    text(ctx, line, x + 18, y + 58 + i * 21, 17, INK, 'left', 700);
  });

  const footY = y + h - 14;
  if (S.questTarget) {
    const dist = Math.round(Math.hypot(
      S.questTarget.x - S.player.x, S.questTarget.z - S.player.z));
    text(ctx, `➤ ${q.place} · ${dist} m`, x + 18, footY, 14, '#7a4a16', 'left', 900);
  } else {
    text(ctx, `✦ ${q.place}`, x + 18, footY, 14, '#7a4a16', 'left', 900);
  }
  ctx.font = `italic 600 13px ${SERIF}`;
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(74, 54, 28, 0.85)';
  const hint = q.hint.length > 34 ? `${q.hint.slice(0, 33)}…` : q.hint;
  ctx.fillText(hint, x + w - 16, footY);
  return y + h;
}

// --- compass strip ------------------------------------------------------------
function drawCompass(ctx, W, S) {
  const w = Math.min(460, W - 480);
  if (w < 180) return;
  const x = (W - w) / 2;
  const y = 16;
  panel(ctx, x, y, w, 40, 20);
  const heading = S.camera.yaw;              // yaw 0 looks north (−z)
  const view = Math.PI * 0.9;                // radians shown across strip
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 6, y + 4, w - 12, 32, 16);
  ctx.clip();
  for (let i = 0; i < 32; i++) {
    const bearing = (i / 32) * Math.PI * 2;
    const rel = screenRel(bearing, heading);
    if (Math.abs(rel) > view / 2) continue;
    const px = x + w / 2 + (rel / view) * w;
    if (i % 4 === 0) {
      const label = COMPASS_POINTS[(i / 4) % 8];
      text(ctx, label, px, y + 27, label.length > 1 ? 13 : 16,
        label === 'N' ? '#b23a2e' : INK, 'center', 900);
    } else {
      ctx.fillStyle = 'rgba(74,54,28,0.55)';
      ctx.fillRect(px - 1, y + 15, 2, 10);
    }
  }
  // Quest marker rides the compass so the route is never lost.
  if (S.questTarget) {
    const rel = screenRel(bearingTo(S.player, S.questTarget), heading);
    const clamped = Math.max(-view / 2, Math.min(view / 2, rel));
    const px = x + w / 2 + (clamped / view) * w;
    ctx.beginPath();
    ctx.moveTo(px, y + 6);
    ctx.lineTo(px - 6, y + 16);
    ctx.lineTo(px + 6, y + 16);
    ctx.closePath();
    ctx.fillStyle = GOLD;
    ctx.fill();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y + 34);
  ctx.lineTo(x + w / 2 - 5, y + 44);
  ctx.lineTo(x + w / 2 + 5, y + 44);
  ctx.closePath();
  ctx.fillStyle = '#b23a2e';
  ctx.fill();
}

// --- minimap ------------------------------------------------------------------
function drawMinimap(ctx, W, S) {
  const size = 168;
  const x = W - size - 16;
  const y = 16;
  panel(ctx, x - 6, y - 6, size + 12, size + 12, 16);
  const scale = size / (WORLD.half * 2);
  const mx = (wx) => x + (wx + WORLD.half) * scale;
  const mz = (wz) => y + (wz + WORLD.half) * scale;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, 10);
  ctx.clip();
  // Terrain wash sampled from the same height field as the world.
  const cell = 7;
  for (let gx = 0; gx < size; gx += cell) {
    for (let gz = 0; gz < size; gz += cell) {
      const wx = (gx / scale) - WORLD.half;
      const wz = (gz / scale) - WORLD.half;
      ctx.fillStyle = terrainColor(wx, wz, heightAt(wx, wz));
      ctx.fillRect(x + gx, y + gz, cell + 1, cell + 1);
    }
  }
  // The road loop.
  ctx.beginPath();
  ROAD.forEach(([rx, rz], i) => {
    if (i === 0) ctx.moveTo(mx(rx), mz(rz));
    else ctx.lineTo(mx(rx), mz(rz));
  });
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = 'rgba(240, 220, 180, 0.95)';
  ctx.stroke();
  // Landmarks: named once discovered, a dot before that.
  for (const lm of LANDMARKS) {
    const known = S.discovered && S.discovered.has(lm.id);
    ctx.beginPath();
    ctx.arc(mx(lm.x), mz(lm.z), known ? 5 : 3, 0, Math.PI * 2);
    ctx.fillStyle = known ? lm.color : 'rgba(255,248,230,0.75)';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(44,33,20,0.8)';
    ctx.stroke();
  }
  // Untaken shards twinkle.
  for (const sh of S.shards) {
    if (sh.taken) continue;
    const tw = 0.65 + Math.sin(S.t * 4 + sh.x) * 0.35;
    ctx.beginPath();
    ctx.arc(mx(sh.x), mz(sh.z), 2.6, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 225, 120, ${tw})`;
    ctx.fill();
  }
  if (S.waypoint) {
    text(ctx, '⚑', mx(S.waypoint.x), mz(S.waypoint.z) + 5, 15, '#b23a2e', 'center', 900);
  }
  if (S.questTarget) {
    const pulse = 6 + Math.sin(S.t * 5) * 1.6;
    ctx.beginPath();
    ctx.arc(mx(S.questTarget.x), mz(S.questTarget.z), pulse, 0, Math.PI * 2);
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = GOLD;
    ctx.stroke();
    text(ctx, '!', mx(S.questTarget.x), mz(S.questTarget.z) + 5, 15, '#8a5a1e', 'center', 900);
  }
  // Courier arrow, pointing where the camera faces.
  const px = mx(S.player.x);
  const pz = mz(S.player.z);
  const a = S.camera.yaw;   // arrow up = north; yaw tilts it east
  ctx.save();
  ctx.translate(px, pz);
  ctx.rotate(a);
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(6, 7);
  ctx.lineTo(0, 3.5);
  ctx.lineTo(-6, 7);
  ctx.closePath();
  ctx.fillStyle = '#fff8e6';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.restore();
  ctx.restore();
  text(ctx, 'M — map', x + size / 2, y + size + 24, 12, 'rgba(255,246,221,0.95)', 'center', 700);
}

// --- status cluster -------------------------------------------------------------
function drawStatus(ctx, W, H, S) {
  const lines = [
    `🪙 ${S.quest.coins}`,
    `✦ ${S.shardsTaken}/${S.shards.length}`,
    clockLabel(S.timeOfDay) + (S.weather === 'rain' ? ' 🌧' : ''),
  ];
  const w = 128;
  const x = W - w - 16;
  const y = H - 128;
  panel(ctx, x, y, w, 112);
  lines.forEach((line, i) => {
    text(ctx, line, x + 16, y + 32 + i * 28, 17, INK, 'left', 900);
  });
  // Stamina: only meaningful on foot, shown as a slim lantern bar.
  const barX = x + 14;
  const barY = y + 94;
  ctx.fillStyle = 'rgba(122,84,40,0.25)';
  ctx.beginPath();
  ctx.roundRect(barX, barY, w - 28, 8, 4);
  ctx.fill();
  ctx.fillStyle = S.stamina > 0.3 ? '#7fae4c' : '#c9542e';
  ctx.beginPath();
  ctx.roundRect(barX, barY, Math.max(6, (w - 28) * Math.max(0, Math.min(1, S.stamina))), 8, 4);
  ctx.fill();
}

function drawControlsHint(ctx, H, S) {
  const hint = S.riding
    ? 'W A S D ride · Shift gallop · Space hop · E dismount · M map'
    : 'W A S D walk · Shift run · Space jump · E talk / ride · M map · drag to look';
  ctx.font = `600 13px ${SERIF}`;
  const w = ctx.measureText(hint).width + 30;
  panel(ctx, 16, H - 52, w, 36, 18);
  text(ctx, hint, 31, H - 28, 13, 'rgba(58,42,22,0.92)', 'left', 600);
}

// --- centre-screen messaging ------------------------------------------------------
function drawPrompt(ctx, W, H, S) {
  if (!S.prompt || S.dialogue) return;
  ctx.font = `900 18px ${SERIF}`;
  const w = ctx.measureText(S.prompt).width + 44;
  const x = (W - w) / 2;
  const y = H - 118;
  panel(ctx, x, y, w, 42, 21);
  text(ctx, S.prompt, W / 2, y + 28, 18, INK, 'center', 900);
}

function drawDialogue(ctx, W, H, S) {
  if (!S.dialogue) return;
  const w = Math.min(680, W - 48);
  const x = (W - w) / 2;
  ctx.font = `600 18px ${SERIF}`;
  const lines = wrap(ctx, S.dialogue.line, w - 48, 3);
  const h = 74 + lines.length * 25;
  const y = H - h - 34;
  panel(ctx, x, y, w, h, 16);
  text(ctx, S.dialogue.speaker, x + 24, y + 34, 17, '#8a5a1e', 'left', 900);
  lines.forEach((line, i) => {
    text(ctx, line, x + 24, y + 62 + i * 25, 18, INK, 'left', 600);
  });
  text(ctx, 'E — continue', x + w - 22, y + h - 14, 13, 'rgba(74,54,28,0.8)', 'right', 700);
}

function drawToast(ctx, W, S) {
  if (!S.toast || S.toast.life <= 0) return;
  const alpha = Math.min(1, S.toast.life / 0.7);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `900 19px ${SERIF}`;
  const w = ctx.measureText(S.toast.text).width + 48;
  const x = (W - w) / 2;
  const y = 72;
  panel(ctx, x, y, w, 46, 23);
  text(ctx, S.toast.text, W / 2, y + 30, 19, INK, 'center', 900);
  ctx.restore();
}

export function drawHud(ctx, W, H, S) {
  drawQuestCard(ctx, W, S);
  drawCompass(ctx, W, S);
  drawMinimap(ctx, W, S);
  drawStatus(ctx, W, H, S);
  drawControlsHint(ctx, H, S);
  drawPrompt(ctx, W, H, S);
  drawDialogue(ctx, W, H, S);
  drawToast(ctx, W, S);
}

// --- big map ----------------------------------------------------------------------
export function drawBigMap(ctx, W, H, S) {
  ctx.fillStyle = 'rgba(24, 18, 10, 0.55)';
  ctx.fillRect(0, 0, W, H);
  const size = Math.min(W - 340, H - 110);
  const x = (W - size) / 2 - 90;
  const y = (H - size) / 2;
  panel(ctx, x - 14, y - 14, size + 28, size + 28, 18);
  const scale = size / (WORLD.half * 2);
  const mx = (wx) => x + (wx + WORLD.half) * scale;
  const mz = (wz) => y + (wz + WORLD.half) * scale;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, 10);
  ctx.clip();
  const cell = 6;
  for (let gx = 0; gx < size; gx += cell) {
    for (let gz = 0; gz < size; gz += cell) {
      const wx = (gx / scale) - WORLD.half;
      const wz = (gz / scale) - WORLD.half;
      ctx.fillStyle = terrainColor(wx, wz, heightAt(wx, wz));
      ctx.fillRect(x + gx, y + gz, cell + 1, cell + 1);
    }
  }
  ctx.beginPath();
  ROAD.forEach(([rx, rz], i) => {
    if (i === 0) ctx.moveTo(mx(rx), mz(rz));
    else ctx.lineTo(mx(rx), mz(rz));
  });
  ctx.lineWidth = 3.4;
  ctx.strokeStyle = 'rgba(240, 220, 180, 0.95)';
  ctx.stroke();
  for (const sh of S.shards) {
    if (sh.taken) continue;
    text(ctx, '✦', mx(sh.x), mz(sh.z) + 6, 17, '#ffe178', 'center', 900);
  }
  for (const lm of LANDMARKS) {
    const known = S.discovered && S.discovered.has(lm.id);
    ctx.beginPath();
    ctx.arc(mx(lm.x), mz(lm.z), 10, 0, Math.PI * 2);
    ctx.fillStyle = known ? lm.color : 'rgba(240,232,214,0.8)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(44,33,20,0.85)';
    ctx.stroke();
    text(ctx, lm.icon, mx(lm.x), mz(lm.z) + 5, 13, INK, 'center', 900);
    if (known) {
      ctx.font = `900 15px ${SERIF}`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(252,243,218,0.9)';
      ctx.textAlign = 'center';
      ctx.strokeText(lm.name, mx(lm.x), mz(lm.z) - 16);
      text(ctx, lm.name, mx(lm.x), mz(lm.z) - 16, 15, INK, 'center', 900);
    }
  }
  if (S.waypoint) text(ctx, '⚑', mx(S.waypoint.x), mz(S.waypoint.z) + 7, 22, '#b23a2e', 'center', 900);
  if (S.questTarget) {
    const pulse = 13 + Math.sin(S.t * 5) * 3;
    ctx.beginPath();
    ctx.arc(mx(S.questTarget.x), mz(S.questTarget.z), pulse, 0, Math.PI * 2);
    ctx.lineWidth = 3.4;
    ctx.strokeStyle = GOLD;
    ctx.stroke();
    text(ctx, '!', mx(S.questTarget.x), mz(S.questTarget.z) + 7, 22, '#8a5a1e', 'center', 900);
  }
  ctx.save();
  ctx.translate(mx(S.player.x), mz(S.player.z));
  ctx.rotate(S.camera.yaw);
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.lineTo(9, 11);
  ctx.lineTo(0, 5);
  ctx.lineTo(-9, 11);
  ctx.closePath();
  ctx.fillStyle = '#fff8e6';
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.restore();
  ctx.restore();

  // Legend / route journal beside the map.
  const lx = x + size + 34;
  const lw = Math.min(300, W - lx - 20);
  if (lw > 170) {
    panel(ctx, lx, y - 14, lw, size + 28, 18);
    text(ctx, 'The Lantern Vale', lx + 22, y + 30, 24, INK, 'left', 900);
    const q = questText(S.quest);
    ctx.font = `700 16px ${SERIF}`;
    wrap(ctx, q.body, lw - 44, 3).forEach((line, i) => {
      text(ctx, line, lx + 22, y + 62 + i * 22, 16, '#7a4a16', 'left', 700);
    });
    let ly = y + 150;
    for (const lm of LANDMARKS) {
      const known = S.discovered && S.discovered.has(lm.id);
      text(ctx, known ? `${lm.icon} ${lm.name}` : '?  undiscovered',
        lx + 22, ly, 15, known ? INK : 'rgba(74,54,28,0.55)', 'left', 700);
      if (known) {
        ctx.font = `italic 600 12.5px ${SERIF}`;
        wrap(ctx, lm.blurb, lw - 44, 1).forEach((line) => {
          ctx.fillStyle = 'rgba(74,54,28,0.8)';
          ctx.textAlign = 'left';
          ctx.fillText(line, lx + 44, ly + 17);
        });
      }
      ly += 44;
      if (ly > y + size - 70) break;
    }
    text(ctx, `✦ shards ${S.shardsTaken}/${S.shards.length}   🪙 ${S.quest.coins}`,
      lx + 22, y + size - 34, 16, INK, 'left', 900);
    text(ctx, 'Click the world to set a ⚑ waypoint', lx + 22, y + size - 10, 13,
      'rgba(74,54,28,0.85)', 'left', 600);
  }
  text(ctx, 'M or Esc — back to the road', W / 2, H - 22, 15, '#fff6dd', 'center', 700);
}

// --- title / pause / win -------------------------------------------------------------
export function drawTitle(ctx, W, H, S) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(20, 14, 8, 0.28)');
  grad.addColorStop(0.55, 'rgba(20, 14, 8, 0)');
  grad.addColorStop(1, 'rgba(20, 14, 8, 0.45)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const cx = W / 2;
  const top = H * 0.13;
  ctx.textAlign = 'center';
  ctx.font = `900 ${Math.min(84, W * 0.075)}px ${SERIF}`;
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(30, 20, 10, 0.72)';
  ctx.strokeText('The Lantern Vale', cx, top + 70);
  ctx.fillStyle = '#fff3d6';
  ctx.fillText('The Lantern Vale', cx, top + 70);
  text(ctx, '✦  an open-world courier tale  ✦', cx, top + 108, 21, '#ffe3a3', 'center', 700);

  const lines = [
    'Five parcels, eight landmarks, twelve fallen stars —',
    'and one ember that must reach the Beacon before dark.',
    'Walk the roads, ride the wind cart, read the signposts.',
  ];
  lines.forEach((line, i) => {
    ctx.font = `600 19px ${SERIF}`;
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(30,20,10,0.65)';
    ctx.textAlign = 'center';
    ctx.strokeText(line, cx, top + 152 + i * 28);
    ctx.fillStyle = '#fff8e6';
    ctx.fillText(line, cx, top + 152 + i * 28);
  });

  const bw = 300;
  const bh = 62;
  const bx = cx - bw / 2;
  const by = H - 196;
  S.titleButton = { x: bx, y: by, w: bw, h: bh };
  const pulse = 0.5 + Math.sin(S.t * 3) * 0.5;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 31);
  ctx.fillStyle = `rgba(232, 163, 61, ${0.92 + pulse * 0.08})`;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#7a4a16';
  ctx.stroke();
  text(ctx, '▶  Begin the route', cx, by + 40, 24, '#3a2408', 'center', 900);
  text(ctx, 'Enter or click · W A S D move · drag to look · M map · N sound',
    cx, H - 104, 16, '#fff6dd', 'center', 700);
  text(ctx, 'No downloads, no accounts — the whole vale lives in this page.',
    cx, H - 76, 14, 'rgba(255,246,221,0.85)', 'center', 600);
}

export function drawPause(ctx, W, H, S) {
  ctx.fillStyle = 'rgba(24, 18, 10, 0.5)';
  ctx.fillRect(0, 0, W, H);
  const w = 460;
  const h = 356;
  const x = (W - w) / 2;
  const y = (H - h) / 2;
  panel(ctx, x, y, w, h, 20);
  text(ctx, '☕  Paused on the road', W / 2, y + 58, 30, INK, 'center', 900);
  const rows = [
    ['Move', 'W A S D / arrows'],
    ['Run / gallop', 'Shift'],
    ['Jump', 'Space'],
    ['Talk · ride · light', 'E'],
    ['Map', 'M'],
    ['Waypoint', 'click the ground'],
    ['Look / zoom', 'drag / wheel'],
    ['Sound', 'N'],
    ['Restart route', 'R'],
  ];
  rows.forEach(([action, key], i) => {
    const ry = y + 100 + i * 26;
    text(ctx, action, x + 52, ry, 16, 'rgba(58,42,22,0.9)', 'left', 600);
    text(ctx, key, x + w - 52, ry, 16, INK, 'right', 900);
  });
  text(ctx, `Deliveries ${S.quest.deliveries}/${DELIVERIES.length} · shards ${S.shardsTaken}/${S.shards.length} · coins ${S.quest.coins}`,
    W / 2, y + h - 24, 15, '#7a4a16', 'center', 900);
}

export function drawWin(ctx, W, H, S) {
  ctx.fillStyle = 'rgba(24, 16, 8, 0.42)';
  ctx.fillRect(0, 0, W, H);
  const w = 560;
  const h = 380;
  const x = (W - w) / 2;
  const y = (H - h) / 2;
  panel(ctx, x, y, w, h, 22);
  text(ctx, '🔥', W / 2, y + 74, 52, INK, 'center', 900);
  text(ctx, 'The Ember Beacon is lit!', W / 2, y + 124, 34, INK, 'center', 900);
  text(ctx, 'Every lantern in the vale answers.', W / 2, y + 156, 18,
    'rgba(74,54,28,0.9)', 'center', 600);

  const mins = Math.floor(S.elapsed / 60);
  const secs = Math.floor(S.elapsed % 60);
  const stats = [
    ['Deliveries', `${S.quest.deliveries} / ${DELIVERIES.length}`],
    ['Star shards', `${S.shardsTaken} / ${S.shards.length}`],
    ['Coins earned', `${S.quest.coins} 🪙`],
    ['Time on the road', `${mins}:${String(secs).padStart(2, '0')}`],
  ];
  stats.forEach(([label, value], i) => {
    const ry = y + 202 + i * 32;
    text(ctx, label, x + 84, ry, 17, 'rgba(58,42,22,0.9)', 'left', 600);
    text(ctx, value, x + w - 84, ry, 17, INK, 'right', 900);
  });
  text(ctx, `✦ ${courierRank(S.shardsTaken, S.elapsed)} ✦`, W / 2, y + h - 58, 22,
    '#8a5a1e', 'center', 900);
  text(ctx, 'Enter — free roam for the last shards · R — new route', W / 2, y + h - 26, 14,
    'rgba(74,54,28,0.85)', 'center', 700);
}
