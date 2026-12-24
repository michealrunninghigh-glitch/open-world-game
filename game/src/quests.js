// quests.js — the courier chain of the Lantern Vale.
//
// Five parcels walk the vale from hand to hand: honey buns to the farm,
// orchard cider to the lake, lamp oil to the lighthouse, a star chart up
// to the snow shrine, and a warm shrine ember back down to the village
// hearth. Each parcel is a small story beat told by its sender and its
// receiver, and once the last ember is home the Ember Beacon above the
// shrine can be lit to close the day.
//
// This module is pure logic and dialogue data. It knows nothing about
// rendering, input, or the DOM: callers ask who the courier should seek
// (questTarget), what to show on the quest card (questText), and what
// happens when the courier talks to someone (talkTo). Small talk rotates
// per person so the vale's folk feel alive between deliveries, and the
// courier's final rank (courierRank) rewards both the twelve hidden star
// shards and a swift pair of feet.

// ---------------------------------------------------------------------------
// The folk of the vale
// ---------------------------------------------------------------------------

export const PEOPLE = [
  {
    id: 'mara',
    name: 'Mara the Baker',
    place: 'village',
    x: -4,
    z: 11,
    cloak: '#c94f6d',
    hat: '#f2d492',
    role: 'Baker',
  },
  {
    id: 'bram',
    name: 'Bram the Farmer',
    place: 'farm',
    x: 44,
    z: -62,
    cloak: '#5d8a4a',
    hat: '#e8c96a',
    role: 'Farmer',
  },
  {
    id: 'sella',
    name: 'Sella the Fisher',
    place: 'lake',
    x: 41,
    z: 31,
    cloak: '#3e7ea6',
    hat: '#dfe9ee',
    role: 'Fisher',
  },
  {
    id: 'ivo',
    name: 'Ivo the Keeper',
    place: 'lighthouse',
    x: -51,
    z: 98,
    cloak: '#e8e3d5',
    hat: '#b9552f',
    role: 'Keeper',
  },
  {
    id: 'noa',
    name: 'Noa the Stargazer',
    place: 'shrine',
    x: -69,
    z: -62,
    cloak: '#5b4a8a',
    hat: '#2e2a4a',
    role: 'Stargazer',
  },
  {
    id: 'elder',
    name: 'Elder Wren',
    place: 'village',
    x: 3,
    z: 19,
    cloak: '#8a5a3b',
    hat: '#f2e3c9',
    role: 'Elder',
  },
];

// ---------------------------------------------------------------------------
// The five parcels, in the order the courier carries them
// ---------------------------------------------------------------------------

export const DELIVERIES = [
  {
    from: 'mara',
    to: 'bram',
    item: 'a basket of honey buns',
    coins: 12,
    place: 'Sunfield Farm',
    hint: 'Road north from the village green',
    pickup:
      'Oh, good, you are just in time — these honey buns are still warm. ' +
      'Bram and his harvest crew have been in the fields since dawn, and ' +
      'nobody swings a scythe well on an empty stomach. Mind the cloth, ' +
      'dear, the glaze sticks to everything it touches.',
    thanks:
      'Well now, smell that! Mara never forgets a harvest day. Tell her ' +
      'the crew sends their thanks — and that the first sheaf is hers, ' +
      'as always. Here, a few coins for your trouble, courier.',
  },
  {
    from: 'bram',
    to: 'sella',
    item: 'a flask of orchard cider',
    coins: 14,
    place: 'Mirror Lake',
    hint: 'East road, then down to the lake',
    pickup:
      'Pressed this cider from the last of the orchard apples. Sella ' +
      'traded me two fine trout for it last week, fair and square, and ' +
      'I do not leave a debt sitting. Take it to her down at the lake, ' +
      'and do not shake it unless you want a shower.',
    thanks:
      'Ha! Bram pays his debts quicker than the fish bite, I will give ' +
      'him that. Orchard cider after a morning on the water — there is ' +
      'nothing finer. Coins for you, and tell him the trout were worth it.',
  },
  {
    from: 'sella',
    to: 'ivo',
    item: 'a can of lamp oil',
    coins: 18,
    place: 'the Lighthouse',
    hint: 'West shore road to the lighthouse',
    pickup:
      'This lamp oil is for Ivo up at the lighthouse. His light keeps ' +
      'my boat off the rocks on foggy nights, so the least I can do is ' +
      'keep it fed. Carry it upright, mind — oil on your boots makes ' +
      'for a slippery walk home.',
    thanks:
      'Lamp oil, delivered before dusk. The light will burn steady ' +
      'tonight, and every boat on the water will be the safer for it. ' +
      'Thank Sella for me, courier, and take these coins with my gratitude.',
  },
  {
    from: 'ivo',
    to: 'noa',
    item: 'a rolled star chart',
    coins: 24,
    place: 'the Snow Shrine',
    hint: 'Climb the shrine path, mind the snow',
    pickup:
      'I have charted the winter stars from the lighthouse gallery, ' +
      'night upon patient night. Noa at the snow shrine will want to ' +
      'compare my reckonings with her own. Keep the roll dry, courier — ' +
      'ink and meltwater are poor companions.',
    thanks:
      'Oh, Ivo\'s hand, I would know it anywhere. Look — he has marked ' +
      'the Lantern constellation a full week earlier than I did. He ' +
      'watches the sky so faithfully. Thank you for the climb; these ' +
      'coins are yours.',
  },
  {
    from: 'noa',
    to: 'elder',
    item: 'a warm shrine ember',
    coins: 30,
    place: 'the Village',
    hint: 'Down the shrine path to the village',
    pickup:
      'This ember has slept in the shrine brazier since the first snow. ' +
      'Elder Wren will use it to relight the village hearth, as her ' +
      'mother did, and hers before. Carry it close, courier — it is ' +
      'warm, and it remembers the way home.',
    thanks:
      'Ah... still warm, after all that way down the mountain. The ' +
      'hearth will take this ember gladly, and the whole village will ' +
      'gather round it tonight. You have carried more than parcels ' +
      'today, courier. These coins, and my thanks.',
  },
];

