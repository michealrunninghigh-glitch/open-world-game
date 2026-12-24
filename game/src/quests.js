// quests.js — the courier's story: a chain of five deliveries that walks
// the player around the whole vale, then the lighting of the Ember Beacon.
// Pure logic (no DOM), so the chain can be unit-tested in Node. Each leg
// names its destination place and a route hint, and villagers rotate
// small talk so repeat chats still feel alive.

export const PEOPLE = [
  { id: 'mara', name: 'Mara the Baker',   place: 'village',    x: -4,  z: 11,  cloak: '#c94f6d', hat: '#f2d492', role: 'Baker' },
  { id: 'bram', name: 'Bram the Farmer',  place: 'farm',       x: 44,  z: -62, cloak: '#5d8a4a', hat: '#e8c96a', role: 'Farmer' },
  { id: 'sella',name: 'Sella the Fisher', place: 'lake',       x: 41,  z: 31,  cloak: '#3e7ea6', hat: '#dfe9ee', role: 'Fisher' },
  { id: 'ivo',  name: 'Ivo the Keeper',   place: 'lighthouse', x: -51, z: 98,  cloak: '#e8e3d5', hat: '#b9552f', role: 'Keeper' },
  { id: 'noa',  name: 'Noa the Stargazer',place: 'shrine',     x: -69, z: -62, cloak: '#5b4a8a', hat: '#2e2a4a', role: 'Stargazer' },
  { id: 'elder',name: 'Elder Wren',       place: 'village',    x: 3,   z: 19,  cloak: '#8a5a3b', hat: '#f2e3c9', role: 'Elder' },
];
export const person = (id) => PEOPLE.find((p) => p.id === id);

// Each delivery: giver, receiver, parcel, pay, destination place, the
// route hint shown on the quest card, and two lines of dialogue.
export const DELIVERIES = [
  {
    from: 'mara', to: 'bram', item: 'a basket of honey buns', coins: 12,
    place: 'Sunfield Farm', hint: 'Road north from the village green',
    ask: 'Bram has been mending fences since dawn. Take him these honey buns — follow the road north to Sunfield Farm, past the signpost.',
    thanks: 'Honey buns! Mara remembered. Here — take this cider to Sella at the lake dock, she will be parched from mending nets.',
  },
  {
    from: 'bram', to: 'sella', item: 'a flask of orchard cider', coins: 14,
    place: 'Mirror Lake Dock', hint: 'Back through the village, then east',
    ask: 'Sella mends nets at Mirror Lake dock, east past the village. Mind the cart track — it is quicker than cutting the fields.',
    thanks: 'Cider! You are a star. Ivo at Gull Lighthouse needs this lamp oil before the fog comes in over the bay.',
  },
  {
    from: 'sella', to: 'ivo', item: 'a can of lamp oil', coins: 18,
    place: 'Gull Lighthouse', hint: 'South road, then the coast road west',
    ask: 'The lighthouse stands on the south-west shore. The coast road is long — your wind cart will eat it up, sail and all.',
    thanks: 'Oil, just in time. Noa up at the Ember Shrine asked for this star chart. The peak path starts in Pinewood, west of the village.',
  },
  {
    from: 'ivo', to: 'noa', item: 'a rolled star chart', coins: 24,
    place: 'Ember Shrine', hint: 'Pinewood road, then the switchbacks',
    ask: 'Climb through Pinewood and up the switchbacks. At the top you can see the whole vale — worth every step, courier.',
    thanks: 'The chart! Tonight the Ember Star crosses the shrine. Take this ember to Elder Wren in the village, quickly, while it glows.',
  },
  {
    from: 'noa', to: 'elder', item: 'a warm shrine ember', coins: 30,
    place: 'Lantern Village', hint: 'Down the peak, follow the lanterns home',
    ask: 'Carry it down gently — it must still be glowing when Wren sees it. The village lanterns will guide you home.',
    thanks: 'Still glowing! Then the vale is ready. Take the ember back up and light the Beacon, courier. We will all watch from below.',
  },
];

