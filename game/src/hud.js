// hud.js — everything drawn over the world: the quest card with route
// hint and delivery pips, compass with a quest tick, minimap and full
// map (both painted from the same terrain function the 3D world uses,
// hill-shaded so the peak reads), dialogue, title, pause and the
// beacon-lit celebration with a courier rank.

import { WORLD, LANDMARKS, ROAD, heightAt, terrainColor } from './world.js';
import { questText, courierRank, DELIVERIES } from './quests.js';

const INK = '#fff6dd';
const PANEL = 'rgba(24,20,14,0.78)';
const GOLD = '#ffd166';

function panel(ctx, x, y, w, h, r = 14) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}
function text(ctx, str, x, y, size, color = INK, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
function wrap(ctx, str, x, y, maxWidth, lineHeight, size, color = INK) {
  ctx.font = `600 ${size}px Georgia, serif`;
  const words = str.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      text(ctx, line, x, yy, size, color, 'left', 600);
      line = word; yy += lineHeight;
    } else line = test;
  }
  if (line) text(ctx, line, x, yy, size, color, 'left', 600);
  return yy;
}

// The map image is painted once from terrainColor + heightAt, with
// slope shading and soft contour bands on the high ground.
let mapCanvas = null;
function paintMap() {
  const size = 528;
  mapCanvas = document.createElement('canvas');
  mapCanvas.width = size; mapCanvas.height = size;
  const c = mapCanvas.getContext('2d');
  const cell = 4;
  for (let px = 0; px < size; px += cell) {
    for (let py = 0; py < size; py += cell) {
      const x = (px / size) * WORLD.half * 2 - WORLD.half;
      const z = (py / size) * WORLD.half * 2 - WORLD.half;
      const h = heightAt(x, z);
      let col = h < WORLD.waterY ? [0.18, 0.45, 0.68] : terrainColor(x, z, h);
      // Cheap hill-shade from one extra sample east (slopeAt's four
      // samples per cell made the first minimap frame hitch).
      const east = heightAt(x + 3, z);
      let shade = 1 - Math.min(0.38, Math.abs(east - h) * 0.22);
      if (h > 9 && Math.floor(h / 4) % 2 === 0) shade *= 0.92;   // contour band
      c.fillStyle = `rgb(${col[0] * 255 * shade | 0},${col[1] * 255 * shade | 0},${col[2] * 255 * shade | 0})`;
      c.fillRect(px, py, cell, cell);
    }
  }
  const toPx = (x) => ((x + WORLD.half) / (WORLD.half * 2)) * size;
  c.strokeStyle = 'rgba(120,90,55,0.9)';                 // road casing
  c.lineWidth = 5.2; c.lineCap = 'round';
  drawRoad(c, toPx);
  c.strokeStyle = 'rgba(255,240,200,0.95)';
  c.lineWidth = 3.2;
  drawRoad(c, toPx);
  return mapCanvas;
}
function drawRoad(c, toPx) {
  let pen = false;
  for (let i = 0; i < ROAD.length; i++) {
    const [x, z] = ROAD[i];
    if (i > 0) {
      const [px, pz] = ROAD[i - 1];
      if (Math.hypot(x - px, z - pz) > 46) pen = false;
    }
    if (!pen) { c.beginPath(); c.moveTo(toPx(x), toPx(z)); pen = true; }
    else c.lineTo(toPx(x), toPx(z));
    c.stroke();
    c.beginPath(); c.moveTo(toPx(x), toPx(z));
  }
}
const mapPx = (v, size) => ((v + WORLD.half) / (WORLD.half * 2)) * size;

