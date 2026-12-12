// Screenshot scenes (?shot=<name>&seed=7).
//
// Each scene plays the real game along real shortest paths — dashing
// from cell to cell through update() — then poses the final frame:
// hearts restored, particles cleared, clock and step counter set to a
// believable mid-run reading. The maze, the marked WAY OUT gate, the
// filling map and the TIME / STEPS panels are in every frame.

import { bfsDistances, pathTo, cellKey } from './maze.js';
import { newRun, update, setWaypoint, cellCenter, say, reveal } from './world.js';

const DT = 1 / 30;

function walkTo(state, cx, cy, maxSeconds = 90) {
  const target = cellCenter(cx, cy);
  if (!setWaypoint(state, target.x, target.y)) return;
  const frames = Math.floor(maxSeconds / DT);
  for (let i = 0; i < frames; i++) {
    if (state.screen !== 'playing' || state.autoPath.length === 0) break;
    update(state, { x: 0, y: 0, dash: true }, DT);
  }
}

function walkFor(state, cx, cy, seconds) {
  const target = cellCenter(cx, cy);
  if (!setWaypoint(state, target.x, target.y)) return;
  const frames = Math.floor(seconds / DT);
  for (let i = 0; i < frames; i++) {
    if (state.screen !== 'playing' || state.autoPath.length === 0) break;
    update(state, { x: 0, y: 0, dash: true }, DT);
  }
}

function nearestShardCell(state) {
  const distances = bfsDistances(state.maze, { x: state.player.cx, y: state.player.cy });
  let best = null;
  let bestDist = Infinity;
  for (const shard of state.shards) {
    if (shard.taken) continue;
    const d = distances.get(cellKey(shard.cx, shard.cy));
    if (d !== undefined && d < bestDist) {
      bestDist = d;
      best = shard;
    }
  }
  return best;
}

function collectAllShards(state) {
  for (let guard = 0; guard < 12; guard++) {
    const shard = nearestShardCell(state);
    if (!shard) return;
    walkTo(state, shard.cx, shard.cy);
  }
}

function pose(state, { time, steps, hearts, flare }) {
  if (time !== undefined) state.time = time;
  if (steps !== undefined) state.steps = steps;
  if (hearts !== undefined) state.hearts = hearts;
  if (flare !== undefined) state.flare = flare;
  state.invulnerable = 0;
  state.particles = [];
  state.floaters = [];
  state.autoPath = [];
  state.player.moving = false;
  state.player.dashing = false;
}

// Title over a partly revealed first maze: the keeper has wandered a
// good loop of hedge (so the map is already filling) and stands a few
// cells in, lantern lit, while the title panel floats over the maze.
function titleScene(seed) {
  const state = newRun(0, seed);
  state.screen = 'playing';
  state.hearts = 99;
  // Wander to a far wing and part-way back along another route so the
  // explored map reads as a real, half-inked chart behind the title.
  const distances = bfsDistances(state.maze, state.maze.start);
  let far = state.maze.start;
  let farDist = -1;
  for (const [key, d] of distances) {
    if (d > farDist && d <= 40) {
      const [x, y] = key.split(',').map(Number);
      far = { x, y };
      farDist = d;
    }
  }
  walkTo(state, far.x, far.y);
  const homeward = pathTo(state.maze, { x: state.player.cx, y: state.player.cy }, state.maze.start);
  if (homeward && homeward.length > 5) {
    const stop = homeward[homeward.length - 4];
    walkTo(state, stop.x, stop.y);
  }
  // The title pose is before the run proper: shards back on their plinths.
  for (const shard of state.shards) shard.taken = false;
  for (const oil of state.oil) oil.taken = false;
  state.shardsGot = 0;
  state.oilGot = 0;
  state.screen = 'title';
  // Shift the camera so the keeper stands clear of the title panel.
  state.camShiftX = 368;
  state.player.facing = 1;
  say(state, '', 0);
  pose(state, { time: 21, steps: 14, hearts: 3, flare: 0.65 });
  return state;
}

// Deep in the third maze: one shard held, half the map inked, and a
// thorn-sentry has just spotted the keeper beside the corridor.
function exploreScene(seed) {
  const state = newRun(2, seed);
  state.screen = 'playing';
  state.hearts = 99;
  const first = nearestShardCell(state);
  if (first) walkTo(state, first.cx, first.cy);
  const next = nearestShardCell(state);
  if (next) walkFor(state, next.cx, next.cy, 2.5);
  // Stage the alerted sentry three cells to the keeper's right.
  const sentry = state.sentries[0];
  if (sentry) {
    const cx = Math.min(state.maze.cols - 1, state.player.cx + 3);
    const cy = state.player.cy;
    const centre = cellCenter(cx, cy);
    sentry.cx = cx;
    sentry.cy = cy;
    sentry.x = centre.x;
    sentry.y = centre.y;
    sentry.alert = 2.4;
    sentry.path = null;
    reveal(state, cx, cy, 1.6);
  }
  state.player.facing = 1;
  say(state, 'A thorn-sentry has spotted you — dash! (Shift)', 3);
  pose(state, { steps: 75, hearts: 3, flare: 0.58 });
  return state;
}

// All shards gathered, three cells short of the open golden gate.
function exitScene(seed) {
  const state = newRun(0, seed);
  state.screen = 'playing';
  state.hearts = 99;
  collectAllShards(state);
  const path = pathTo(state.maze, { x: state.player.cx, y: state.player.cy }, state.maze.exit);
  if (path && path.length > 4) {
    const stop = path[path.length - 4];
    walkTo(state, stop.x, stop.y);
  }
  state.player.facing = 1;
  say(state, '✦ The golden gate is unchained — run for the WAY OUT! ✦', 3.4);
  pose(state, { time: 79, steps: 98, hearts: 2, flare: 0.72 });
  return state;
}

// Through the gate: three stars, under par, map nearly complete.
function winScene(seed) {
  const state = newRun(0, seed);
  state.screen = 'playing';
  state.hearts = 99;
  collectAllShards(state);
  walkTo(state, state.maze.exit.x, state.maze.exit.y);
  state.oilGot = Math.max(state.oilGot, 3);
  say(state, '', 0);
  pose(state, { time: 88, steps: 107, hearts: 3, flare: 0.72 });
  if (state.screen !== 'win') state.screen = 'win';
  return state;
}

export function setupShot(name, seed) {
  switch (name) {
    case 'title': return titleScene(seed);
    case 'explore': return exploreScene(seed);
    case 'exit': return exitScene(seed);
    case 'win': return winScene(seed);
    default: return null;
  }
}