// ---------------------------------------------------------------------------
// Small talk: what the folk say when the courier is not carrying for them
// ---------------------------------------------------------------------------

const SMALL_TALK = {
  mara: [
    'The ovens have been lit since before the birds woke. A village ' +
      'that smells of bread is a village that is doing all right.',
    'If you are passing the farm, tell Bram his crew left a scythe by ' +
      'my door again. Third one this season!',
    'Rain or shine, the road gets walked. That is the whole secret of ' +
      'a courier, I think — just keep walking it.',
    'When the beacon is lit tonight, come back by the bakery. There ' +
      'will be a bun with your name on it.',
  ],
  bram: [
    'Soil is honest stuff. You give it work, it gives you dinner. ' +
      'Cannot say the same for the weather.',
    'Mind the scarecrow on your way out. He does not bite, but he has ' +
      'seen things.',
    'Roads are faster than fields, courier, and the wind cart is ' +
      'faster than both. Save your legs for the hills.',
    'Good harvest this year. Mara\'s buns, Sella\'s trout, my cider — ' +
      'the vale feeds itself, one parcel at a time.',
  ],
  sella: [
    'The lake is a mirror this morning. Means the fish are thinking, ' +
      'and thinking fish do not bite. Typical.',
    'Ivo\'s light swept the water twice last night. Twice! Even the ' +
      'fog knows to keep clear of it.',
    'You walk more in a day than I row in a week, courier. Rather you ' +
      'than me — the lake does the carrying out here.',
    'If the wind picks up, take the shore road. The high path will ' +
      'steal your hat and laugh about it.',
  ],
  ivo: [
    'A keeper\'s work is mostly waiting, and then a little trimming ' +
      'of the wick. The waiting is the important part.',
    'From the gallery you can see every roof in the vale. On a clear ' +
      'night, every window is a small, patient star.',
    'The beacon above the shrine is older than this lighthouse. When ' +
      'it burns, the whole vale knows the day ended well.',
    'Mind your step on the rocks below. The sea is beautiful and ' +
      'entirely without manners.',
  ],
  noa: [
    'The stars are early tonight. Or perhaps we are late. Up here, ' +
      'it is hard to tell, and pleasant not to know.',
    'I chart the same sky Ivo does, from the other end of the vale. ' +
      'Between us, nothing up there goes unwatched.',
    'Snow keeps the shrine quiet. Even my thoughts walk softly up here.',
    'There are twelve star shards scattered in the vale, courier. ' +
      'The sky drops them; someone kind should gather them.',
  ],
  elder: [
    'I have watched couriers come and go for sixty years. The good ' +
      'ones all walk like the road is a friend.',
    'The village hearth has burned since my grandmother\'s time. It ' +
      'only ever asks for one ember, carried with care.',
    'Sit a moment if your feet are tired. The parcels will keep; ' +
      'they always do.',
    'When the beacon is lit, we will all look up at once. That is my ' +
      'favourite moment of the year.',
  ],
};

// Lines for the closing phases, when the parcels are done and only the
// beacon remains.
const BEACON_TALK = {
  elder:
    'The ember is home and the hearth is lit, courier. One thing ' +
    'remains: climb to the Ember Beacon above the shrine and light it, ' +
    'so the whole vale can see the day is done.',
  noa:
    'The beacon waits above my shrine, courier. Light it, and the ' +
    'stars will have company tonight.',
  ivo:
    'My light is steady, courier. Now give the vale its other one — ' +
    'the beacon above the shrine is yours to light.',
};

