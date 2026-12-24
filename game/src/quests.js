// quests.js — the courier's story: a chain of six deliveries that walks
// the player around the whole vale, then the lighting of the Ember Beacon.
// Pure logic (no DOM), so the chain can be unit-tested in Node.

export const PEOPLE = [
  { id: 'mara', name: 'Mara the Baker',   place: 'village',    x: -4,  z: 11,  cloak: '#c94f6d', hat: '#f2d492' },
  { id: 'bram', name: 'Bram the Farmer',  place: 'farm',       x: 44,  z: -62, cloak: '#5d8a4a', hat: '#e8c96a' },
  { id: 'sella',name: 'Sella the Fisher', place: 'lake',       x: 41,  z: 31,  cloak: '#3e7ea6', hat: '#dfe9ee' },
  { id: 'ivo',  name: 'Ivo the Keeper',   place: 'lighthouse', x: -51, z: 98,  cloak: '#e8e3d5', hat: '#b9552f' },
  { id: 'noa',  name: 'Noa the Stargazer',place: 'shrine',     x: -69, z: -62, cloak: '#5b4a8a', hat: '#2e2a4a' },
  { id: 'elder',name: 'Elder Wren',       place: 'village',    x: 3,   z: 19,  cloak: '#8a5a3b', hat: '#f2e3c9' },
];
export const person = (id) => PEOPLE.find((p) => p.id === id);

// Each delivery: who hands it over, who receives it, what it is, and the
// two lines of dialogue that make the world feel inhabited.
export const DELIVERIES = [
  {
    from: 'mara', to: 'bram', item: 'a basket of honey buns', coins: 12,
    ask: 'Bram has been mending fences since dawn. Take him these honey buns — follow the road north to Sunfield Farm.',
    thanks: 'Honey buns! Mara remembered. Here — take this cider to Sella at the lake dock, she will be parched.',
  },
  {
    from: 'bram', to: 'sella', item: 'a flask of orchard cider', coins: 14,
    ask: 'Sella mends nets at Mirror Lake dock, east past the village. Mind the cart track, it is quicker than the fields.',
    thanks: 'Cider! You are a star. Ivo at Gull Lighthouse needs this lamp oil before the fog comes in.',
  },
  {
    from: 'sella', to: 'ivo', item: 'a can of lamp oil', coins: 18,
    ask: 'The lighthouse stands on the south-west shore. The coast road is long — your wind cart will eat it up.',
    thanks: 'Oil, just in time. Noa up at the Ember Shrine asked for this star chart. The peak path starts in Pinewood.',
  },
  {
    from: 'ivo', to: 'noa', item: 'a rolled star chart', coins: 24,
    ask: 'Climb through Pinewood and up the switchbacks. At the top you can see the whole vale — worth every step.',
    thanks: 'The chart! Tonight the Ember Star crosses the shrine. Take this ember to Elder Wren in the village, quickly.',
  },
  {
    from: 'noa', to: 'elder', item: 'a warm shrine ember', coins: 30,
    ask: 'Carry it down gently — it must still be glowing when Wren sees it. The village lanterns will guide you home.',
    thanks: 'Still glowing! Then the vale is ready. Take the ember back up and light the Beacon, courier. We will all watch.',
  },
];

// Quest state machine: 'fetch' (go to giver) → 'carry' (go to receiver)
// → next delivery … → 'beacon' (light it) → 'done' (free roam).
export function newQuestState() {
  return { step: 0, phase: 'fetch', coins: 0, deliveries: 0, beaconLit: false, finished: false };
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
             body: `Speak with ${person(d.from).name}` };
  }
  if (q.phase === 'carry') {
    const d = DELIVERIES[q.step];
    return { title: `Carrying ${d.item}`,
             body: `Deliver it to ${person(d.to).name}` };
  }
  if (q.phase === 'beacon') {
    return { title: 'Light the Ember Beacon',
             body: 'Climb to the Ember Shrine and light the beacon bowl' };
  }
  return { title: 'The vale is lit ✦', body: 'Free roam: find the remaining star shards' };
}

// Talk to whoever is in front of the player. Returns a dialogue event
// {speaker, line, kind} or null when this person has nothing to say now.
export function talkTo(q, personId) {
  if (q.phase === 'fetch' && DELIVERIES[q.step].from === personId) {
    const d = DELIVERIES[q.step];
    q.phase = 'carry';
    return { speaker: person(personId).name, line: d.ask, kind: 'pickup' };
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
  const smallTalk = {
    mara: 'Fresh buns at dawn, every dawn. The vale runs on breakfast.',
    bram: 'Windmill has not stopped turning all week. Good harvest weather.',
    sella: 'The lake is a mirror at sunrise. Fish jump just to see themselves.',
    ivo: 'Forty years I have kept this light. Ships still wave as they pass.',
    noa: 'Every star has a name up here. I am teaching the deer theirs.',
    elder: 'A courier who knows every road is the vale’s own heartbeat.',
  };
  return { speaker: person(personId).name, line: smallTalk[personId], kind: 'chat' };
}

export function lightBeacon(q) {
  if (q.phase !== 'beacon') return false;
  q.phase = 'done';
  q.beaconLit = true;
  q.finished = true;
  q.coins += 50;
  return true;
}
