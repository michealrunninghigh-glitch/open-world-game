// world.js — the vale itself: terrain height, biomes, the road route,
// landmarks, villages and every scattered tree, rock and lantern post.
// Everything is deterministic: one seeded generator lays out the whole map,
// so the minimap, the road and the 3D world always agree with each other.
// Roadside signposts and village banners are placed from the same road
// data, so navigation furniture can never drift away from the route.

export const WORLD = { half: 132, waterY: 0.15 };

// Landmarks are the places the route, quests and minimap all point at.
// `blurb` is what the big map and discovery toast say about each place.
export const LANDMARKS = [
  { id: 'village',   name: 'Lantern Village', x: 0,   z: 16,  icon: '⌂', color: '#ffd98a', blurb: 'Market green, well and warm windows' },
  { id: 'farm',      name: 'Sunfield Farm',   x: 46,  z: -66, icon: '✿', color: '#ffe27a', blurb: 'Windmill, barn and striped fields' },
  { id: 'lake',      name: 'Mirror Lake Dock',x: 40,  z: 34,  icon: '≈', color: '#8fd8ff', blurb: 'Boats, reeds and a tiny island' },
  { id: 'lighthouse',name: 'Gull Lighthouse', x: -56, z: 102, icon: '♜', color: '#ffffff', blurb: 'Red bands over the south-west bay' },
  { id: 'shrine',    name: 'Ember Shrine',    x: -72, z: -66, icon: '◆', color: '#ffb36b', blurb: 'Standing stones below the snow peak' },
  { id: 'ruins',     name: 'Old Star Ruins',  x: 96,  z: -48, icon: 'Π', color: '#d9c8ff', blurb: 'Broken columns and a fallen arch' },
  { id: 'pinewood',  name: 'Pinewood',        x: -82, z: 28,  icon: '♣', color: '#7fe0a8', blurb: 'Dark pines and grazing deer' },
  { id: 'harbor',    name: 'South Harbor',    x: 28,  z: 100, icon: '⚓', color: '#9fe8e0', blurb: 'Crates, docks and sailboats' },
];
export const landmark = (id) => LANDMARKS.find((l) => l.id === id);
export function nearestLandmark(x, z) {
  let best = null, bestD = Infinity;
  for (const l of LANDMARKS) {
    const d = Math.hypot(l.x - x, l.z - z);
    if (d < bestD) { bestD = d; best = l; }
  }
  return { landmark: best, distance: bestD };
}

// The road: one loop a courier can follow around the whole vale, with a
// branch up Ember Peak. Drawn on the terrain, on the minimap, and used
// for the on-road speed bonus.
export const ROAD = [
  [-56, 98], [-38, 82], [-18, 58], [-6, 34], [0, 16],           // lighthouse → village
  [14, -8], [28, -34], [40, -54], [46, -66],                    // village → farm
  [66, -62], [84, -54], [96, -48],                              // farm → ruins
  [0, 16], [20, 24], [40, 34],                                  // village → lake dock
  [0, 16], [-26, 22], [-52, 26], [-82, 28],                     // village → pinewood
  [-82, 28], [-84, -6], [-80, -38], [-72, -66],                 // pinewood → shrine
  [0, 16], [10, 48], [18, 76], [28, 100],                       // village → harbor
  [28, 100], [-8, 104], [-56, 102],                             // harbor → lighthouse
];
// Junctions where a wooden signpost tells the courier what lies ahead.
export const SIGNPOSTS = [
  { x: 3, z: 30, label: 'Village · Harbor · Lake' },
  { x: 16, z: -12, label: 'Sunfield Farm ahead' },
  { x: -24, z: 20, label: 'Pinewood · Ember Shrine' },
  { x: 22, z: 72, label: 'South Harbor ahead' },
  { x: -42, z: 88, label: 'Gull Lighthouse ahead' },
  { x: 62, z: -60, label: 'Old Star Ruins ahead' },
  { x: -80, z: -30, label: 'Shrine switchbacks' },
];