function drawMapContents(ctx, x, y, size, S, labels) {
  if (!mapCanvas) paintMap();
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, 16);
  ctx.clip();
  ctx.drawImage(mapCanvas, x, y, size, size);
  if (S.questTarget) {
    ctx.strokeStyle = 'rgba(255,90,80,0.95)';
    ctx.lineWidth = Math.max(2.4, size / 130);
    ctx.setLineDash([size / 46, size / 60]);
    ctx.lineDashOffset = -S.t * size / 22;
    ctx.beginPath();
    ctx.moveTo(x + mapPx(S.player.x, size), y + mapPx(S.player.z, size));
    ctx.lineTo(x + mapPx(S.questTarget.x, size), y + mapPx(S.questTarget.z, size));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // The parked wind cart, so you can always find your ride again.
  if (!S.riding) {
    const cxp = x + mapPx(S.cart.x, size), cyp = y + mapPx(S.cart.z, size);
    ctx.fillStyle = 'rgba(24,20,14,0.85)';
    ctx.beginPath(); ctx.arc(cxp, cyp, size / 64, 0, 7); ctx.fill();
    text(ctx, '⛵', cxp, cyp + size / 90, size / 38, '#ffe9a8', 'center', 900);
  }
  for (const lm of LANDMARKS) {
    const lx = x + mapPx(lm.x, size), ly = y + mapPx(lm.z, size);
    ctx.fillStyle = 'rgba(24,20,14,0.85)';
    ctx.beginPath(); ctx.arc(lx, ly, size / 52, 0, 7); ctx.fill();
    text(ctx, lm.icon, lx, ly + size / 72, size / 30, lm.color, 'center', 900);
    if (labels) {
      const discovered = S.discovered.has(lm.id);
      ctx.font = `800 ${size / 30}px Georgia, serif`;
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(20,16,10,0.8)';
      ctx.textAlign = 'center';
      const label = discovered ? lm.name : lm.name.replace(/[A-Za-z]/g, '·');
      ctx.strokeText(label, lx, ly - size / 34);
      ctx.fillStyle = discovered ? '#fff6dd' : 'rgba(255,246,221,0.55)';
      ctx.fillText(label, lx, ly - size / 34);
    }
  }
  if (labels) {
    for (const sh of S.shards) {
      if (sh.taken) continue;
      text(ctx, '✦', x + mapPx(sh.x, size), y + mapPx(sh.z, size) + 5, 17, '#ffe27a', 'center', 900);
    }
  }
  if (S.questTarget) {
    const qx = x + mapPx(S.questTarget.x, size), qy = y + mapPx(S.questTarget.z, size);
    const pulse = size / 34 + Math.sin(S.t * 4) * size / 90;
    ctx.strokeStyle = '#ff5a50';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(qx, qy, pulse, 0, 7); ctx.stroke();
    text(ctx, '!', qx, qy + size / 52, size / 24, '#ff5a50', 'center', 900);
  }
  const px = x + mapPx(S.player.x, size), py = y + mapPx(S.player.z, size);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(Math.atan2(Math.sin(S.player.yaw), -Math.cos(S.player.yaw)) + Math.PI);
  ctx.fillStyle = GOLD;
  ctx.strokeStyle = 'rgba(24,20,14,0.9)';
  ctx.lineWidth = 2;
  const r = size / 40;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.5); ctx.lineTo(r, r); ctx.lineTo(0, r * 0.45); ctx.lineTo(-r, r);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, 16);
  ctx.strokeStyle = 'rgba(255,209,102,0.8)';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  text(ctx, 'N ↑', x + size - 26, y + 26, 16, GOLD, 'center', 900);
}

