// render.js — a small software 3D renderer on Canvas2D: painter-sorted
// polygons, a day/night palette, fog, distant mountain silhouettes, and
// every building, tree and character built from boxes, prisms and cones.
// No assets, no library: the whole vale is procedural geometry with one
// coherent palette. Small scatter is culled by distance long before the
// fog would hide it, so the polygon count stays friendly.

import { WORLD, heightAt, roadDistance, terrainColor, LANDMARKS } from './world.js';

const rgbCache = new Map();
function rgb(hex) {
  if (!rgbCache.has(hex)) {
    const n = parseInt(hex.slice(1), 16);
    rgbCache.set(hex, [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]);
  }
  return rgbCache.get(hex);
}
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c, a = 1) =>
  `rgba(${Math.round(Math.min(1, c[0]) * 255)},${Math.round(Math.min(1, c[1]) * 255)},${Math.round(Math.min(1, c[2]) * 255)},${a})`;

// Day palette keyframes: [time, skyTop, skyHorizon, fog, ambient, sunWarmth]
const SKY = [
  [0.00, '#0b1026', '#1c2748', '#141d38', 0.32, 0.0],
  [0.22, '#0b1026', '#2a3358', '#1a2340', 0.34, 0.1],
  [0.30, '#3d5a8a', '#f2a56b', '#c98d6b', 0.55, 1.0],   // dawn
  [0.42, '#4f9fd8', '#cfe8f2', '#bcd9e8', 0.95, 0.35],  // morning
  [0.58, '#3f96d6', '#d8f0f4', '#c2e2ec', 1.0, 0.2],    // midday
  [0.72, '#4a7fc0', '#f6c177', '#dfb28a', 0.82, 0.9],   // golden hour
  [0.80, '#2c3a6e', '#e2703a', '#8a5a52', 0.52, 1.0],   // sunset
  [0.88, '#0d1330', '#33264e', '#1d1c3a', 0.34, 0.2],   // dusk
  [1.00, '#0b1026', '#1c2748', '#141d38', 0.32, 0.0],
];
export function skyAt(t) {
  for (let i = 0; i < SKY.length - 1; i++) {
    const a = SKY[i], b = SKY[i + 1];
    if (t >= a[0] && t <= b[0]) {
      const u = (t - a[0]) / (b[0] - a[0] || 1);
      return {
        top: mix(rgb(a[1]), rgb(b[1]), u), horizon: mix(rgb(a[2]), rgb(b[2]), u),
        fog: mix(rgb(a[3]), rgb(b[3]), u), ambient: a[4] + (b[4] - a[4]) * u,
        warmth: a[5] + (b[5] - a[5]) * u,
      };
    }
  }
  return skyAt(0);
}

// Terrain quads are built once: position + base colour (road painted in
// with a pale worn edge, so the route reads as a ribbon at distance).
let terrainQuads = null;
function buildTerrain() {
  terrainQuads = [];
  const step = 4, half = WORLD.half;
  for (let x = -half; x < half; x += step) {
    for (let z = -half; z < half; z += step) {
      const corners = [[x, z], [x + step, z], [x + step, z + step], [x, z + step]];
      const pts = corners.map(([cx, cz]) => [cx, heightAt(cx, cz), cz]);
      const cx = x + step / 2, cz = z + step / 2;
      const ch = heightAt(cx, cz);
      let col = terrainColor(cx, cz, ch);
      const rd = roadDistance(cx, cz);
      if (rd < 3.6 && ch > 0.5) {
        const edge = Math.min(1, (3.6 - rd) / 1.1);
        col = mix(col, [0.85, 0.74, 0.54], edge * 0.55);          // worn verge
      }
      if (rd < 2.7 && ch > 0.5) {
        const w = Math.min(1, (2.7 - rd) / 1.3);
        col = mix(col, [0.78, 0.64, 0.44], w * 0.92);             // packed-dirt road
      }
      const slope = Math.abs(pts[0][1] - pts[2][1]) + Math.abs(pts[1][1] - pts[3][1]);
      const shade = Math.max(0.7, 1 - slope * 0.045);
      terrainQuads.push({ pts, col: col.map((v) => v * shade), cx, cz });
    }
  }
}