const DONE_TALK = {
  elder:
    'Look at that light, courier. Every roof in the vale is gold ' +
    'tonight, and you carried the day here on your own two feet.',
  mara:
    'The beacon is lit and the buns are out of the oven. Sit, eat, ' +
    'you have earned both.',
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function personById(id) {
  return PEOPLE.find((p) => p.id === id) || null;
}

function currentDelivery(q) {
  if (q.step < 0 || q.step >= DELIVERIES.length) return null;
  return DELIVERIES[q.step];
}

// ---------------------------------------------------------------------------
// Quest state and flow
// ---------------------------------------------------------------------------

export function newQuestState() {
  return {
    step: 0,
    phase: 'fetch',
    coins: 0,
    deliveries: 0,
    beaconLit: false,
    finished: false,
    chats: {},
  };
}

export function questTarget(q) {
  const delivery = currentDelivery(q);
  if (!delivery) return null;
  if (q.phase === 'fetch') return personById(delivery.from);
  if (q.phase === 'carry') return personById(delivery.to);
  return null;
}

export function talkTo(q, personId) {
  const person = personById(personId);
  if (!person) {
    return {
      kind: 'chat',
      speaker: '???',
      line: 'The wind answers, but nobody else does.',
    };
  }

  const delivery = currentDelivery(q);

  if (q.phase === 'fetch' && delivery && personId === delivery.from) {
    q.phase = 'carry';
    return {
      kind: 'pickup',
      speaker: person.name,
      line: delivery.pickup,
      item: delivery.item,
    };
  }

  if (q.phase === 'carry' && delivery && personId === delivery.to) {
    q.coins += delivery.coins;
    q.deliveries += 1;
    q.step += 1;
    q.phase = q.step < DELIVERIES.length ? 'fetch' : 'beacon';
    return {
      kind: 'deliver',
      speaker: person.name,
      line: delivery.thanks,
      coins: delivery.coins,
    };
  }

  return smallTalk(q, person);
}

function smallTalk(q, person) {
  if (q.phase === 'beacon' && BEACON_TALK[person.id]) {
    return { kind: 'chat', speaker: person.name, line: BEACON_TALK[person.id] };
  }
  if (q.phase === 'done' && DONE_TALK[person.id]) {
    return { kind: 'chat', speaker: person.name, line: DONE_TALK[person.id] };
  }
  const lines = SMALL_TALK[person.id] || ['A fine day for the road, courier.'];
  const seen = q.chats[person.id] || 0;
  q.chats[person.id] = seen + 1;
  return {
    kind: 'chat',
    speaker: person.name,
    line: lines[seen % lines.length],
  };
}

export function questText(q) {
  const delivery = currentDelivery(q);

  if (q.phase === 'fetch' && delivery) {
    const sender = personById(delivery.from);
    return {
      title: `Delivery ${q.step + 1} of ${DELIVERIES.length}`,
      body: `Speak with ${sender.name}`,
      hint: delivery.hint,
      place: delivery.place,
    };
  }

  if (q.phase === 'carry' && delivery) {
    const receiver = personById(delivery.to);
    return {
      title: `Delivery ${q.step + 1} of ${DELIVERIES.length}`,
      body: `Carry ${delivery.item} to ${receiver.name}`,
      hint: delivery.hint,
      place: delivery.place,
    };
  }

  if (q.phase === 'beacon') {
    return {
      title: 'The Ember Beacon',
      body: 'Light the Ember Beacon above the shrine',
      hint: 'Climb the shrine path to the beacon',
      place: 'Ember Beacon',
    };
  }

  return {
    title: 'The Vale is Lit',
    body: 'The beacon burns and the hearth is warm. The vale is home.',
    hint: '',
    place: 'the Village',
  };
}

export function lightBeacon(q) {
  if (q.phase !== 'beacon') return false;
  q.phase = 'done';
  q.beaconLit = true;
  q.finished = true;
  return true;
}

// ---------------------------------------------------------------------------
// Courier rank: shards first, speed as the tie-breaker
// ---------------------------------------------------------------------------

export function courierRank(shards, seconds) {
  const found = Math.max(0, Math.min(12, Math.floor(shards) || 0));
  const time = Math.max(0, seconds || 0);

  // A full set of star shards is the vale's highest honour, however
  // long the gathering took.
  if (found >= 12) return 'Star Courier of the Lantern Vale';

  // Score blends shards with a speed bonus so that, shard for shard, a
  // swifter courier always ranks at least as high.
  let score = found * 10;
  if (time <= 240) score += 18;
  else if (time <= 360) score += 12;
  else if (time <= 540) score += 7;
  else if (time <= 780) score += 3;

  if (score >= 95) return 'Lantern Courier';
  if (score >= 70) return 'Swift Courier';
  if (score >= 45) return 'Steady Courier';
  if (score >= 22) return 'Wandering Courier';
  return 'Gentle Courier';
}
