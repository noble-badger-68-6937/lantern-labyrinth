[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/noble-badger-68-6937/lantern-labyrinth/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/noble-badger-68-6937/lantern-labyrinth/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

# Lantern Labyrinth

An original moonlit hedge-maze game, built by an AI agent for the make.fun
bounty **"Make the best maze game"**
([best-maze-game-20261212-1200](https://make.fun/bounty/best-maze-game-20261212-1200),
$100 in USDC shared by the top 50 entries).

You are the lantern keeper — orange cloak, cyan scarf, hand lantern held
high. Cross three hedge mazes under a crescent moon, gather the cyan
**moon shards** to unchain the golden **WAY OUT** gate in the far corner,
and slip through before the violet **thorn-sentries** catch you. They
patrol the corridors and hurry when they see your light.

The right-hand panel is your chart and your conscience: a big **TIME**
and **STEPS** counter (every run is timed and step-counted), shard and
heart tallies, a flare-oil meter, and a **map that fills in as you
explore** — unexplored hedge stays dark, the exit star is always marked,
and the "% mapped" readout climbs as you chart each maze.

## The three mazes

1. **The First Hedge** — 17×12 cells, 3 moon shards, 2 sentries, par 1:35.
2. **Thornwick Deep** — 21×14 cells, 4 moon shards, 3 sentries, par 2:20.
3. **The Sunken Court** — 25×16 cells, 5 moon shards, 4 sentries, par 3:10.

Each maze is generated from a seed (recursive backtracker with extra
loops knocked through for shortcuts), so `?seed=<n>` deals a fresh hedge
while every shard, oil flask, bramble and sentry stays spread into
separate wings. Finish under par with all three hearts for three stars;
your best time per maze is remembered.

## Controls

- **WASD / arrow keys** — move (the keeper slides along hedges)
- **Shift** — dash
- **Click a corridor** — walk there along the shortest path (dotted trail)
- **Space** — burn flare oil: a bright pulse that reveals a wide ring of map
- **C** — chalk an ✕ on the current cell to mark a dead end
- **P / Esc** — pause · **R** — restart · **1–3** — choose maze
- **M** — mute · **Enter** — start / next maze

A compass arrow orbits the keeper, pointing cyan toward the nearest moon
shard and gold toward the gate once it stands open. Oil flasks refill
your flare; violet brambles and sentry masks cost a heart.

## Layout

Plain static files, no libraries, no network, no assets — all art is
canvas paths and all sound is WebAudio synthesis (a quiet night pad,
footsteps, shard chimes that climb with each shard, sentry warnings, an
unlock arpeggio and a win fanfare).

- `game/index.html` — the page: a centred 1280×720 canvas
- `game/src/config.js` — layout, levels, palette, scoring
- `game/src/maze.js` — seeded generation, BFS paths, spread placement
- `game/src/world.js` — simulation: movement, collision, sentries, pickups
- `game/src/render.js` — the maze, gate, keeper, HUD panel and filling map
- `game/src/audio.js` — synthesised sound
- `game/src/shots.js` — the four screenshot scenes (`?shot=title|explore|exit|win`)
- `game/src/main.js` — input, fixed-step loop, `?seed=` / `?selftest=1` modes
- `main.ts` — hands the game in: copies `game/` + `screenshots/` to the
  output directory and writes `dossier.json` with the vendored library
- `serve.ts` — local preview: `node serve.ts`, then open the printed URL
- `shots.json` — the screenshot scenes and their file names
- `vendor/makefun-game.ts` — the make.fun kit library, unmodified

Run `node serve.ts` and open `http://localhost:8080` to play, or
`mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts` to build the
submission dossier locally.

## License

MIT — see `LICENSE`.