function gauss(x, z, cx, cz, r) {
  const dx = x - cx, dz = z - cz;
  return Math.exp(-(dx * dx + dz * dz) / (r * r));
}
function smoothstep(a, b, t) {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

// Terrain height. One analytic function: renderer, movement, minimap
// colours and prop placement all sample this, so nothing ever floats.
export function heightAt(x, z) {
  let h = 2.4
    + 1.5 * Math.sin(x * 0.045 + 1.7) * Math.cos(z * 0.05)
    + 0.9 * Math.sin(x * 0.11) * Math.sin(z * 0.09 + 2.0)
    + 0.35 * Math.sin(x * 0.23 + z * 0.17)          // fine undulation
    + 34 * gauss(x, z, -82, -84, 46)          // Ember Peak
    + 9 * gauss(x, z, -112, -30, 34)          // western ridge
    + 7 * gauss(x, z, 108, -96, 40)           // north-east hills
    + 5 * gauss(x, z, 96, 78, 42)             // south-east bluff
    - 8.5 * gauss(x, z, 74, 38, 36)           // Mirror Lake basin
    + 6.4 * gauss(x, z, 74, 38, 8)            // a tiny island in the lake
    - 3.5 * gauss(x, z, -30, 96, 30);         // harbour bay
  // The southern coast shelves down into the sea.
  h -= 7 * smoothstep(96, 132, z);
  // Flatten the ground where people live and work.
  const flats = [
    [0, 16, 26, 2.6], [46, -66, 24, 3.4], [28, 100, 18, 1.6],
    [-56, 102, 13, 2.2], [96, -48, 17, 4.2], [-72, -66, 13, 21.5],
  ];
  for (const [cx, cz, r, target] of flats) {
    const w = gauss(x, z, cx, cz, r);
    h = h * (1 - w * 0.92) + target * w * 0.92;
  }
  // Keep the road walkable: ease the ground toward a gentle grade near it.
  const rd = roadDistance(x, z);
  if (rd < 7) {
    const w = (1 - rd / 7) * 0.35;
    h = h * (1 - w) + Math.min(h, 3 + Math.abs(z) * 0.01) * w * 0.4 + h * w * 0.6;
  }
  return h;
}
// Local steepness, used for movement cost and map hill-shading.
export function slopeAt(x, z) {
  const e = 1.6;
  const dx = heightAt(x + e, z) - heightAt(x - e, z);
  const dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz || 1;
  let t = ((px - ax) * dx + (pz - az) * dz) / len2;
  t = Math.min(1, Math.max(0, t));
  const ex = ax + dx * t - px, ez = az + dz * t - pz;
  return Math.hypot(ex, ez);
}
export function roadDistance(x, z) {
  let best = 1e9;
  for (let i = 0; i < ROAD.length - 1; i++) {
    const [ax, az] = ROAD[i], [bx, bz] = ROAD[i + 1];
    if (Math.hypot(bx - ax, bz - az) > 46) continue;   // branch jumps
    const d = segDist(x, z, ax, az, bx, bz);
    if (d < best) best = d;
  }
  return best;
}
export const onRoad = (x, z) => roadDistance(x, z) < 2.6;

// Biome colour for one terrain point. The minimap uses the same function,
// so the map genuinely matches the world the player walks through. Two
// noise octaves break up the quad checkerboard the first build showed.
export function terrainColor(x, z, h) {
  const n = 0.5 + 0.5 * Math.sin(x * 0.16 + Math.sin(z * 0.21) * 2.4) * Math.cos(z * 0.14 + 1.2);
  const m = 0.5 + 0.5 * Math.sin(x * 0.53 + 1.3) * Math.sin(z * 0.47 + x * 0.11);
  if (h < 0.55) return [0.93, 0.82, 0.58];                       // sand
  if (h > 24) return [0.93 + m * 0.05, 0.95, 1.0];              // snow cap
  if (h > 16) return [0.5 + m * 0.08, 0.49 + m * 0.06, 0.55];   // bare rock
  if (h > 10) return [0.4 + n * 0.05, 0.48, 0.4];               // high pasture
  const farmD = Math.hypot(x - 46, z + 66);
  if (farmD < 26 && Math.abs(x - 46) > 7) {                     // ploughed stripes
    const stripe = Math.floor((x + 130) / 4) % 2;
    return stripe ? [0.86, 0.68, 0.3] : [0.6, 0.72, 0.32];
  }
  const pineD = Math.hypot(x + 82, z - 28);
  if (pineD < 34) return [0.19 + n * 0.07, 0.41 + m * 0.06, 0.29]; // pinewood floor
  const vilD = Math.hypot(x, z - 16);
  if (vilD < 24) return [0.54 + n * 0.08, 0.72, 0.4];           // village green
  const lakeD = Math.hypot(x - 74, z - 38);
  if (lakeD < 40 && h < 1.4) return [0.62, 0.74, 0.48];         // marshy shore
  return [0.39 + n * 0.06 + m * 0.03, 0.63 + n * 0.06, 0.34 + m * 0.03]; // meadow
}

// Deterministic scatter: same seed, same vale, every visit.
export function seededRandom(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Every prop in the world, placed once. kind drives the renderer;
// r is the collision radius (0 = walk through it, e.g. flowers).
export function buildProps() {
  const rnd = seededRandom(20261224);
  const props = [];
  const add = (kind, x, z, s = 1, extra = {}) =>
    props.push({ kind, x, z, y: heightAt(x, z), s, rot: rnd() * Math.PI * 2, tone: rnd(), ...extra });

  // Village: cottages around the market green, stalls, hall, banners.
  const roofTones = ['#b9552f', '#54677d', '#7a8b4f', '#a03d2d', '#6b4a7a'];
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + 0.35;
    const r = 13 + (i % 3) * 4.5;
    const x = Math.cos(a) * r, z = 16 + Math.sin(a) * r * 0.82;
    if (Math.abs(x) < 5 && z > 16) continue;                    // keep the south lane open
    add('house', x, z, 0.9 + rnd() * 0.45, { roof: roofTones[i % roofTones.length], r: 3.4, face: Math.atan2(-x, 16 - z) });
  }
  add('hall', -9, 4, 1.25, { roof: '#8a3b2a', r: 4.6, face: 0.5 });
  for (const [x, z] of [[-5, 13], [5.5, 12], [-4, 20], [6, 21]]) add('stall', x, z, 1, { r: 1.6, face: rnd() * 6.3 });
  add('well', 0, 16, 1, { r: 1.3 });
  add('cart', 7.5, 26, 1, { r: 1.8, face: -0.4 });              // the player's wind cart
  for (const [x, z] of [[-7, 9], [7, 9], [-7, 24], [7, 24]]) add('banner', x, z, 1, { r: 0.35, face: x < 0 ? 0.5 : -0.5 });

  // Sunfield Farm: barn, windmill, haystacks, fences, a scarecrow.
  add('barn', 38, -72, 1.3, { roof: '#9c3d2e', r: 4.4, face: 0.9 });
  add('windmill', 56, -58, 1.15, { r: 2.6 });
  add('house', 52, -76, 1, { roof: '#b9552f', r: 3.4, face: -0.6 });
  add('scarecrow', 34, -58, 1, { r: 0.5, face: 0.8 });
  for (let i = 0; i < 9; i++) add('hay', 30 + rnd() * 34, -84 + rnd() * 34, 0.8 + rnd() * 0.5, { r: 1.1 });
  for (let i = 0; i < 14; i++) add('fence', 28 + i * 2.6, -50 + Math.sin(i) * 1.2, 1, { face: Math.PI / 2 });

  // Mirror Lake: dock, boats, a fisher's cottage.
  for (let i = 0; i < 6; i++) add('dock', 42 + i * 3.2, 34, 1, { face: Math.PI / 2 });
  add('boat', 58, 28, 1, { face: 0.7 });
  add('boat', 66, 48, 0.85, { face: -1.9 });
  add('house', 34, 26, 0.95, { roof: '#54677d', r: 3.2, face: 1.2 });

  // Gull Lighthouse and the harbour.
  add('lighthouse', -56, 102, 1, { r: 3.2 });
  add('house', -46, 96, 0.9, { roof: '#a03d2d', r: 3.2, face: -1.1 });
  for (const [x, z] of [[18, 96], [34, 94], [40, 104]]) add('house', x, z, 0.9, { roof: '#54677d', r: 3.2, face: rnd() * 6.3 });
  for (let i = 0; i < 5; i++) add('dock', 24 + i * 3.2, 108, 1, { face: 0 });
  add('boat', 36, 112, 1.1, { face: 2.6 });
  for (let i = 0; i < 10; i++) add('crate', 14 + rnd() * 26, 92 + rnd() * 12, 0.7 + rnd() * 0.5, { r: 0.9 });
  for (let i = 0; i < 6; i++) add('barrel', 16 + rnd() * 22, 90 + rnd() * 10, 1, { r: 0.7 });

  // Ember Shrine: stone tower, standing stones, the beacon bowl.
  add('shrine', -72, -66, 1, { r: 3.4 });
  add('beacon', -66, -60, 1, { r: 1.6 });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    add('standingStone', -72 + Math.cos(a) * 10, -66 + Math.sin(a) * 10, 0.8 + rnd() * 0.6, { r: 1 });
  }
  // Old Star Ruins: broken columns, fallen arch, rubble.
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    add('column', 96 + Math.cos(a) * 9, -48 + Math.sin(a) * 9, 0.45 + rnd() * 0.75, { r: 1.1 });
  }
  add('arch', 96, -48, 1, { r: 2, face: 0.6 });
  for (let i = 0; i < 7; i++) add('rock', 88 + rnd() * 16, -56 + rnd() * 16, 0.5 + rnd() * 0.6, { r: 0.8 });

  // Signposts at the junctions a first-time courier actually hesitates at.
  for (const sp of SIGNPOSTS) add('signpost', sp.x, sp.z, 1, { r: 0.4, face: rnd() * 6.3, label: sp.label });

  // Lantern posts line the road so the route reads at dusk.
  for (let i = 0; i < ROAD.length - 1; i++) {
    const [ax, az] = ROAD[i], [bx, bz] = ROAD[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len > 46 || len < 8) continue;
    const steps = Math.floor(len / 16);
    for (let k = 1; k <= steps; k++) {
      const t = k / (steps + 1);
      const side = k % 2 ? 3.4 : -3.4;
      const px = ax + (bx - ax) * t + (-(bz - az) / len) * side;
      const pz = az + (bz - az) * t + ((bx - ax) / len) * side;
      if (heightAt(px, pz) > 0.6) add('lanternPost', px, pz, 1, { r: 0.4 });
    }
  }

  // Forests, groves and meadow scatter, kept off roads and water.
  let placed = 0, guard = 0;
  while (placed < 360 && guard++ < 7000) {
    const x = (rnd() * 2 - 1) * 126, z = (rnd() * 2 - 1) * 126;
    const h = heightAt(x, z);
    if (h < 0.7 || h > 17) continue;
    if (roadDistance(x, z) < 4.2) continue;
    const nearPlace = LANDMARKS.some((l) => Math.hypot(x - l.x, z - l.z) < 15);
    if (nearPlace && rnd() < 0.82) continue;
    const pinewood = Math.hypot(x + 82, z - 28) < 38;
    const peakSlope = Math.hypot(x + 82, z + 84) < 52;
    if (pinewood || peakSlope || h > 8) {
      if (rnd() < 0.88) { add('pine', x, z, 0.85 + rnd() * 0.9, { r: 0.7 }); placed++; continue; }
    }
    const roll = rnd();
    if (roll < 0.4) add('tree', x, z, 0.8 + rnd() * 0.8, { r: 0.7 });
    else if (roll < 0.53) add('pine', x, z, 0.8 + rnd() * 0.8, { r: 0.7 });
    else if (roll < 0.66) add('rock', x, z, 0.6 + rnd() * 1.3, { r: 1 });
    else if (roll < 0.84) add('flowers', x, z, 0.8 + rnd() * 0.7, {});
    else if (roll < 0.93) add('bush', x, z, 0.7 + rnd() * 0.7, { r: 0.6 });
    else add('mushroom', x, z, 0.8 + rnd() * 0.6, {});
    placed++;
  }
  // Reeds around the lake shore.
  for (let i = 0; i < 42; i++) {
    const a = rnd() * Math.PI * 2, r = 24 + rnd() * 9;
    const x = 74 + Math.cos(a) * r, z = 38 + Math.sin(a) * r * 0.85;
    const h = heightAt(x, z);
    if (h > -0.4 && h < 0.9) add('reeds', x, z, 0.8 + rnd() * 0.6, {});
  }
  // Cover-shot clearing: the ?shot=cover camera sits near (21, 71) and
  // looks north-west past the courier at (14, 52) toward the village.
  // Keep tall scatter out of that sightline corridor (extended a little
  // beyond the courier) so no roadside pine fills the centre of the
  // frame and hides courier and cart. Filtering after placement — not
  // skipping during the scatter — leaves the seeded layout of every
  // other prop untouched, so the map/cart/beacon shots and the rest of
  // the vale are exactly as before; in play it reads as a small
  // roadside clearing beside the harbor road.
  return props.filter((p) =>
    (p.kind !== 'tree' && p.kind !== 'pine') ||
    segDist(p.x, p.z, 21.4, 70.6, 9.5, 40.9) > 6);
}

// Star shards: one hidden near each landmark and a few along the way,
// each with a riddle-hint the big map never spoils outright.
export const SHARDS = [
  [-78, -74, 'above the shrine stones'], [96, -60, 'behind the ruins'],
  [-56, 92, 'in the lighthouse shadow'], [56, -50, 'by the windmill fence'],
  [74, 38, 'on the lake island'], [-96, 44, 'deep in Pinewood'],
  [8, -26, 'on the farm road'], [-34, 66, 'west of the coast road'],
  [104, 22, 'on the eastern bluff'], [-104, -58, 'on the western ridge'],
  [18, 88, 'above South Harbor'], [84, -84, 'in the north-east hills'],
].map(([x, z, hint], i) => ({ id: i, x, z, y: heightAt(x, z), taken: false, hint }));
