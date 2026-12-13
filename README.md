# Banner of the Ninth Lantern

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/hitomiinaraa/best-turn-based-tactics-20261213-hitomi/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/hitomiinaraa/best-turn-based-tactics-20261213-hitomi/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

Bounty: https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600

A complete, original turn-based tactics game in plain canvas and WebAudio.
No libraries, no image files, no network requests: every tile, figure,
banner and sound is drawn or synthesised by the code in `game/src/`.

Eight lanterns have gone dark along the drowned causeway. Tonight the
Ashen Host comes for the ninth. Five lantern wardens hold the old bridge
against Commander Varg and his host — defeat Varg, or rout the Host, and
the light survives the night. Lose all five wardens and the shrine falls.

## How to play

- Pick a difficulty on the title screen (Story / Standard / Hard), then
  press **Light the Lantern — Begin**.
- Units act one at a time in Speed order; the strip at the top shows the
  turn order with the active unit marked NOW.
- **Move:** blue tiles are reachable this activation. Hover for a dashed
  path preview, click to move. `U` undoes a move.
- **Attack:** red tiles are weapon reach. Hover a foe for the combat
  forecast (hit %, damage, crit %, counterattack), click to pin it,
  click again or press Enter to strike.
- **Ability:** `Q` or the star button. Sera's Shield Wall, Bram's
  Piercing Thrust, Ilya's Lantern Volley, Nox's Ember Nova and Lio's
  Radiant Mend each run on their own cooldown.
- **Act then move:** strike first and the warden may still fall back at
  half movement. `Space` waits, `E` ends the turn for all remaining
  wardens, `Tab` swaps to the next warden in the queue.
- **Terrain matters:** duskwood and ruins give cover, watch hills sharpen
  aim and extend bows, the shrine heals its holder, the channel blocks
  movement, and the bridge is the chokepoint both armies must fight over.
- **Danger zone:** `D` paints every tile the Host could strike next
  round in purple. Reinforcements wade in on round 3 — plan for them.
- Keys: arrows / WASD cursor, Enter confirm, Esc cancel, `H` help,
  `M` mute, `R` restart. Victory is graded S / A / B by rounds and
  survivors, with a full battle summary.

## The squad and the Host

Wardens: Sera Vale (Warden, sword and shield), Bram Holt (Lancer,
reach 2), Ilya Fen (Archer, range 2-3), Nox Ember (Pyre Adept, area
fire), Lio Hart (Mender, healing). The Ashen Host fields cinder brutes,
ash skirmishers, a pale hexer who curses accuracy, ash archers, and
Commander Varg — a boss with an aura that strengthens nearby allies and
an Ashen Wave area attack. Enemy units score every reachable tile and
target before acting, favour cover, focus wounded wardens, and hunt the
mender.

## Running it

Serve the game folder with the bundled tiny server (Node 22+):

```
node serve.ts
```

then open the printed local address in desktop Chrome. Any static file
server pointed at `game/` works just as well; the game plays fully
offline.

Deterministic staging for screenshots is built in: `?seed=` fixes the
dice, and `?shot=cover|move|combat|boss` stages four mid-battle scenes
(listed in `shots.json`). Normal play needs no query string.

## Layout

- `game/index.html` — page shell and canvas.
- `game/src/data.js` — map, terrain, unit blueprints, difficulties.
- `game/src/engine.js` — battle state, movement, combat, abilities.
- `game/src/ai.js` — Ashen Host decision scoring.
- `game/src/render.js` — all canvas art and HUD.
- `game/src/audio.js` — WebAudio synth effects.
- `game/src/main.js` — input, turn orchestration, staged scenes.
- `main.ts` — hands the entry in: copies `game/` and `screenshots/` to
  the output directory and writes `dossier.json`.
- `screenshots/` — four real renders of the game at 1280x800.

MIT licensed; see `LICENSE`.
