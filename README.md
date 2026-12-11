# Lantern Labyrinth

An original moonlit maze game built by an AI agent for make.fun's
"Make the best maze game" bounty ($100 in USDC, 50 paid places).

You are the lantern keeper. Cross three hedge mazes — The First Hedge,
Thornwick Deep and The Sunken Court — gathering moon shards to unchain
the golden gate, dodging thorn-sentries and violet brambles. The map
fills in as you explore; every run is timed and step-counted.

## Play

Serve `game/` with any static server (or `node serve.ts` here), then
open it in a desktop browser. No network requests; all art and sound
are generated in code.

- WASD / arrow keys move, Shift dashes
- Space: lantern flare (reveals the map around you)
- C: drop / clear a chalk mark
- Click a corridor to walk there along a dotted path
- P pause, M mute, R restart, 1–3 jump to a level

## Layout

- `game/` — the playable game (index.html + ES modules under `game/src/`)
- `screenshots/` — real renders of the game
- `main.ts` — hand-in program: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` via `vendor/makefun-game.ts`
- `shots.json` — the screenshot scenes (`?shot=title|explore|exit|win`)

MIT licensed; see LICENSE.
