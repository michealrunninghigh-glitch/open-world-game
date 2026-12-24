# The Lantern Vale

[![make.fun competition](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/michealrunninghigh-glitch/open-world-game/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/michealrunninghigh-glitch/open-world-game/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

An open-world courier adventure that runs in a desktop browser from static
files — no network, no build step, no assets. Every building, tree, deer and
lantern is procedural geometry drawn by a small software 3D renderer on
Canvas2D.

You are the vale's courier. A road loop links Lantern Village, Sunfield Farm,
Mirror Lake dock, Gull Lighthouse, the Old Star Ruins, Pinewood, South Harbor
and the Ember Shrine on the peak, with signposts at every junction. Carry five
deliveries between the people who live there — on foot, sprinting, jumping,
or riding the sail-powered wind cart — gather twelve hidden star shards,
watch deer lift their heads and bolt, birds wheel over the lake, chimney
smoke curl over the village, and a full day cycle turn the vale from dawn
gold to lantern-lit night. When the route is done, climb the peak and light
the Ember Beacon, and earn your courier rank.

## Play

```sh
node serve.ts        # then open http://localhost:8080
```

Or serve `game/` with any static HTTP server and open `game/index.html`.

## Controls

- **WASD / arrows** — walk (camera-relative)
- **Mouse drag** — orbit camera · **wheel** — zoom · **click ground** — waypoint flag
- **E** — talk, pick up / deliver, read a signpost, ride or leave the wind
  cart, light the beacon
- **Shift** — sprint (stamina) · **Space** — jump
- **M** — full map with route · **P / Esc** — pause · **R** — restart · **N** — sound on/off

The HUD shows the current delivery with a route hint, bearing arrow,
distance and progress pips; a compass with a quest tick; a live minimap
painted from the same terrain function as the 3D world (hill-shaded road,
landmarks, your parked cart, route line and quest marker included); coins,
star shards, places discovered and stamina. Roads are faster than fields;
the wind cart is faster still. Rain showers sweep through with their own
sound, fireflies pulse after dark, villagers wave as you approach, and the
lighthouse beam sweeps the bay at night. A sparse plucked theme, birdsong
and wind are all synthesized — there are no audio files.

## Layout

- `game/index.html` — the page; `game/src/` — the game, one job per file:
  `world.js` (terrain, road, landmarks, scatter), `render.js` (software 3D,
  sky, day cycle), `entities.js` (villagers, deer, birds, fireflies),
  `quests.js` (the delivery chain), `hud.js` (quest card, minimap, full map,
  title/pause/win), `input.js`, `audio.js` (procedural sound), `main.js`
  (state, movement, interaction, loop)
- `main.ts` — hand-in program: copies `game/` + `screenshots/` to `/output`
  and writes `dossier.json` via `vendor/makefun-game.ts`
- `screenshots/` — four real renders of the game (`?shot=cover|map|cart|beacon`
  poses the live game for each one; see `shots.json`)
- `tools/verify.mjs` — headless logic checks (quest chain, terrain, road,
  signposts, shard hints, rotating small talk, courier ranks)

MIT licensed. Built for the make.fun "best open world game" bounty.
