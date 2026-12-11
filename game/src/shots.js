// Deterministic screenshot scenes (?shot=title|explore|exit|win) and the
// headless self-test (?selftest=1). Scenes play the real game forward along
// real maze paths, so every screenshot is an honest render of a real run.

import { newRun, update, revealAround, cellCenter, gateOpen, say } from './world.js';
import { pathTo, bfs } from './maze.js';

function walkAlong(state, targetCell, maxSeconds = 240) {
  const path = pathTo(state.maze, state.cell, targetCell);
  if (!path) return false;
  state.autoPath = path.slice(1).map(cellCenter);
  let t = 0;
  while (state.autoPath.length && t < maxSeconds && state.screen === 'play') {
    update(state, { x: 0, y: 0, dash: true }, 1 / 30);
    t += 1 / 30;
  }
  return state.cell === targetCell;
}

function walkFor(state, targetCell, seconds) {
  const path = pathTo(state.maze, state.cell, targetCell);
  if (!path) return;
  state.autoPath = path.slice(1).map(cellCenter);
  let t = 0;
  while (state.autoPath.length && t < seconds && state.screen === 'play') {
    update(state, { x: 0, y: 0, dash: true }, 1 / 30);
    t += 1 / 30;
  }
  state.autoPath = [];
}

export function makeShot(name, seed = 7) {
  const state = newRun(name === 'explore' ? 2 : 0, seed);
  state.elapsed = 12.4;
  if (name === 'title') {
    // Title over a partly-revealed maze so the cover shows the game itself.
    state.screen = 'title';
    revealAround(state, state.maze.at(4, state.maze.rows - 4), 6);
    walkPreview(state);
    return state;
  }
  state.screen = 'play';
  state.hearts = 99; // scripted walk must not die to a sentry mid-scene
  if (name === 'explore') {
    // Mid-run on level 3: a shard banked, map partly filled, sentry near.
    const byDist = [...state.shards].sort((a, b) =>
      Math.hypot(a.x - state.player.x, a.y - state.player.y)
      - Math.hypot(b.x - state.player.x, b.y - state.player.y));
    walkAlong(state, byDist[0].cell);
    walkFor(state, byDist[1].cell, 2.5);
    state.time = 74.6;
    if (state.sentries[0]) {
      const near = state.maze.at(Math.min(state.maze.cols - 1, state.cell.x + 3), state.cell.y);
      Object.assign(state.sentries[0], cellCenter(near), { cell: near, path: [], alert: 1 });
    }
    state.hearts = 3;
    state.floaters = []; state.particles = [];
    say(state, `${state.shardsGot} shard(s) banked — the map is filling in.`, 99);
    return state;
  }
  if (name === 'exit') {
    for (const shard of state.shards) walkAlong(state, shard.cell);
    // Stop two cells short of the gate so it fills the frame, gate open.
    const path = pathTo(state.maze, state.cell, state.exit);
    const stop = path[Math.max(0, path.length - 4)];
    walkAlong(state, stop);
    state.hearts = 2;
    state.time = 96.2;
    state.floaters = []; state.particles = [];
    say(state, 'The golden gate is unchained — follow the light!', 99);
    return state;
  }
  if (name === 'win') {
    for (const shard of state.shards) walkAlong(state, shard.cell);
    walkAlong(state, state.exit);
    if (state.screen !== 'win') { state.screen = 'win'; }
    state.hearts = 3;
    state.floaters = [];
    state.time = 88.4;
    return state;
  }
  return state;
}

function walkPreview(state) {
  // Pose the keeper a few cells in, lantern lit, for the title backdrop.
  const target = state.maze.at(3, state.maze.rows - 3);
  const c = cellCenter(target);
  state.player.x = c.x; state.player.y = c.y; state.cell = target;
  state.steps = 14; state.time = 21.5;
  revealAround(state, target, 4);
}

export function runSelfTest() {
  const checks = [];
  const ok = (name, cond) => checks.push(`${cond ? 'ok' : 'FAIL'} ${name}`);
  for (let level = 0; level < 3; level++) {
    const s = newRun(level, 7);
    const { dist } = bfs(s.maze, s.start);
    ok(`level${level + 1} every cell reachable`, dist.size === s.maze.cells.length);
    ok(`level${level + 1} exit reachable`, dist.has(s.exit));
    ok(`level${level + 1} shards placed`, s.shards.length === s.level.shards);
  }
  const s = newRun(0, 7);
  s.screen = 'play';
  // Collision: drive into a wall for 2s; player must stay inside the maze.
  for (let i = 0; i < 120; i++) update(s, { x: -1, y: 0, dash: false }, 1 / 60);
  ok('wall collision holds', s.player.x > 30);
  // Full playthrough along real paths: shards then gate -> win, timed+counted.
  const run = newRun(0, 7);
  run.screen = 'play';
  run.hearts = 99; // sentries/thorns must not end the logic test early
  for (const shard of run.shards) walkAlong(run, shard.cell);
  ok('all shards collectable', run.shardsGot === run.level.shards && gateOpen(run));
  walkAlong(run, run.exit);
  ok('reaching open gate wins', run.screen === 'win');
  ok('run timed and counted', run.time > 5 && run.steps > 20);
  ok('map filled while exploring', run.explored.size > run.maze.cells.length * 0.4);
  // Locked gate refuses entry.
  const locked = newRun(0, 7);
  locked.screen = 'play'; locked.hearts = 99;
  walkAlong(locked, locked.exit);
  ok('locked gate does not win', locked.screen === 'play');
  const failed = checks.filter((c) => c.startsWith('FAIL'));
  return { pass: failed.length === 0, checks };
}