export function renderWorld(ctx, W, H, S) {
  if (!terrainQuads) buildTerrain();
  const sky = skyAt(S.timeOfDay);
  const night = 1 - Math.min(1, Math.max(0, (sky.ambient - 0.3) / 0.45));

  const grad = ctx.createLinearGradient(0, 0, 0, H * 0.72);
  grad.addColorStop(0, css(sky.top));
  grad.addColorStop(1, css(sky.horizon));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Camera basis. Yaw 0 looks north (-z); pitch tilts down at the courier.
  const cam = S.camera;
  const fwd = [Math.sin(cam.yaw) * Math.cos(cam.pitch), -Math.sin(cam.pitch), -Math.cos(cam.yaw) * Math.cos(cam.pitch)];
  const right = [Math.cos(cam.yaw), 0, Math.sin(cam.yaw)];
  const up = [
    right[1] * fwd[2] - right[2] * fwd[1],
    right[2] * fwd[0] - right[0] * fwd[2],
    right[0] * fwd[1] - right[1] * fwd[0],
  ];
  const eye = [
    S.focus.x - fwd[0] * cam.dist,
    S.focus.y - fwd[1] * cam.dist + 1.6,
    S.focus.z - fwd[2] * cam.dist,
  ];
  const focal = H * 0.95;
  function project(p) {
    const dx = p[0] - eye[0], dy = p[1] - eye[1], dz = p[2] - eye[2];
    const cz = dx * fwd[0] + dy * fwd[1] + dz * fwd[2];
    if (cz < 0.6) return null;
    const cx = dx * right[0] + dy * right[1] + dz * right[2];
    const cy = dx * up[0] + dy * up[1] + dz * up[2];
    return [W / 2 + (cx / cz) * focal, H / 2 - (cy / cz) * focal, cz];
  }

  // Distant mountain silhouettes: a ring of peaks beyond the playable
  // vale, tinted by the sky, so every horizon has somewhere to go.
  const ridgeCol = mix(sky.fog, sky.top, 0.45);
  ctx.fillStyle = css(ridgeCol, 0.85);
  ctx.beginPath();
  let ridgeStarted = false;
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const r = 330 + Math.sin(a * 5 + 1.3) * 46;
    const peak = 34 + (0.5 + 0.5 * Math.sin(a * 9 + 4)) * 52 + (0.5 + 0.5 * Math.sin(a * 23)) * 18;
    const s = project([eye[0] + Math.cos(a) * r, peak, eye[2] + Math.sin(a) * r]);
    if (!s) { ridgeStarted = false; continue; }
    if (!ridgeStarted) { ctx.moveTo(s[0], H * 0.78); ridgeStarted = true; }
    ctx.lineTo(s[0], Math.min(s[1], H * 0.78));
  }
  ctx.lineTo(W, H * 0.78); ctx.lineTo(0, H * 0.78);
  ctx.closePath(); ctx.fill();

  // Sun travels east→west; its warmth tints every lit face.
  const sunAngle = (S.timeOfDay - 0.25) * Math.PI * 2;
  const sunDir = [Math.cos(sunAngle), Math.max(0.12, Math.sin(sunAngle)), -0.35];
  const sunLen = Math.hypot(...sunDir);
  const sun = sunDir.map((v) => v / sunLen);
  const sunScreen = project([eye[0] + sun[0] * 400, eye[1] + sun[1] * 400, eye[2] + sun[2] * 400]);
  if (night > 0.25) {
    ctx.fillStyle = `rgba(255,255,255,${0.75 * night})`;
    for (let i = 0; i < 130; i++) {
      const sx = ((i * 7919) % 1000) / 1000 * W;
      const sy = ((i * 104729) % 1000) / 1000 * H * 0.55;
      const tw = 0.5 + 0.5 * Math.sin(S.t * 2 + i * 1.7);
      ctx.globalAlpha = night * (0.35 + 0.65 * tw);
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
    const moon = project([eye[0] - sun[0] * 400, eye[1] + 190, eye[2] - sun[2] * 400]);
    if (moon) {
      ctx.fillStyle = '#eef2ff';
      ctx.beginPath(); ctx.arc(moon[0], moon[1], 17, 0, 7); ctx.fill();
      ctx.fillStyle = css(sky.top, 0.85);
      ctx.beginPath(); ctx.arc(moon[0] + 8, moon[1] - 4, 14, 0, 7); ctx.fill();
    }
  }
  if (sunScreen && sky.ambient > 0.4) {
    const glow = ctx.createRadialGradient(sunScreen[0], sunScreen[1], 4, sunScreen[0], sunScreen[1], 150);
    glow.addColorStop(0, `rgba(255,${215 - sky.warmth * 60},150,0.95)`);
    glow.addColorStop(0.18, `rgba(255,190,110,${0.35 + sky.warmth * 0.3})`);
    glow.addColorStop(1, 'rgba(255,180,100,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunScreen[0] - 160, sunScreen[1] - 160, 320, 320);
    ctx.fillStyle = '#fff6dd';
    ctx.beginPath(); ctx.arc(sunScreen[0], sunScreen[1], 21, 0, 7); ctx.fill();
  }
  ctx.fillStyle = `rgba(255,255,255,${0.34 * (1 - night * 0.8)})`;
  for (let i = 0; i < 9; i++) {
    const cx = (((i * 331 + S.t * (2.2 + i * 0.35)) % (W + 420)) - 210);
    const cy = 26 + (i % 4) * 30 + Math.sin(i * 7.3) * 8;
    const s = 34 + (i % 3) * 19;
    for (const [ox, oy, r] of [[0, 0, 1], [-0.8, 0.18, 0.68], [0.85, 0.15, 0.74], [0.2, -0.3, 0.6]]) {
      ctx.beginPath();
      ctx.ellipse(cx + ox * s, cy + oy * s * 0.4, s * r, s * r * 0.36, 0, 0, 7);
      ctx.fill();
    }
  }

  // --- polygon soup -------------------------------------------------------
  const polys = [];
  const warmTint = mix([1, 1, 1], [1.12, 0.88, 0.72], sky.warmth * 0.55);
  function shade(col, normal) {
    const lit = Math.max(0, normal[0] * sun[0] + normal[1] * sun[1] + normal[2] * sun[2]);
    const k = sky.ambient * (0.58 + 0.62 * lit) + 0.08;
    return [col[0] * k * warmTint[0], col[1] * k * warmTint[1], col[2] * k * warmTint[2]];
  }
  function faceNormal(pts) {
    const [a, b, c] = pts;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(...n) || 1;
    return n.map((x) => x / len);
  }
  function addPoly(pts, col, opts = {}) {
    let cx = 0, cy = 0, cz = 0;
    for (const p of pts) { cx += p[0]; cy += p[1]; cz += p[2]; }
    const inv = 1 / pts.length;
    const depth = ((cx * inv - eye[0]) * fwd[0] + (cy * inv - eye[1]) * fwd[1] + (cz * inv - eye[2]) * fwd[2]);
    if (depth < -9 || depth > 235) return;
    const finalCol = opts.glow ? col : shade(col, opts.normal || faceNormal(pts));
    polys.push({ pts, col: finalCol, depth, alpha: opts.alpha ?? 1, glow: !!opts.glow });
  }
  const rotY = (x, z, a) => [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)];

  function addBox(cx, cy, cz, w, h, d, yaw, col, topCol) {
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => {
      const [rx, rz] = rotY(sx * w / 2, sz * d / 2, yaw);
      return [cx + rx, cz + rz];
    });
    const bot = c.map(([x, z]) => [x, cy, z]);
    const top = c.map(([x, z]) => [x, cy + h, z]);
    addPoly([top[3], top[2], top[1], top[0]], topCol || col);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      addPoly([bot[i], bot[j], top[j], top[i]], mix(col, [0, 0, 0], i % 2 ? 0.12 : 0));
    }
  }
  function addRoof(cx, cy, cz, w, h, d, yaw, col) {
    const local = [
      [-w / 2, 0, -d / 2], [w / 2, 0, -d / 2], [w / 2, 0, d / 2], [-w / 2, 0, d / 2],
      [-w / 2, h, 0], [w / 2, h, 0],
    ].map(([x, y, z]) => {
      const [rx, rz] = rotY(x, z, yaw);
      return [cx + rx, cy + y, cz + rz];
    });
    addPoly([local[0], local[1], local[5], local[4]], col);
    addPoly([local[2], local[3], local[4], local[5]], mix(col, [0, 0, 0], 0.16));
    addPoly([local[1], local[2], local[5]], mix(col, [1, 1, 1], 0.08));
    addPoly([local[3], local[0], local[4]], mix(col, [0, 0, 0], 0.08));
    // Ridge beam: a pale cap line so roofs read as built, not folded.
    addBox(cx, cy + h - 0.06, cz, w * 1.02, 0.16, 0.34, yaw, mix(col, [1, 1, 1], 0.22));
  }
  function addCone(cx, cy, cz, r, h, col, sides = 7, glow = false, alpha = 1) {
    const apex = [cx, cy + h, cz];
    for (let i = 0; i < sides; i++) {
      const a1 = (i / sides) * Math.PI * 2, a2 = ((i + 1) / sides) * Math.PI * 2;
      addPoly([
        [cx + Math.cos(a1) * r, cy, cz + Math.sin(a1) * r],
        [cx + Math.cos(a2) * r, cy, cz + Math.sin(a2) * r],
        apex,
      ], mix(col, [0, 0, 0], (i % 2) * 0.14), { glow, alpha });
    }
  }
  function addCylinder(cx, cy, cz, r, h, col, sides = 9, topR = null) {
    const tr = topR ?? r;
    for (let i = 0; i < sides; i++) {
      const a1 = (i / sides) * Math.PI * 2, a2 = ((i + 1) / sides) * Math.PI * 2;
      addPoly([
        [cx + Math.cos(a1) * r, cy, cz + Math.sin(a1) * r],
        [cx + Math.cos(a2) * r, cy, cz + Math.sin(a2) * r],
        [cx + Math.cos(a2) * tr, cy + h, cz + Math.sin(a2) * tr],
        [cx + Math.cos(a1) * tr, cy + h, cz + Math.sin(a1) * tr],
      ], mix(col, [0, 0, 0], (i % 2) * 0.1));
    }
    const cap = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      cap.push([cx + Math.cos(a) * tr, cy + h, cz + Math.sin(a) * tr]);
    }
    addPoly(cap.reverse(), mix(col, [1, 1, 1], 0.1));
  }
  function blobShadow(x, z, r, alpha = 0.22) {
    const y = heightAt(x, z) + 0.06;
    const pts = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      pts.push([x + Math.cos(a) * r, y, z + Math.sin(a) * r]);
    }
    addPoly(pts, [0.05, 0.08, 0.05], { alpha: alpha * (1 - night * 0.6), normal: [0, 1, 0] });
  }

  // Terrain + water, with a breathing foam ring at each shoreline.
  for (const q of terrainQuads) {
    if (Math.hypot(q.cx - eye[0], q.cz - eye[2]) > 215) continue;
    addPoly(q.pts, q.col, { normal: [0, 1, 0] });
  }
  const waterCol = mix(rgb('#2e7fb8'), sky.horizon, 0.35);
  const sparkle = 0.5 + 0.5 * Math.sin(S.t * 1.6);
  function waterDisc(cx, cz, rx, rz, y) {
    const pts = [], foam = [];
    const breathe = 1 + Math.sin(S.t * 0.9 + cx) * 0.012;
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      pts.push([cx + Math.cos(a) * rx, y, cz + Math.sin(a) * rz]);
      foam.push([cx + Math.cos(a) * rx * breathe, y + 0.04, cz + Math.sin(a) * rz * breathe]);
    }
    addPoly(foam, [0.92, 0.97, 1], { alpha: 0.35, normal: [0, 1, 0] });
    addPoly(pts, mix(waterCol, [1, 1, 1], sparkle * 0.08), { alpha: 0.88, normal: [0, 1, 0] });
  }
  waterDisc(74, 38, 34, 29, WORLD.waterY);
  waterDisc(0, 152, 190, 46, WORLD.waterY - 0.05);
  waterDisc(-104, 118, 60, 34, WORLD.waterY - 0.05);

  // --- props --------------------------------------------------------------
  const windowGlow = mix(rgb('#3a4a5a'), rgb('#ffd98a'), Math.min(1, night * 1.6 + 0.12));
  function drawHouse(p, big = false) {
    const s = p.s * (big ? 1.5 : 1);
    const wall = mix(rgb('#f0e2c8'), rgb('#d9b48f'), p.tone);
    blobShadow(p.x, p.z, 4.4 * s, 0.16);
    addBox(p.x, p.y - 0.15, p.z, 5.9 * s, 0.5 * s, 4.9 * s, p.face || 0, rgb('#9a8a7a')); // stone footing
    addBox(p.x, p.y, p.z, 5.6 * s, 3.1 * s, 4.6 * s, p.face || 0, wall);
    addRoof(p.x, p.y + 3.1 * s, p.z, 6.6 * s, 2.3 * s, 5.6 * s, p.face || 0, rgb(p.roof || '#b9552f'));
    const f = p.face || 0;
    const put = (lx, ly, w, h, col, glow) => {
      const [rx, rz] = rotY(lx, 2.36 * s, f);
      const [rx2, rz2] = rotY(lx + w, 2.36 * s, f);
      addPoly([
        [p.x + rx, p.y + ly, p.z + rz], [p.x + rx2, p.y + ly, p.z + rz2],
        [p.x + rx2, p.y + ly + h, p.z + rz2], [p.x + rx, p.y + ly + h, p.z + rz],
      ], col, { glow });
    };
    put(-0.5 * s, 0, 1 * s, 1.9 * s, rgb('#6b4630'));
    put(-0.62 * s, 1.92 * s, 1.24 * s, 0.18 * s, rgb('#8a6544'));       // lintel
    for (const wx of [-2.1, 1.15]) {
      put((wx - 0.1) * s, 1.4 * s, 1.15 * s, 1.15 * s, rgb('#6b4630')); // frame
      put(wx * s, 1.5 * s, 0.95 * s, 0.95 * s, windowGlow, night > 0.25);
      put((wx + 0.42) * s, 1.5 * s, 0.11 * s, 0.95 * s, rgb('#6b4630')); // mullion
    }
    for (const sgn of [-1, 1]) {
      const [ax, az] = rotY(sgn * 2.86 * s, -0.7 * s, f);
      const [bx, bz] = rotY(sgn * 2.86 * s, 0.55 * s, f);
      addPoly([
        [p.x + ax, p.y + 1.5 * s, p.z + az], [p.x + bx, p.y + 1.5 * s, p.z + bz],
        [p.x + bx, p.y + 2.45 * s, p.z + bz], [p.x + ax, p.y + 2.45 * s, p.z + az],
      ], windowGlow, { glow: night > 0.25 });
    }
    const [chx, chz] = rotY(1.7 * s, 0, f);
    addBox(p.x + chx, p.y + 4.4 * s, p.z + chz, 0.7 * s, 1.4 * s, 0.7 * s, f, rgb('#9a8a7a'));
  }
  for (const p of S.props) {
    const dist = Math.hypot(p.x - eye[0], p.z - eye[2]);
    if (dist > 190) continue;
    if ((p.kind === 'tree' || p.kind === 'pine' || p.kind === 'bush') && dist > 138) continue;
    if ((p.kind === 'flowers' || p.kind === 'reeds' || p.kind === 'fence' || p.kind === 'mushroom') && dist > 78) continue;
    const s = p.s;
    switch (p.kind) {
      case 'house': drawHouse(p); break;
      case 'hall': drawHouse(p, true); break;
      case 'barn': {
        blobShadow(p.x, p.z, 6, 0.16);
        addBox(p.x, p.y, p.z, 8 * s, 4 * s, 6 * s, p.face, rgb('#a84a38'));
        addRoof(p.x, p.y + 4 * s, p.z, 9 * s, 2.8 * s, 7 * s, p.face, rgb('#6e4a35'));
        const [dx, dz] = rotY(0, 3.06 * s, p.face);                    // big barn door
        addBox(p.x + dx, p.y, p.z + dz, 2.6 * s, 3 * s, 0.18, p.face, rgb('#7a3a2c'));
        break;
      }
      case 'windmill': {
        blobShadow(p.x, p.z, 3.4, 0.16);
        addCylinder(p.x, p.y, p.z, 2.2 * s, 8.5 * s, rgb('#e8dcc2'), 8, 1.5 * s);
        addCone(p.x, p.y + 8.5 * s, p.z, 2.1 * s, 2.4 * s, rgb('#8a5a3b'), 8);
        addBox(p.x - 1.4 * s, p.y, p.z + 1.4 * s, 1 * s, 2 * s, 0.2, 0.78, rgb('#6b4630'));
        const hub = [p.x - 1.9 * s, p.y + 8 * s, p.z + 1.9 * s];
        for (let i = 0; i < 4; i++) {
          const a = S.t * 0.45 + i * Math.PI / 2;
          const tip = [hub[0] + Math.cos(a) * 4.6 * s, hub[1] + Math.sin(a) * 4.6 * s, hub[2]];
          const side = [hub[0] + Math.cos(a + 0.32) * 4.2 * s, hub[1] + Math.sin(a + 0.32) * 4.2 * s, hub[2]];
          addPoly([hub, tip, side], rgb('#f4ead2'), { normal: [-0.5, 0.25, 0.85] });
        }
        addBox(hub[0], hub[1] - 0.3, hub[2], 0.6, 0.6, 0.6, 0, rgb('#6b4630'));
        break;
      }
      case 'lighthouse': {
        blobShadow(p.x, p.z, 4, 0.16);
        for (let i = 0; i < 5; i++) {
          addCylinder(p.x, p.y + i * 3.1, p.z, 2.5 - i * 0.22, 3.1,
            i % 2 ? rgb('#e8e3d5') : rgb('#c0453a'), 10, 2.28 - i * 0.22);
        }
        addCylinder(p.x, p.y + 15.5, p.z, 2.1, 0.35, rgb('#2e3a4a'), 10);  // gallery deck
        addCylinder(p.x, p.y + 15.85, p.z, 1.7, 1.8, rgb('#2e3a4a'), 8);
        addCone(p.x, p.y + 17.65, p.z, 2, 1.8, rgb('#2e3a4a'), 8);
        addCylinder(p.x, p.y + 16.25, p.z, 1.15, 1.1, rgb('#ffe9a8'), 8);
        break;
      }
      case 'shrine': {
        blobShadow(p.x, p.z, 4.6, 0.18);
        addCylinder(p.x, p.y, p.z, 3, 7.5, rgb('#8d8578'), 8, 2.4);
        addCone(p.x, p.y + 7.5, p.z, 3.4, 3, rgb('#5b4a8a'), 8);
        addCylinder(p.x, p.y + 10.2, p.z, 0.28, 1.6, rgb('#ffb36b'), 6);
        for (const sgn of [-1, 1]) {                                    // prayer banners
          const flap = Math.sin(S.t * 2.4 + sgn) * 0.18;
          addPoly([
            [p.x + sgn * 2.6, p.y + 6.8, p.z], [p.x + sgn * 3.5, p.y + 6.5, p.z + flap],
            [p.x + sgn * 3.4, p.y + 4.4, p.z + flap], [p.x + sgn * 2.6, p.y + 4.6, p.z],
          ], rgb(sgn < 0 ? '#c94f6d' : '#3e7ea6'), { normal: [0, 0.2, 1] });
        }
        break;
      }
      case 'beacon': {
        addCylinder(p.x, p.y, p.z, 1.5, 1.1, rgb('#6e6257'), 8, 1.9);
        if (S.beaconLit) {
          const flick = 0.85 + 0.3 * Math.sin(S.t * 11) * Math.sin(S.t * 7.3);
          addCone(p.x, p.y + 1, p.z, 1.25, 3.4 * flick, rgb('#ff9a3c'), 8, true);
          addCone(p.x, p.y + 1.1, p.z, 0.75, 2.5 * flick, rgb('#ffd98a'), 8, true);
        } else {
          addCylinder(p.x, p.y + 1, p.z, 1.2, 0.35, rgb('#3a332c'), 8);
        }
        break;
      }
      case 'standingStone':
        addBox(p.x, p.y - 0.3, p.z, 1.1 * s, 3.4 * s, 0.7 * s, p.rot, rgb('#7d766c'));
        break;
      case 'column':
        addCylinder(p.x, p.y, p.z, 0.75, 5.2 * s, rgb('#cfc4ae'), 8);
        addBox(p.x, p.y + 5.2 * s, p.z, 1.9, 0.5, 1.9, p.rot, rgb('#bfb298'));
        break;
      case 'arch': {
        const [ax, az] = rotY(3.4, 0, p.face);
        addCylinder(p.x - ax, p.y, p.z - az, 0.8, 6, rgb('#cfc4ae'), 8);
        addCylinder(p.x + ax, p.y, p.z + az, 0.8, 6, rgb('#cfc4ae'), 8);
        addBox(p.x, p.y + 6, p.z, 8.6, 0.9, 1.8, p.face, rgb('#bfb298'));
        break;
      }
      case 'stall': {
        addBox(p.x, p.y, p.z, 2.6, 1.1, 1.8, p.face, rgb('#8a6544'));
        addRoof(p.x, p.y + 2.2, p.z, 3.2, 0.9, 2.4, p.face,
          [rgb('#c94f6d'), rgb('#3e7ea6'), rgb('#e8a13c'), rgb('#5d8a4a')][Math.floor(p.tone * 4)]);
        for (const sx of [-1.2, 1.2]) {
          const [rx, rz] = rotY(sx, 0, p.face);
          addCylinder(p.x + rx, p.y, p.z + rz, 0.09, 2.2, rgb('#6b4630'), 5);
        }
        for (let i = 0; i < 5; i++) {
          const [rx, rz] = rotY(-1 + i * 0.5, 0.4, p.face);
          addCone(p.x + rx, p.y + 1.1, p.z + rz, 0.32, 0.4,
            [rgb('#e84a4a'), rgb('#f2a13c'), rgb('#8ac94f')][i % 3], 6);
        }
        break;
      }
      case 'well':
        addCylinder(p.x, p.y, p.z, 1.15, 1, rgb('#8d8578'), 9, 1.25);
        addRoof(p.x, p.y + 2.5, p.z, 2.8, 0.9, 2.2, 0.4, rgb('#b9552f'));
        for (const sx of [-1.1, 1.1]) addCylinder(p.x + sx, p.y, p.z, 0.1, 2.6, rgb('#6b4630'), 5);
        addBox(p.x + 0.5, p.y + 1.15, p.z, 0.55, 0.5, 0.55, 0.4, rgb('#8a6544')); // bucket
        break;
      case 'signpost': {
        addCylinder(p.x, p.y, p.z, 0.13, 3.4, rgb('#6b4630'), 6);
        addBox(p.x, p.y + 2.55, p.z, 2.5, 0.55, 0.14, p.face, rgb('#a8744c'));
        addBox(p.x, p.y + 1.85, p.z, 2.1, 0.5, 0.14, p.face + 1.9, rgb('#8a6544'));
        addCone(p.x, p.y + 3.4, p.z, 0.4, 0.5, rgb('#b9552f'), 4);
        break;
      }
      case 'banner': {
        addCylinder(p.x, p.y, p.z, 0.11, 5.2, rgb('#6b4630'), 6);
        const flap = Math.sin(S.t * 2.8 + p.x) * 0.3;
        const [fx, fz] = rotY(1.5, 0, p.face);
        addPoly([
          [p.x, p.y + 5.1, p.z], [p.x + fx, p.y + 4.85, p.z + fz + flap * 0.3],
          [p.x + fx * 0.92, p.y + 3.9, p.z + fz * 0.92], [p.x, p.y + 4.1, p.z],
        ], rgb(p.tone < 0.5 ? '#c94f6d' : '#e8a13c'), { normal: [0, 0.2, 1] });
        addBox(p.x, p.y + 4.55, p.z, 0.34, 0.4, 0.34, p.face, rgb('#ffe9a8'));
        break;
      }
      case 'scarecrow': {
        addCylinder(p.x, p.y, p.z, 0.1, 3, rgb('#6b4630'), 5);
        addBox(p.x, p.y + 1.55, p.z, 2.2, 0.22, 0.22, p.face, rgb('#6b4630'));
        addBox(p.x, p.y + 1.1, p.z, 0.85, 1.5, 0.5, p.face, rgb('#3e7ea6'));
        addCylinder(p.x, p.y + 2.65, p.z, 0.38, 0.5, rgb('#e3c169'), 7);
        addCylinder(p.x, p.y + 3.05, p.z, 0.62, 0.1, rgb('#c9a06b'), 8);
        break;
      }
      case 'barrel':
        addCylinder(p.x, p.y, p.z, 0.52, 1.05, rgb('#8a6544'), 8, 0.46);
        addCylinder(p.x, p.y + 0.42, p.z, 0.56, 0.14, rgb('#5d4030'), 8);
        break;
      case 'mushroom': {
        addCylinder(p.x, p.y, p.z, 0.14 * s, 0.5 * s, rgb('#f0e2c8'), 6);
        addCone(p.x, p.y + 0.45 * s, p.z, 0.45 * s, 0.4 * s, rgb('#c94f4f'), 7);
        break;
      }
      case 'dock': {
        const y = Math.max(p.y, WORLD.waterY) + 0.55;
        addBox(p.x, y - 0.25, p.z, 3.4, 0.28, 2.6, p.face, rgb('#9a744e'));
        for (const [ox, oz] of [[-1.4, -1], [1.4, -1], [-1.4, 1], [1.4, 1]]) {
          const [rx, rz] = rotY(ox, oz, p.face);
          addCylinder(p.x + rx, y - 1.6, p.z + rz, 0.14, 1.7, rgb('#6e5138'), 5);
        }
        break;
      }
      case 'boat': {
        const bob = Math.sin(S.t * 1.3 + p.x) * 0.12;
        const y = WORLD.waterY + 0.15 + bob;
        addBox(p.x, y, p.z, 4.6 * s, 0.9 * s, 1.9 * s, p.face, rgb('#7a4a35'));
        addBox(p.x, y + 0.85 * s, p.z, 4 * s, 0.22 * s, 1.5 * s, p.face, rgb('#c9a06b'));
        const [mx, mz] = rotY(0.4, 0, p.face);
        addCylinder(p.x + mx, y + 0.9, p.z + mz, 0.09, 3.6 * s, rgb('#6b4630'), 5);
        const sailTop = [p.x + mx, y + 4.3 * s, p.z + mz];
        const [sx, sz] = rotY(-1.9 * s, 0, p.face);
        addPoly([sailTop, [p.x + mx, y + 1.1, p.z + mz], [p.x + sx, y + 1.2, p.z + sz]], rgb('#f4ead2'));
        break;
      }
      case 'pine': {
        const sway = Math.sin(S.t * 0.9 + p.x * 0.7 + p.z) * 0.05;
        addCylinder(p.x, p.y, p.z, 0.24 * s, 1.8 * s, rgb('#5d4030'), 6);
        const greens = ['#2e6b4a', '#357a52', '#2a5f42'];
        addCone(p.x + sway, p.y + 1.3 * s, p.z, 1.9 * s, 3.4 * s, rgb(greens[Math.floor(p.tone * 3)]), 7);
        addCone(p.x + sway * 1.6, p.y + 3.1 * s, p.z, 1.35 * s, 2.8 * s, rgb(greens[(Math.floor(p.tone * 3) + 1) % 3]), 7);
        addCone(p.x + sway * 2.2, p.y + 4.8 * s, p.z, 0.8 * s, 2.1 * s, rgb('#3f8a5c'), 7);
        break;
      }
      case 'tree': {
        const sway = Math.sin(S.t * 0.8 + p.x + p.z * 0.6) * 0.07;
        addCylinder(p.x, p.y, p.z, 0.3 * s, 2.4 * s, rgb('#6b4630'), 6);
        const leaf = ['#5da24e', '#6fb457', '#4c9450', '#7ab648'][Math.floor(p.tone * 4)];
        addCone(p.x + sway, p.y + 1.9 * s, p.z, 2.3 * s, 2.6 * s, rgb(leaf), 8);
        addCone(p.x + sway * 1.5, p.y + 3.4 * s, p.z, 1.6 * s, 2.2 * s, mix(rgb(leaf), [1, 1, 0.6], 0.14), 8);
        // A few fruit dots so orchard trees read up close.
        if (dist < 55) for (let i = 0; i < 4; i++) {
          const a = p.rot + i * 1.7;
          addCone(p.x + Math.cos(a) * 1.5 * s, p.y + 2.7 * s, p.z + Math.sin(a) * 1.5 * s,
            0.2, 0.35, rgb('#e84a4a'), 5);
        }
        break;
      }
      case 'rock':
        addCone(p.x, p.y - 0.2, p.z, 1.25 * s, 1.5 * s, rgb('#8d8a92'), 6);
        addCone(p.x + 0.5 * s, p.y - 0.15, p.z + 0.3 * s, 0.7 * s, 0.9 * s, rgb('#7d7a84'), 5);
        break;
      case 'bush':
        addCone(p.x, p.y, p.z, 1 * s, 1.1 * s, rgb('#4c9450'), 7);
        addCone(p.x + 0.4 * s, p.y + 0.5 * s, p.z, 0.55 * s, 0.7 * s, rgb('#5da24e'), 6);
        break;
      case 'flowers': {
        if (dist > 70) break;
        const cols = ['#ff7fa5', '#ffd166', '#ffffff', '#b388ff'];
        for (let i = 0; i < 6; i++) {
          const fx = p.x + Math.sin(i * 2.4 + p.rot) * 1.1, fz = p.z + Math.cos(i * 2.1) * 1.1;
          addCone(fx, heightAt(fx, fz), fz, 0.22, 0.55, rgb(cols[(i + Math.floor(p.tone * 4)) % 4]), 5);
        }
        break;
      }
      case 'reeds':
        for (let i = 0; i < 4; i++) {
          addCone(p.x + Math.sin(i * 1.9) * 0.5, Math.max(p.y, 0), p.z + Math.cos(i * 1.9) * 0.5,
            0.16, 1.7 * s, rgb('#6a9a5a'), 4);
        }
        break;
      case 'hay':
        addCone(p.x, p.y, p.z, 1.5 * s, 2 * s, rgb('#e3c169'), 8);
        addCylinder(p.x, p.y + 0.8 * s, p.z, 1.05 * s, 0.18, rgb('#c9a64f'), 8);
        break;
      case 'fence':
        addBox(p.x, p.y + 0.45, p.z, 2.7, 0.16, 0.14, p.face, rgb('#8a6544'));
        addBox(p.x, p.y + 0.95, p.z, 2.7, 0.16, 0.14, p.face, rgb('#8a6544'));
        addCylinder(p.x, p.y, p.z, 0.11, 1.25, rgb('#6e5138'), 5);
        break;
      case 'crate':
        addBox(p.x, p.y, p.z, 1.1 * s, 1.1 * s, 1.1 * s, p.rot, rgb('#b08a5a'));
        addBox(p.x, p.y + 0.48 * s, p.z, 1.16 * s, 0.16 * s, 1.16 * s, p.rot, rgb('#8a6544'));
        break;
      case 'lanternPost': {
        addCylinder(p.x, p.y, p.z, 0.11, 3.1, rgb('#4a3a30'), 5);
        const lit = night > 0.12;
        addBox(p.x, p.y + 3.05, p.z, 0.52, 0.62, 0.52, p.rot, lit ? rgb('#ffd98a') : rgb('#cfe0e8'));
        addCone(p.x, p.y + 3.67, p.z, 0.48, 0.4, rgb('#3a2f2a'), 4);
        if (lit) addCone(p.x, p.y + 2.2, p.z, 1.15, 1.6, rgb('#ffdf9e'), 7, true, 0.16); // halo cone
        break;
      }
      default: break; // the cart is drawn with the player
    }
  }

  // --- characters ---------------------------------------------------------
  function drawPerson(x, y, z, yaw, cloakHex, hatHex, walk, moving, isPlayer, wave = 0) {
    blobShadow(x, z, 0.85, 0.3);
    const swing = moving ? Math.sin(walk) * 0.55 : 0;
    const bob = moving ? Math.abs(Math.sin(walk)) * 0.14 : Math.sin(S.t * 1.8 + x) * 0.03;
    const f = [Math.sin(yaw), Math.cos(yaw)];
    const side = [f[1], -f[0]];
    for (const sgn of [-1, 1]) {
      const lx = x + side[0] * 0.24 * sgn + f[0] * swing * sgn * 0.5;
      const lz = z + side[1] * 0.24 * sgn + f[1] * swing * sgn * 0.5;
      addBox(lx, y + 0.12, lz, 0.34, 0.85, 0.34, yaw, rgb('#4a3b4f'));
      addBox(lx + f[0] * 0.14, y, lz + f[1] * 0.14, 0.38, 0.18, 0.55, yaw, rgb('#33261f'));
    }
    addCylinder(x, y + 0.8 + bob, z, 0.62, 1.25, rgb(cloakHex), 8, 0.42);
    addCylinder(x, y + 1.28 + bob, z, 0.52, 0.3, rgb('#ffd166'), 8, 0.48);
    addCylinder(x, y + 1.92 + bob, z, 0.46, 0.24, mix(rgb(cloakHex), [1, 1, 1], 0.35), 8, 0.4); // scarf
    for (const sgn of [-1, 1]) {
      // The quest target waves one arm as the courier approaches.
      const waving = sgn === 1 && wave > 0;
      const lift = waving ? wave * (1.15 + Math.sin(S.t * 7) * 0.22) : 0;
      const ax = x + side[0] * (0.62 + lift * 0.35) * sgn - f[0] * swing * sgn * 0.45;
      const az = z + side[1] * (0.62 + lift * 0.35) * sgn - f[1] * swing * sgn * 0.45;
      addBox(ax, y + 1.05 + bob + lift, az, 0.3, 0.95, 0.3, yaw, mix(rgb(cloakHex), [0, 0, 0], 0.18));
    }
    addCylinder(x, y + 2.02 + bob, z, 0.4, 0.62, rgb('#f2c49b'), 8);
    addCylinder(x, y + 2.52 + bob, z, 0.72, 0.12, rgb(hatHex), 9);
    addCylinder(x, y + 2.6 + bob, z, 0.42, 0.42, rgb(hatHex), 8, 0.34);
    addCylinder(x, y + 2.58 + bob, z, 0.45, 0.14, rgb(cloakHex), 8);   // hat band
    if (isPlayer) {
      const lx = x + side[0] * 0.95 - f[0] * swing * 0.45;
      const lz = z + side[1] * 0.95 - f[1] * swing * 0.45;
      addBox(lx, y + 0.78 + bob, lz, 0.4, 0.5, 0.4, yaw, rgb('#ffe9a8'));
      addCone(lx, y + 1.28 + bob, lz, 0.36, 0.3, rgb('#3a2f2a'), 4);
      if (S.carrying) {
        addBox(x - f[0] * 0.55, y + 1.25 + bob, z - f[1] * 0.55, 0.85, 0.85, 0.5, yaw, rgb('#c9a06b'));
        addBox(x - f[0] * 0.56, y + 1.6 + bob, z - f[1] * 0.56, 0.9, 0.16, 0.54, yaw, rgb('#c94f6d'));
        addBox(x - f[0] * 0.57, y + 1.25 + bob, z - f[1] * 0.57, 0.16, 0.85, 0.56, yaw, rgb('#c94f6d'));
      }
    }
  }

  function drawDeer(d) {
    blobShadow(d.x, d.z, 1.1, 0.26);
    const y = heightAt(d.x, d.z);
    const f = [Math.sin(d.yaw), Math.cos(d.yaw)];
    const side = [f[1], -f[0]];
    const graze = d.state === 'graze' ? (Math.sin(S.t * 0.9 + d.seed) * 0.5 + 0.5) * (1 - (d.alert || 0)) : 0;
    const run = d.state === 'flee' ? Math.sin(S.t * 13 + d.seed) * 0.5 : 0;
    const hop = d.state === 'flee' ? Math.abs(Math.sin(S.t * 13 + d.seed)) * 0.32 : 0;
    addBox(d.x, y + 0.92 + hop, d.z, 0.78, 0.82, 1.85, d.yaw, rgb('#a8744c'));
    addBox(d.x + f[0] * 0.72, y + 1.02 + hop, d.z + f[1] * 0.72, 0.66, 0.72, 0.7, d.yaw, rgb('#b98a5e'));
    addBox(d.x - f[0] * 0.78, y + 1.0 + hop, d.z - f[1] * 0.78, 0.7, 0.76, 0.62, d.yaw, rgb('#9c6a44'));
    addBox(d.x, y + 0.86 + hop, d.z, 0.82, 0.24, 1.6, d.yaw, rgb('#e8d9bc'));
    // Pale spots along the flank, visible when a deer turns side-on.
    for (let i = 0; i < 4; i++) {
      const along = -0.55 + i * 0.38;
      for (const sgn of [-1, 1]) {
        addBox(d.x + f[0] * along + side[0] * 0.41 * sgn,
          y + 1.32 + hop + (i % 2) * 0.18,
          d.z + f[1] * along + side[1] * 0.41 * sgn,
          0.16, 0.16, 0.16, d.yaw, rgb('#f4ead2'));
      }
    }
    for (const [sx, sz] of [[-0.28, -0.68], [0.28, -0.68], [-0.28, 0.68], [0.28, 0.68]]) {
      const lx = d.x + side[0] * sx + f[0] * (sz + run * Math.sign(sz));
      const lz = d.z + side[1] * sx + f[1] * (sz + run * Math.sign(sz));
      addBox(lx, y + hop * 0.4, lz, 0.22, 0.98, 0.22, d.yaw, rgb('#8a5f3d'));
      addBox(lx, y, lz, 0.26, 0.16, 0.3, d.yaw, rgb('#4a3527'));
    }
    const neckY = y + 1.62 - graze * 0.72 + hop;
    const nx = d.x + f[0] * (1.02 + graze * 0.22), nz = d.z + f[1] * (1.02 + graze * 0.22);
    addBox(nx, neckY - 0.42, nz, 0.44, 0.85, 0.5, d.yaw, rgb('#a8744c'));
    const hx = d.x + f[0] * (1.38 + graze * 0.34), hz = d.z + f[1] * (1.38 + graze * 0.34);
    const headY = neckY + 0.28;
    addBox(hx, headY, hz, 0.46, 0.5, 0.78, d.yaw, rgb('#b98a5e'));
    addBox(hx + f[0] * 0.48, headY - 0.06, hz + f[1] * 0.48, 0.32, 0.34, 0.42, d.yaw, rgb('#e8d9bc'));
    const earLift = (d.alert || 0) * 0.22;      // ears prick up when alert
    for (const sgn of [-1, 1]) {
      addCone(hx + side[0] * 0.42 * sgn, headY + 0.34 + earLift, hz + side[1] * 0.42 * sgn,
        0.16, 0.42, rgb('#c9a06b'), 4);
      addCone(hx + side[0] * 0.2 * sgn, headY + 0.48, hz + side[1] * 0.2 * sgn,
        0.09, 0.95, rgb('#e8dcc2'), 4);
      addCone(hx + side[0] * 0.34 * sgn + f[0] * 0.12, headY + 0.95,
        hz + side[1] * 0.34 * sgn + f[1] * 0.12, 0.06, 0.55, rgb('#e8dcc2'), 4);
    }
    addCone(d.x - f[0] * 1.12, y + 1.42 + hop, d.z - f[1] * 1.12, 0.26, 0.55, rgb('#f4ead2'), 5);
  }
  for (const d of S.deer) {
    if (Math.hypot(d.x - eye[0], d.z - eye[2]) < 150) drawDeer(d);
  }
  for (const npc of S.npcs) {
    if (Math.hypot(npc.x - eye[0], npc.z - eye[2]) > 170) continue;
    drawPerson(npc.x, heightAt(npc.x, npc.z), npc.z, npc.yaw, npc.cloak, npc.hat,
      npc.walk, npc.moving, false, npc.wave || 0);
  }

  // The wind cart: spoked wheels, a bench, a sail that catches the vale
  // wind, and lanterns front and back. The player's ride across the map.
  function drawCart(cart) {
    const { x, z, yaw } = cart;
    const y = heightAt(x, z);
    blobShadow(x, z, 2.1, 0.28);
    const f = [Math.sin(yaw), Math.cos(yaw)];
    const side = [f[1], -f[0]];
    addBox(x, y + 0.95, z, 2.5, 0.34, 3.6, yaw, rgb('#8a5a3b'));
    addBox(x - f[0] * 1.2, y + 1.45, z - f[1] * 1.2, 2.3, 0.75, 0.5, yaw, rgb('#a8744c'));
    addBox(x + f[0] * 1.55, y + 1.3, z + f[1] * 1.55, 2.3, 0.55, 0.4, yaw, rgb('#a8744c'));
    for (const sgn of [-1, 1]) {
      const wx = x + side[0] * 1.45 * sgn, wz = z + side[1] * 1.45 * sgn;
      const pts = [];
      for (let i = 0; i < 8; i++) {
        const a = cart.wheel + (i / 8) * Math.PI * 2;
        pts.push([wx + f[0] * Math.cos(a) * 1.05, y + 1.05 + Math.sin(a) * 1.05, wz + f[1] * Math.cos(a) * 1.05]);
      }
      addPoly(pts, rgb('#7d5233'), { normal: [side[0] * sgn, 0.2, side[1] * sgn] });
      // Spokes: pale bars across the wheel face, turning with it.
      for (let i = 0; i < 4; i++) {
        const a = cart.wheel + i * Math.PI / 4;
        const ox = side[0] * 0.09 * sgn, oz = side[1] * 0.09 * sgn;
        addPoly([
          [wx + ox - f[0] * Math.cos(a) * 0.95, y + 1.05 - Math.sin(a) * 0.95, wz + oz - f[1] * Math.cos(a) * 0.95],
          [wx + ox + f[0] * Math.cos(a) * 0.95, y + 1.05 + Math.sin(a) * 0.95, wz + oz + f[1] * Math.cos(a) * 0.95],
          [wx + ox + f[0] * Math.cos(a + 0.14) * 0.95, y + 1.05 + Math.sin(a + 0.14) * 0.95, wz + oz + f[1] * Math.cos(a + 0.14) * 0.95],
        ], rgb('#c9a06b'), { normal: [side[0] * sgn, 0.2, side[1] * sgn] });
      }
      addBox(wx, y + 0.85, wz, 0.42, 0.42, 0.42, yaw, rgb('#c9a06b'));
    }
    const mx = x + f[0] * 0.7, mz = z + f[1] * 0.7;
    addCylinder(mx, y + 1.4, mz, 0.11, 4.4, rgb('#6b4630'), 6);
    const belly = 0.55 + Math.sin(S.t * 2.2) * 0.14 + (S.riding ? 0.35 : 0);
    const top = [mx, y + 5.7, mz];
    const foot = [mx - f[0] * 2.3, y + 2.1, mz - f[1] * 2.3];
    const mid = [mx - f[0] * 1.15 + side[0] * belly, y + 3.9, mz - f[1] * 1.15 + side[1] * belly];
    addPoly([top, foot, mid], rgb('#f6e7c8'), { normal: [side[0], 0.3, side[1]] });
    addPoly([top, [mx, y + 2.1, mz], foot], mix(rgb('#f6e7c8'), rgb('#e2703a'), 0.25),
      { normal: [side[0], 0.3, side[1]] });
    addCone(mid[0], mid[1] - 0.4, mid[2], 0.5, 0.8, rgb('#e2703a'), 8);
    // Pennant at the masthead, streaming with speed.
    const stream = 0.7 + (cart.speed || 0) * 0.05;
    addPoly([
      [mx, y + 5.85, mz],
      [mx - f[0] * stream, y + 5.62, mz - f[1] * stream],
      [mx, y + 5.42, mz],
    ], rgb('#c94f6d'), { normal: [side[0], 0.3, side[1]] });
    for (const sgn of [-1, 1]) {
      const lx = x + side[0] * 1.25 * sgn + f[0] * 1.8;
      const lz = z + side[1] * 1.25 * sgn + f[1] * 1.8;
      addBox(lx, y + 1.75, lz, 0.42, 0.52, 0.42, yaw, rgb('#ffe9a8'));
    }
  }
  drawCart(S.cart);
  if (!S.riding) {
    drawPerson(S.player.x, S.player.y, S.player.z, S.player.yaw,
      '#d94f3d', '#f2d492', S.player.walk, S.player.moving, true);
  } else {
    const c = S.cart;
    const f = [Math.sin(c.yaw), Math.cos(c.yaw)];
    drawPerson(c.x - f[0] * 1.15, heightAt(c.x, c.z) + 1.15, c.z - f[1] * 1.15,
      c.yaw, '#d94f3d', '#f2d492', 0, false, true);
  }

  // Star shards: spinning crystals over a soft halo disc and a light
  // pillar, so a shard glints across a field without a HUD marker.
  for (const sh of S.shards) {
    if (sh.taken) continue;
    if (Math.hypot(sh.x - eye[0], sh.z - eye[2]) > 170) continue;
    const y = sh.y + 1.7 + Math.sin(S.t * 2.2 + sh.id * 1.7) * 0.35;
    const halo = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + S.t * 0.6;
      halo.push([sh.x + Math.cos(a) * 1.5, sh.y + 0.25, sh.z + Math.sin(a) * 1.5]);
    }
    addPoly(halo, rgb('#ffe27a'), { alpha: 0.3, glow: true, normal: [0, 1, 0] });
    addCone(sh.x, y, sh.z, 0.55, 1.5, rgb('#ffe27a'), 4, true);
    addCone(sh.x, y, sh.z, 0.55, -1.1, rgb('#f2a13c'), 4, true);
  }

  // --- paint, far to near, with fog --------------------------------------
  polys.sort((a, b) => b.depth - a.depth);
  for (const poly of polys) {
    const screen = [];
    let behind = false;
    for (const p of poly.pts) {
      const s = project(p);
      if (!s) { behind = true; break; }
      screen.push(s);
    }
    if (behind) continue;
    const fogT = Math.min(1, Math.max(0, (poly.depth - 70) / 150));
    const col = poly.glow ? poly.col : mix(poly.col, sky.fog, fogT * 0.82);
    ctx.fillStyle = css(col, poly.alpha);
    ctx.beginPath();
    ctx.moveTo(screen[0][0], screen[0][1]);
    for (let i = 1; i < screen.length; i++) ctx.lineTo(screen[i][0], screen[i][1]);
    ctx.closePath();
    ctx.fill();
  }

  // Birds: two-stroke wings wheeling over the lake and fields, banked.
  ctx.strokeStyle = `rgba(30,40,60,${0.75 - night * 0.5})`;
  ctx.lineWidth = 2.4;
  for (const b of S.birds) {
    const s = project([b.x, b.y, b.z]);
    if (!s || s[2] > 190) continue;
    const flap = Math.sin(S.t * 9 + b.seed) * 0.55;
    const w = Math.max(4, 130 / s[2]);
    const bank = (b.bank || 0) * w;
    ctx.beginPath();
    ctx.moveTo(s[0] - w, s[1] - flap * w * 0.6 + bank);
    ctx.lineTo(s[0], s[1]);
    ctx.lineTo(s[0] + w, s[1] - flap * w * 0.6 - bank);
    ctx.stroke();
  }

  // Floating markers: quest target, NPC names, landmark names.
  ctx.textAlign = 'center';
  function marker(x, y, z, text, color, size = 30) {
    const s = project([x, y, z]);
    if (!s || s[2] > 200 || s[1] < 96 || s[1] > H - 30 || s[0] < 90 || s[0] > W - 90) return;
    ctx.font = `900 ${size}px Georgia, serif`;
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(20,16,10,0.75)';
    ctx.strokeText(text, s[0], s[1]);
    ctx.fillStyle = color;
    ctx.fillText(text, s[0], s[1]);
  }
  if (S.questTarget && S.mode === 'play') {
    const t = S.questTarget;
    const bounce = Math.sin(S.t * 3.2) * 0.45;
    marker(t.x, heightAt(t.x, t.z) + 6.4 + bounce, t.z, '▼', '#ffd166', 34);
    marker(t.x, heightAt(t.x, t.z) + 7.6 + bounce, t.z, '!', '#ffffff', 30);
  }
  for (const npc of S.npcs) {
    const d = Math.hypot(npc.x - S.player.x, npc.z - S.player.z);
    if (S.mode !== 'title' && d < 26) marker(npc.x, heightAt(npc.x, npc.z) + 4.1, npc.z, npc.name, '#fff6dd', 19);
  }
  for (const lm of S.mode === 'title' ? [] : LANDMARKS) {
    const d = Math.hypot(lm.x - S.player.x, lm.z - S.player.z);
    if (d > 34 && d < 165) {
      marker(lm.x, heightAt(lm.x, lm.z) + 13, lm.z, `${lm.icon} ${lm.name}`, 'rgba(255,246,221,0.92)', 20);
    }
  }
  if (S.waypoint) {
    const w = S.waypoint;
    marker(w.x, heightAt(w.x, w.z) + 3.6 + Math.sin(S.t * 4) * 0.3, w.z, '⚑', '#7fe0a8', 30);
  }

  for (const pt of S.particles) {
    const s = project([pt.x, pt.y, pt.z]);
    if (!s) continue;
    const pulse = pt.kind === 'firefly' ? 0.55 + 0.45 * Math.sin(S.t * 4 + (pt.seed || 0)) : 1;
    const r = Math.max(1.2, pt.size * 90 / s[2]) * pulse;
    ctx.fillStyle = pt.color;
    ctx.globalAlpha = Math.min(1, pt.life) * 0.9 * pulse;
    ctx.beginPath();
    ctx.arc(s[0], s[1], r, 0, 7);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  if (night > 0.3) {
    const lamp = project([-56, heightAt(-56, 102) + 16.9, 102]);
    if (lamp) {
      const a = S.t * 0.5;
      const end = project([-56 + Math.cos(a) * 70, 2, 102 + Math.sin(a) * 70]);
      if (end) {
        const beam = ctx.createLinearGradient(lamp[0], lamp[1], end[0], end[1]);
        beam.addColorStop(0, `rgba(255,233,168,${0.4 * night})`);
        beam.addColorStop(1, 'rgba(255,233,168,0)');
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(lamp[0], lamp[1]);
        ctx.lineTo(end[0] - 26, end[1]);
        ctx.lineTo(end[0] + 26, end[1]);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  if (night > 0.15 && S.mode !== 'title') {
    const p = project([S.focus.x, S.focus.y + 1.4, S.focus.z]);
    if (p) {
      const g = ctx.createRadialGradient(p[0], p[1], 10, p[0], p[1], H * 0.52);
      g.addColorStop(0, `rgba(255,190,100,${0.20 * night})`);
      g.addColorStop(1, 'rgba(255,190,100,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
  }

  if (S.weather === 'rain') {
    ctx.fillStyle = 'rgba(70,90,120,0.18)';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(200,225,255,0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < 150; i++) {
      const rx = ((i * 613 + S.t * 900) % (W + 200)) - 100;
      const ry = ((i * 389 + S.t * 1400) % (H + 80)) - 40;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 7, ry + 22);
    }
    ctx.stroke();
  }

  const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vig.addColorStop(0, 'rgba(10,10,20,0)');
  vig.addColorStop(1, 'rgba(10,10,20,0.28)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  return { eye, project, night };
}