// Rotating small talk: three lines each, cycled by how often you chat.
const SMALL_TALK = {
  mara: [
    'Fresh buns at dawn, every dawn. The vale runs on breakfast.',
    'Try the market stalls — Tomas swears his apples cure tired legs.',
    'If you see deer by the green, they are after my crusts again.',
  ],
  bram: [
    'Windmill has not stopped turning all week. Good harvest weather.',
    'Scarecrow lost his hat to a gull. He looks cross about it.',
    'Roads are faster than fields, courier. My fences taught me that.',
  ],
  sella: [
    'The lake is a mirror at sunrise. Fish jump just to see themselves.',
    'There is a shard on the little island, if your boots do not mind.',
    'Reeds sing when the wind cart passes. Listen next time.',
  ],
  ivo: [
    'Forty years I have kept this light. Ships still wave as they pass.',
    'At night my beam sweeps the whole bay. Best seat in the vale.',
    'Gulls nest on the gallery rail. I charge them no rent.',
  ],
  noa: [
    'Every star has a name up here. I am teaching the deer theirs.',
    'The standing stones hum on clear nights. Or I do. Hard to tell.',
    'Twelve star shards fell over the vale once. Couriers find them.',
  ],
  elder: [
    'A courier who knows every road is the vale’s own heartbeat.',
    'Press M for your map, child. Even heartbeats check the route.',
    'When the Beacon lights, every lantern in the vale answers.',
  ],
};

// Quest state machine: 'fetch' (go to giver) → 'carry' (go to receiver)
// → next delivery … → 'beacon' (light it) → 'done' (free roam).
export function newQuestState() {
  return { step: 0, phase: 'fetch', coins: 0, deliveries: 0, beaconLit: false, finished: false, chats: {} };
}

export function questTarget(q) {
  if (q.phase === 'fetch') return person(DELIVERIES[q.step].from);
  if (q.phase === 'carry') return person(DELIVERIES[q.step].to);
  if (q.phase === 'beacon') return { id: 'beacon', name: 'the Ember Beacon', x: -66, z: -60 };
  return null;
}

export function questText(q) {
  if (q.phase === 'fetch') {
    const d = DELIVERIES[q.step];
    return { title: `Delivery ${q.step + 1} of ${DELIVERIES.length}`,
             body: `Speak with ${person(d.from).name}`,
             hint: d.hint, place: d.place };
  }
  if (q.phase === 'carry') {
    const d = DELIVERIES[q.step];
    return { title: `Carrying ${d.item}`,
             body: `Deliver it to ${person(d.to).name} · ${d.place}`,
             hint: d.hint, place: d.place };
  }
  if (q.phase === 'beacon') {
    return { title: 'Light the Ember Beacon',
             body: 'Climb to the Ember Shrine and light the beacon bowl',
             hint: 'Pinewood road, then the switchbacks', place: 'Ember Shrine' };
  }
  return { title: 'The vale is lit ✦', body: 'Free roam: find the remaining star shards',
           hint: 'Shards twinkle on the big map (M)', place: 'Everywhere' };
}

// Talk to whoever is in front of the player. Returns a dialogue event
// {speaker, line, kind} — pickup, deliver (with coins), or rotating chat.
export function talkTo(q, personId) {
  if (q.phase === 'fetch' && DELIVERIES[q.step].from === personId) {
    const d = DELIVERIES[q.step];
    q.phase = 'carry';
    return { speaker: person(personId).name, line: d.ask, kind: 'pickup', item: d.item };
  }
  if (q.phase === 'carry' && DELIVERIES[q.step].to === personId) {
    const d = DELIVERIES[q.step];
    q.coins += d.coins;
    q.deliveries += 1;
    const event = { speaker: person(personId).name, line: d.thanks, kind: 'deliver', coins: d.coins };
    q.step += 1;
    q.phase = q.step >= DELIVERIES.length ? 'beacon' : 'fetch';
    return event;
  }
  const lines = SMALL_TALK[personId] || ['Fine day for the road, courier.'];
  const n = (q.chats[personId] = (q.chats[personId] || 0) + 1);
  return { speaker: person(personId).name, line: lines[(n - 1) % lines.length], kind: 'chat' };
}

export function lightBeacon(q) {
  if (q.phase !== 'beacon') return false;
  q.phase = 'done';
  q.beaconLit = true;
  q.finished = true;
  q.coins += 50;
  return true;
}

// A courier rank for the win screen, from shards and speed.
export function courierRank(shardsTaken, elapsedSeconds) {
  if (shardsTaken >= 12) return 'Star Courier of the Vale';
  if (shardsTaken >= 9) return 'Lantern Runner';
  if (elapsedSeconds > 0 && elapsedSeconds < 480) return 'Swift Courier';
  if (shardsTaken >= 5) return 'Roadwise Courier';
  return 'Courier of the Vale';
}