export function drawHud(ctx, W, H, S) {
  const q = questText(S.quest);
  // Quest card, top-left: what, where, route hint, how far, which way.
  panel(ctx, 18, 16, 404, 142);
  text(ctx, '✦ ' + q.title, 38, 46, 21, GOLD);
  wrap(ctx, q.body, 38, 74, 318, 23, 18);
  if (q.hint) text(ctx, '➤ ' + q.hint, 38, 118, 15, 'rgba(255,246,221,0.72)', 'left', 600);
  // Delivery progress pips along the card's foot, clear of the hint.
  for (let i = 0; i < DELIVERIES.length; i++) {
    ctx.fillStyle = i < S.quest.deliveries ? GOLD : 'rgba(255,246,221,0.28)';
    ctx.beginPath(); ctx.arc(330 + i * 20, 140, 5.5, 0, 7); ctx.fill();
  }
  text(ctx, 'route', 292, 145, 14, 'rgba(255,246,221,0.6)', 'left', 600);
  if (S.questTarget) {
    const d = Math.hypot(S.questTarget.x - S.player.x, S.questTarget.z - S.player.z);
    const bearing = Math.atan2(S.questTarget.x - S.player.x, -(S.questTarget.z - S.player.z));
    let rel = bearing - S.camera.yaw;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    ctx.save();
    ctx.translate(384, 44);
    ctx.rotate(rel);
    ctx.fillStyle = '#ff5a50';
    ctx.beginPath();
    ctx.moveTo(0, -15); ctx.lineTo(9, 10); ctx.lineTo(0, 4); ctx.lineTo(-9, 10);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    text(ctx, `${Math.round(d)} m`, 384, 86, 18, INK, 'center');
  }

  // Compass strip, top-centre, with a red tick for the quest bearing.
  const cw = 340, cx = W / 2 - cw / 2;
  panel(ctx, cx, 16, cw, 40, 20);
  const dirs = [['N', 0], ['NE', 45], ['E', 90], ['SE', 135], ['S', 180], ['SW', 225], ['W', 270], ['NW', 315]];
  for (const [label, deg] of dirs) {
    let rel = (deg * Math.PI / 180) - S.camera.yaw;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    if (Math.abs(rel) > 1.25) continue;
    const x = W / 2 + (rel / 1.25) * (cw / 2 - 24);
    text(ctx, label, x, 44, label.length > 1 ? 16 : 20, label === 'N' ? '#ff8a7a' : INK, 'center', 900);
  }
  if (S.questTarget) {
    const bearing = Math.atan2(S.questTarget.x - S.player.x, -(S.questTarget.z - S.player.z));
    let rel = bearing - S.camera.yaw;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    if (Math.abs(rel) <= 1.25) {
      const x = W / 2 + (rel / 1.25) * (cw / 2 - 24);
      ctx.fillStyle = '#ff5a50';
      ctx.beginPath();
      ctx.moveTo(x - 6, 50); ctx.lineTo(x + 6, 50); ctx.lineTo(x, 40);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 7, 18); ctx.lineTo(W / 2 + 7, 18); ctx.lineTo(W / 2, 28);
  ctx.closePath(); ctx.fill();

  // Minimap, top-right, with the clock and weather under it.
  const mapSize = Math.min(232, W * 0.24);
  drawMapContents(ctx, W - mapSize - 18, 16, mapSize, S, false);
  const hour = Math.floor(S.timeOfDay * 24);
  const minute = Math.floor((S.timeOfDay * 24 - hour) * 60);
  const clock = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const phase = S.timeOfDay < 0.27 ? '🌙 Night' : S.timeOfDay < 0.36 ? '🌅 Dawn'
    : S.timeOfDay < 0.68 ? '☀ Day' : S.timeOfDay < 0.84 ? '🌇 Dusk' : '🌙 Night';
  panel(ctx, W - mapSize - 18, 24 + mapSize, mapSize, 38, 12);
  text(ctx, `${phase}  ${clock}${S.weather === 'rain' ? '  🌧 Rain' : ''}`,
    W - mapSize / 2 - 18, 49 + mapSize, 18, INK, 'center');

  // Satchel: coins, shards, deliveries, places, stamina.
  panel(ctx, 18, H - 118, 348, 100);
  text(ctx, `🪙 ${S.quest.coins}`, 38, H - 78, 24, GOLD);
  text(ctx, `✦ ${S.shardsTaken}/${S.shards.length}`, 138, H - 78, 21, '#ffe27a');
  text(ctx, `⌂ ${S.discovered.size}/${LANDMARKS.length} places`, 222, H - 78, 19, 'rgba(255,246,221,0.85)');
  text(ctx, `✉ ${S.quest.deliveries}/${DELIVERIES.length}`, 38, H - 44, 21, INK);
  text(ctx, S.riding ? '🛞 Wind cart' : '🥾 On foot', 118, H - 44, 19, INK);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath(); ctx.roundRect(252, H - 58, 78, 12, 6); ctx.fill();
  ctx.fillStyle = S.stamina > 0.25 ? '#7fe0a8' : '#ff8a7a';
  ctx.beginPath(); ctx.roundRect(252, H - 58, 78 * S.stamina, 12, 6); ctx.fill();

  if (S.prompt) {
    ctx.font = '800 22px Georgia, serif';
    const w = ctx.measureText(S.prompt).width + 56;
    panel(ctx, W / 2 - w / 2, H - 92, w, 50, 25);
    text(ctx, S.prompt, W / 2, H - 59, 22, INK, 'center', 800);
  }
  if (S.toast && S.toast.life > 0) {
    ctx.globalAlpha = Math.min(1, S.toast.life);
    ctx.font = '900 30px Georgia, serif';
    const w = ctx.measureText(S.toast.text).width + 64;
    panel(ctx, W / 2 - w / 2, 132, w, 56, 28);
    text(ctx, S.toast.text, W / 2, 169, 30, GOLD, 'center', 900);
    ctx.globalAlpha = 1;
  }
  if (S.dialogue) {
    const bw = Math.min(760, W - 80);
    panel(ctx, W / 2 - bw / 2, H - 238, bw, 128, 18);
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(W / 2 - bw / 2 + 34, H - 204, 9, 0, 7); ctx.fill();
    text(ctx, S.dialogue.speaker, W / 2 - bw / 2 + 54, H - 196, 24, GOLD);
    wrap(ctx, S.dialogue.line, W / 2 - bw / 2 + 28, H - 162, bw - 56, 27, 21);
    text(ctx, 'E ▸', W / 2 + bw / 2 - 52, H - 128, 19, 'rgba(255,246,221,0.7)');
  }
  text(ctx, 'WASD move · drag camera · E talk/ride · Shift sprint · Space jump · M map · P pause',
    W - 20, H - 18, 15, 'rgba(255,246,221,0.75)', 'right', 600);
}

export function drawBigMap(ctx, W, H, S) {
  ctx.fillStyle = 'rgba(10,12,22,0.72)';
  ctx.fillRect(0, 0, W, H);
  const size = Math.min(H - 150, W - 340);
  const x = (W - size) / 2 - 90, y = (H - size) / 2;
  panel(ctx, x - 22, y - 58, size + 44, size + 96, 22);
  text(ctx, '🗺  The Lantern Vale', x + size / 2, y - 22, 32, GOLD, 'center', 900);
  drawMapContents(ctx, x, y, size, S, true);
  const lx = x + size + 48;
  panel(ctx, lx, y - 58, 238, size + 96, 22);
  text(ctx, 'Courier’s notes', lx + 24, y - 16, 23, GOLD);
  const q = questText(S.quest);
  let yy = wrap(ctx, q.body, lx + 24, y + 22, 190, 25, 19);
  yy += 8;
  if (q.hint) yy = wrap(ctx, '➤ ' + q.hint, lx + 24, yy + 18, 190, 23, 16, 'rgba(255,209,102,0.9)') + 14;
  const notes = [
    '- -  your route',
    '━━  the vale road',
    '✦  star shard',
    '!  delivery target',
    '⛵  your wind cart',
    '',
    'Roads are faster.',
    'The wind cart is',
    'faster still.',
    '',
    `Places found ${S.discovered.size}/${LANDMARKS.length}`,
    'M or Esc to close',
  ];
  for (const note of notes) {
    text(ctx, note, lx + 24, yy, 18, 'rgba(255,246,221,0.9)', 'left', 600);
    yy += 27;
  }
}

export function drawTitle(ctx, W, H, S) {
  const grad = ctx.createLinearGradient(0, H * 0.35, 0, H);
  grad.addColorStop(0, 'rgba(10,12,26,0)');
  grad.addColorStop(1, 'rgba(10,12,26,0.78)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  text(ctx, '✦ THE LANTERN VALE ✦', W / 2, H * 0.2, Math.min(76, W / 13), '#fff6dd', 'center', 900);
  text(ctx, 'An open-world courier adventure', W / 2, H * 0.2 + 46, 27, GOLD, 'center', 700);
  // Feature chips: the whole game in one glance under the title.
  const chips = ['🗺 8 landmarks', '✉ 5 deliveries', '⛵ wind cart', '✦ 12 star shards', '🌙 day & night'];
  ctx.font = '700 17px Georgia, serif';
  const widths = chips.map((c) => ctx.measureText(c).width + 34);
  let chipX = W / 2 - widths.reduce((a, b) => a + b + 10, -10) / 2;
  chips.forEach((chip, i) => {
    panel(ctx, chipX, H * 0.2 + 66, widths[i], 36, 18);
    text(ctx, chip, chipX + widths[i] / 2, H * 0.2 + 90, 17, INK, 'center', 700);
    chipX += widths[i] + 10;
  });
  wrap(ctx,
    'You are the vale’s courier. Carry parcels between the village, farm, lake dock, lighthouse and mountain shrine — on foot or by wind cart — gather star shards, and light the Ember Beacon when the vale is ready.',
    W / 2 - Math.min(430, W * 0.4), H * 0.66, Math.min(860, W * 0.8), 30, 21);
  const bw = 340, bh = 64, bx = W / 2 - bw / 2, by = H * 0.82;
  const pulse = 0.5 + 0.5 * Math.sin(S.t * 3);
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 32);
  ctx.fillStyle = `rgba(217,79,61,${0.88 + pulse * 0.12})`;
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2.6;
  ctx.stroke();
  text(ctx, '▶  Begin the route  (Enter)', W / 2, by + 42, 25, '#ffffff', 'center', 900);
  text(ctx, 'WASD / arrows move · mouse drag camera · wheel zoom · E talk & ride · Shift sprint · Space jump · M map',
    W / 2, H - 26, 17, 'rgba(255,246,221,0.85)', 'center', 600);
  S.titleButton = { x: bx, y: by, w: bw, h: bh };
}

export function drawPause(ctx, W, H, S) {
  ctx.fillStyle = 'rgba(10,12,22,0.66)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 300, H / 2 - 215, 600, 430, 24);
  text(ctx, '⏸  Paused', W / 2, H / 2 - 150, 42, GOLD, 'center', 900);
  const lines = [
    ['Move', 'W A S D or arrow keys'],
    ['Camera', 'drag mouse · wheel zooms'],
    ['Talk / ride cart', 'E'],
    ['Sprint', 'Shift (stamina)'],
    ['Jump', 'Space'],
    ['Map', 'M'],
    ['Waypoint', 'click the ground'],
    ['Restart route', 'R'],
  ];
  let yy = H / 2 - 96;
  for (const [a, b] of lines) {
    text(ctx, a, W / 2 - 250, yy, 21, INK);
    text(ctx, b, W / 2 + 250, yy, 21, 'rgba(255,246,221,0.85)', 'right', 600);
    yy += 36;
  }
  text(ctx, 'P or Esc to keep walking', W / 2, H / 2 + 178, 20, GOLD, 'center');
  void S;
}

export function drawWin(ctx, W, H, S) {
  ctx.fillStyle = 'rgba(16,10,26,0.45)';
  ctx.fillRect(0, 0, W, H);
  const bw = Math.min(720, W - 80);
  panel(ctx, W / 2 - bw / 2, H / 2 - 230, bw, 460, 26);
  text(ctx, '🔥 THE BEACON IS LIT 🔥', W / 2, H / 2 - 158, 44, GOLD, 'center', 900);
  text(ctx, courierRank(S.shardsTaken, S.elapsed), W / 2, H / 2 - 122, 24, '#ffe27a', 'center', 800);
  wrap(ctx,
    'From the shrine you watch the light answer across the vale — village windows, the lighthouse turning, lanterns along every road. The Ember Star crosses overhead, and the whole valley glows back.',
    W / 2 - bw / 2 + 44, H / 2 - 84, bw - 88, 30, 21);
  const mins = Math.floor(S.elapsed / 60), secs = Math.floor(S.elapsed % 60);
  const stats = [
    ['Deliveries', `${S.quest.deliveries} / ${DELIVERIES.length}`],
    ['Star shards', `${S.shardsTaken} / ${S.shards.length}`],
    ['Coins earned', `${S.quest.coins} 🪙`],
    ['Time on the road', `${mins}:${String(secs).padStart(2, '0')}`],
    ['Places discovered', `${S.discovered.size} / ${LANDMARKS.length}`],
  ];
  let yy = H / 2 + 30;
  for (const [a, b] of stats) {
    text(ctx, a, W / 2 - bw / 2 + 90, yy, 22, INK);
    text(ctx, b, W / 2 + bw / 2 - 90, yy, 22, GOLD, 'right', 900);
    yy += 38;
  }
  text(ctx, 'Enter — keep exploring the vale    ·    R — walk the route again',
    W / 2, H / 2 + 200, 19, 'rgba(255,246,221,0.9)', 'center', 700);
}
