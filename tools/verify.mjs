// verify.mjs — headless checks: the quest chain walks the whole vale and
// ends at the beacon, terrain/road/shards are sane, scatter is stable,
// signposts and ranks exist, and small talk rotates.
// Run: node tools/verify.mjs
import {
  heightAt, roadDistance, onRoad, slopeAt, buildProps, SHARDS, LANDMARKS,
  SIGNPOSTS, nearestLandmark,
} from '../game/src/world.js';
import {
  newQuestState, questTarget, questText, talkTo, lightBeacon, DELIVERIES, courierRank,
} from '../game/src/quests.js';

let failures = 0;
const check = (name, ok) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
  if (!ok) failures++;
};

// Quest chain: fetch → carry → … → beacon → done, coins accumulate.
const q = newQuestState();
let guard = 0;
while (q.phase !== 'beacon' && guard++ < 40) {
  const target = questTarget(q);
  const event = talkTo(q, target.id);
  if (!event || event.kind === 'chat') break;
}
check('quest chain reaches the beacon phase', q.phase === 'beacon');
check('all deliveries counted', q.deliveries === DELIVERIES.length);
check('delivery coins paid', q.coins === DELIVERIES.reduce((s, d) => s + d.coins, 0));
check('quest text carries a route hint', typeof questText(q).hint === 'string' && questText(q).hint.length > 3);
check('beacon lights only in beacon phase', lightBeacon(q) && q.finished && q.beaconLit);
check('beacon cannot relight', !lightBeacon(q));
check('courier ranks resolve', courierRank(12, 900).includes('Star') && courierRank(0, 900).length > 3);

// Small talk rotates instead of repeating one line forever.
const q2 = newQuestState();
const lines = new Set([talkTo(q2, 'elder').line, talkTo(q2, 'elder').line, talkTo(q2, 'elder').line]);
check('small talk rotates (3 distinct lines)', lines.size === 3);

// Terrain: peak high, lake low, village walkable, coast wet.
check('Ember Peak is high', heightAt(-82, -84) > 24);
check('Mirror Lake basin is under water', heightAt(62, 52) < 0.15 && heightAt(74, 38) > 0.5);
check('village green is walkable', heightAt(0, 16) > 1 && heightAt(0, 16) < 5);
check('shrine plateau is reachable height', heightAt(-72, -66) > 14);
check('southern sea is water', heightAt(0, 130) < 0.15);
check('peak slope exceeds village slope', slopeAt(-70, -72) > slopeAt(0, 16));

// Road: village centre and farm road are on it; deep lake is not.
check('village centre on road', onRoad(0, 16));
check('farm approach on road', roadDistance(40, -54) < 2.6);
check('lake centre off road', !onRoad(74, 38));
check('nearest landmark to village green is the village',
  nearestLandmark(1, 15).landmark.id === 'village');

// Scatter: deterministic, furnished, navigation furniture present.
const a = buildProps(), b = buildProps();
check('props deterministic', a.length === b.length && a[10].x === b[10].x);
check('world is furnished (>380 props)', a.length > 380);
check('houses, lighthouse, windmill, shrine present',
  ['house', 'lighthouse', 'windmill', 'shrine', 'beacon', 'cart']
    .every((k) => a.some((p) => p.kind === k)));
check('signposts, banners, scarecrow placed',
  ['signpost', 'banner', 'scarecrow', 'barrel']
    .every((k) => a.some((p) => p.kind === k)));
check('every signpost has a label', a.filter((p) => p.kind === 'signpost')
  .every((p) => typeof p.label === 'string' && p.label.length > 3));
check('signpost table matches placed signposts',
  a.filter((p) => p.kind === 'signpost').length === SIGNPOSTS.length);
check('12 star shards on land with hints',
  SHARDS.length === 12 && SHARDS.every((s) => s.y > 0.2 && s.hint.length > 3));
check('8 landmarks with blurbs', LANDMARKS.length === 8 && LANDMARKS.every((l) => l.blurb.length > 3));
check('every delivery names a place and hint',
  DELIVERIES.every((d) => d.place.length > 3 && d.hint.length > 3));

console.log(failures ? `\n${failures} FAILURES` : '\nall checks passed');
process.exitCode = failures ? 1 : 0;
