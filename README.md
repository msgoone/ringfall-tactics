# RINGFALL — 12x12 arena sheds a ring every 2 turns, 5 heroes, 4 classes, 14 enemies, 3 maps, 1 falling edge

[![make.fun](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600?utm_source=badge&utm_medium=readme)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/msgoone/ringfall-tactics/rank.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=badge&utm_medium=readme)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/msgoone/ringfall-tactics/reward.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=badge&utm_medium=readme)

A turn-based tactics game on a floating stone arena over an indigo void.
**Every 2 turns the outermost ring of tiles cracks ember-red, then falls** —
anyone standing on it falls with it. So the whole game is positioning:
shove enemies onto the falling edge and let the fall kill them for
**40 gold**, while your own heroes scramble inward as the board compresses
from 12x12 toward a 4x4 sudden death.

## The squad and the enemy

- **5 heroes, 4 classes** — Lancer (push 2), Archer (range 4, high ground
  +1), Warden (pull 2 + shield), Spark (chain lightning, +2 on the ring).
  Abilities combine: pull an enemy onto the ring, then push it off.
- **14 enemies** on the final map, 3 kinds — Brute (maul 6), Stinger
  (ranged spit), Husk (bursts on death, shoving its neighbours).
  Every enemy telegraphs its intent: a red badge shows its damage and a
  dashed arrow shows who it will hit.
- **Terrain changes the plan** — forest cover (-20% to be hit), high
  ground (+1 damage), cracked tiles that fall one ring early, and a
  central shrine that heals 3 as the ring squeezes everyone onto it.

## How a turn reads

Select a hero (click or Tab): blue move-range wash, red attack range.
Click an enemy and the **damage preview card** shows damage, hit %,
kill yes/no and the push/pull/chain result — with an amber arrow to the
tile the target will land on — before you commit. Misses explain
themselves: "MISS — COVER -20%" or "MISS — DODGED". Space ends the turn;
the enemy phase resolves, the ring clock ticks, and the fall-kill ledger
records every name the edge claimed.

## Campaign

**3 maps** (12x12 → 10x10 shrine compression → 12x12 with a cracked
centre), an upgrade draft of 1-of-3 between maps, gold from fall-kills,
S/A/B/C rank per map saved locally, plus Daily seed and Skirmish modes.
Procedural WebAudio (select, bow, lance, chain, ring crack and fall),
particles, floaters and screen shake. No assets, no network: open
`game/index.html` in a desktop browser and play.

## Layout

- `main.ts` — entry program; copies `game/` + `screenshots/` to `/output`
  and writes the dossier with the vendored kit builder.
- `game/src/data.js` — classes, enemies, maps, upgrades, terrain.
- `game/src/main.js` — rules, ring clock, intents, previews, rendering.
- `game/src/audio.js` — procedural sound cues.
- `vendor/makefun-game.ts` — kit vendor file, unchanged.
