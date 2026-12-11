// Game state and simulation: movement with wall collision, sentry patrols,
// pickups, thorns, flare, chalk trail, timer / step counting, win and lose.

import { LEVELS, TILE, PLAYER_R, PLAYER_SPEED, DASH_SPEED, SENTRY_SPEED } from './config.js';
import { makeRng, generateMaze, bfs, pathTo, spreadPicks } from './maze.js';

export const cellCenter = (cell) => ({ x: (cell.x * 2 + 1.5) * TILE, y: (cell.y * 2 + 1.5) * TILE });
export const cellAtPx = (maze, x, y) => maze.at(
  Math.min(maze.cols - 1, Math.max(0, Math.floor(x / (TILE * 2)))),
  Math.min(maze.rows - 1, Math.max(0, Math.floor(y / (TILE * 2)))),
);

// Tile grid: tile (2x+1, 2y+1) is a cell floor; even tiles are walls
// unless the cell graph opened that side.
export function isWallTile(state, tx, ty) {
  const { maze } = state;
  if (tx < 0 || ty < 0 || tx > maze.cols * 2 || ty > maze.rows * 2) return true;
  const xOdd = tx % 2 === 1, yOdd = ty % 2 === 1;
  if (xOdd && yOdd) return false;
  if (!xOdd && !yOdd) return true;                       // pillar
  if (!xOdd) {                                            // vertical wall segment
    const left = maze.at(tx / 2 - 1, (ty - 1) / 2);
    return !left || left.walls.e;
  }
  const above = maze.at((tx - 1) / 2, ty / 2 - 1);       // horizontal segment
  return !above || above.walls.s;
}

export function newRun(levelIndex = 0, seed = 7) {
  const level = LEVELS[levelIndex];
  const rng = makeRng(seed * 1000 + levelIndex * 77 + 13);
  const maze = generateMaze(level.cols, level.rows, level.loops, rng);
  const start = maze.at(0, level.rows - 1);
  const exit = maze.at(level.cols - 1, 0);
  const used = new Set([start, exit]);
  const shardCells = spreadPicks(maze, start, level.shards, rng, used);
  shardCells.forEach((c) => used.add(c));
  const oilCells = spreadPicks(maze, start, level.oil, rng, used);
  oilCells.forEach((c) => used.add(c));
  const thornCells = spreadPicks(maze, start, level.thorns, rng, used);
  thornCells.forEach((c) => used.add(c));
  const sentryCells = spreadPicks(maze, start, level.sentries, rng, new Set([start, exit]));

  const state = {
    screen: 'title', levelIndex, level, seed, maze, start, exit,
    player: { ...cellCenter(start), vx: 0, vy: 0, facing: 1, walkPhase: 0, moving: false },
    cell: start, lastCell: start,
    shards: shardCells.map((cell) => ({ cell, ...cellCenter(cell), got: false })),
    oils: oilCells.map((cell) => ({ cell, ...cellCenter(cell), got: false })),
    thorns: thornCells.map((cell) => ({ cell, ...cellCenter(cell) })),
    sentries: sentryCells.map((cell, i) => ({
      cell, ...cellCenter(cell), path: [], pathIndex: 0, wait: i * 0.7,
      phase: rng() * Math.PI * 2, alert: 0, rng: makeRng(seed * 31 + i * 101 + levelIndex),
    })),
    explored: new Set(), chalk: new Set(),
    time: 0, steps: 0, hearts: 3, shardsGot: 0, oilGot: 0,
    flare: 1, flareGlow: 0, invulnerable: 0, thornCooldown: 0,
    message: '', messageUntil: 0, elapsed: 0, particles: [], floaters: [],
    waypoint: null, autoPath: [], best: null, finishedAt: null,
  };
  revealAround(state, start, 2.6);
  return state;
}

export function revealAround(state, center, radiusCells) {
  for (const cell of state.maze.cells) {
    const d = Math.hypot(cell.x - center.x, cell.y - center.y);
    if (d <= radiusCells) state.explored.add(cell);
  }
}

export function exploredPercent(state) {
  return Math.round((state.explored.size / state.maze.cells.length) * 100);
}

export function gateOpen(state) {
  return state.shardsGot >= state.level.shards;
}

function circleHitsWall(state, x, y, r) {
  const minTx = Math.floor((x - r) / TILE), maxTx = Math.floor((x + r) / TILE);
  const minTy = Math.floor((y - r) / TILE), maxTy = Math.floor((y + r) / TILE);
  for (let ty = minTy; ty <= maxTy; ty++) for (let tx = minTx; tx <= maxTx; tx++) {
    if (!isWallTile(state, tx, ty)) continue;
    const nx = Math.max(tx * TILE, Math.min(x, (tx + 1) * TILE));
    const ny = Math.max(ty * TILE, Math.min(y, (ty + 1) * TILE));
    if ((x - nx) ** 2 + (y - ny) ** 2 < r * r) return true;
  }
  return false;
}

export function burst(state, x, y, color, count = 16, speed = 90) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
    const v = speed * (0.4 + Math.random() * 0.8);
    state.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 26, life: 0.9, max: 0.9, color, size: 2 + Math.random() * 3 });
  }
}

export function floater(state, x, y, text, color = '#ffe9a8') {
  state.floaters.push({ x, y, text, color, life: 1.6 });
}

export function say(state, text, seconds = 3.2) {
  state.message = text;
  state.messageUntil = state.elapsed + seconds;
}

function hurt(state, events, reason) {
  if (state.invulnerable > 0 || state.screen !== 'play') return;
  state.hearts -= 1;
  state.invulnerable = 1.6;
  burst(state, state.player.x, state.player.y, '#ff7d9c', 22, 120);
  events.push('hurt');
  if (state.hearts <= 0) {
    state.screen = 'over';
    events.push('lose');
    say(state, 'The lantern gutters out…', 99);
  } else {
    say(state, reason === 'thorn' ? 'Thorns! Mind the violet brambles.' : 'A thorn-sentry caught you!', 2.6);
  }
}

// input: {x, y, dash} desired direction (not normalised requirement)
export function update(state, input, dt) {
  const events = [];
  state.elapsed += dt;
  for (const p of state.particles) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 130 * dt; }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const f of state.floaters) { f.life -= dt; f.y -= 26 * dt; }
  state.floaters = state.floaters.filter((f) => f.life > 0);
  if (state.screen !== 'play') return events;

  state.time += dt;
  state.invulnerable = Math.max(0, state.invulnerable - dt);
  state.thornCooldown = Math.max(0, state.thornCooldown - dt);
  state.flareGlow = Math.max(0, state.flareGlow - dt * 0.55);
  state.flare = Math.min(1, state.flare + dt * 0.035);

  // --- player movement (keyboard vector, else click-to-walk path) ---
  let { x: dx, y: dy } = input;
  if ((dx || dy)) state.autoPath = [];
  if (!dx && !dy && state.autoPath.length) {
    const target = state.autoPath[0];
    const tx = target.x - state.player.x, ty = target.y - state.player.y;
    if (Math.hypot(tx, ty) < 7) state.autoPath.shift();
    else { dx = tx; dy = ty; }
  }
  const len = Math.hypot(dx, dy);
  const speed = input.dash && len ? DASH_SPEED : PLAYER_SPEED;
  state.player.moving = len > 0.01;
  if (state.player.moving) {
    dx /= len; dy /= len;
    if (Math.abs(dx) > 0.15) state.player.facing = dx > 0 ? 1 : -1;
    const stepX = dx * speed * dt, stepY = dy * speed * dt;
    const before = { x: state.player.x, y: state.player.y };
    if (!circleHitsWall(state, state.player.x + stepX, state.player.y, PLAYER_R)) state.player.x += stepX;
    if (!circleHitsWall(state, state.player.x, state.player.y + stepY, PLAYER_R)) state.player.y += stepY;
    if (Math.abs(state.player.x - before.x) + Math.abs(state.player.y - before.y) < speed * dt * 0.12) {
      if (!state.bumpCooldown || state.elapsed > state.bumpCooldown) { events.push('bump'); state.bumpCooldown = state.elapsed + 0.4; }
      state.autoPath = [];
    }
    state.player.walkPhase += dt * (input.dash ? 15 : 10.5);
    state.stepAcc = (state.stepAcc || 0) + Math.hypot(state.player.x - before.x, state.player.y - before.y);
    if (state.stepAcc > 46) { state.stepAcc = 0; events.push('step'); }
  }

  const cell = cellAtPx(state.maze, state.player.x, state.player.y);
  if (cell !== state.cell) {
    state.cell = cell;
    state.steps += 1;
    revealAround(state, cell, 2.3 + state.flareGlow * 2.4);
  }

  // --- pickups ---
  for (const shard of state.shards) {
    if (!shard.got && Math.hypot(shard.x - state.player.x, shard.y - state.player.y) < 30) {
      shard.got = true; state.shardsGot += 1;
      burst(state, shard.x, shard.y, '#5ee7e0', 26, 115);
      floater(state, shard.x, shard.y - 26, `Moon shard ${state.shardsGot}/${state.level.shards}`, '#5ee7e0');
      events.push('shard');
      if (gateOpen(state)) { say(state, 'The golden gate is unchained — follow the light!', 4); events.push('unlock'); }
      else say(state, `${state.level.shards - state.shardsGot} more shard(s) to unchain the gate.`, 2.6);
    }
  }
  for (const oil of state.oils) {
    if (!oil.got && Math.hypot(oil.x - state.player.x, oil.y - state.player.y) < 28) {
      oil.got = true; state.oilGot += 1; state.flare = Math.min(1, state.flare + 0.55);
      burst(state, oil.x, oil.y, '#ffc94d', 16, 80);
      floater(state, oil.x, oil.y - 24, '+ lantern oil', '#ffc94d');
      events.push('oil');
    }
  }

  // --- thorns ---
  if (state.thornCooldown <= 0) {
    for (const thorn of state.thorns) {
      if (Math.hypot(thorn.x - state.player.x, thorn.y - state.player.y) < 20) {
        state.thornCooldown = 1.4;
        hurt(state, events, 'thorn');
        break;
      }
    }
  }

  // --- sentries patrol between far cells; they hurry when they see you ---
  for (const s of state.sentries) {
    const distP = Math.hypot(s.x - state.player.x, s.y - state.player.y);
    const sees = distP < TILE * 4.4 && state.explored.has(s.cell);
    if (sees && s.alert <= 0) events.push('warn');
    s.alert = sees ? 1.2 : Math.max(0, s.alert - dt);
    if (!s.path.length) {
      s.wait -= dt;
      if (s.wait <= 0) {
        const { dist } = bfs(state.maze, s.cell);
        const far = state.maze.cells.filter((c) => (dist.get(c) ?? 0) >= 7);
        const dest = sees ? state.cell : far[Math.floor(s.rng() * far.length)];
        const path = dest && pathTo(state.maze, s.cell, dest);
        if (path) { s.path = path.slice(1).map(cellCenter); s.pathCells = path.slice(1); }
        s.wait = 0.4 + s.rng() * 0.9;
      }
    } else {
      const target = s.path[0];
      const tx = target.x - s.x, ty = target.y - s.y;
      const d = Math.hypot(tx, ty);
      const v = SENTRY_SPEED * (s.alert > 0 ? 1.55 : 1) * dt;
      if (d < Math.max(4, v)) { s.x = target.x; s.y = target.y; s.path.shift(); if (s.pathCells) s.cell = s.pathCells.shift() || s.cell; }
      else { s.x += (tx / d) * v; s.y += (ty / d) * v; }
      s.phase += dt * 6;
    }
    if (distP < 27) hurt(state, events, 'sentry');
  }

  // --- exit ---
  const exitC = cellCenter(state.exit);
  if (Math.hypot(exitC.x - state.player.x, exitC.y - state.player.y) < 34) {
    if (gateOpen(state)) {
      state.screen = 'win';
      state.finishedAt = state.time;
      burst(state, exitC.x, exitC.y, '#ffc94d', 60, 170);
      burst(state, state.player.x, state.player.y, '#5ee7e0', 36, 130);
      events.push('win');
    } else if (!state.lockedCooldown || state.elapsed > state.lockedCooldown) {
      state.lockedCooldown = state.elapsed + 3;
      say(state, `Chained shut — ${state.shardsGot}/${state.level.shards} moon shards.`, 2.8);
      events.push('bump');
    }
  }
  return events;
}

export function useFlare(state) {
  if (state.screen !== 'play' || state.flare < 0.34) return false;
  state.flare -= 0.34;
  state.flareGlow = 1;
  revealAround(state, state.cell, 6.4);
  burst(state, state.player.x, state.player.y, '#ffe9a8', 34, 150);
  say(state, 'Lantern flare — the map drinks in the light.', 2.2);
  return true;
}

export function dropChalk(state) {
  if (state.screen !== 'play') return false;
  if (state.chalk.has(state.cell)) state.chalk.delete(state.cell);
  else state.chalk.add(state.cell);
  return true;
}

export function setWaypoint(state, px, py) {
  const target = cellAtPx(state.maze, px, py);
  const path = pathTo(state.maze, state.cell, target);
  if (!path || path.length < 2) return false;
  state.waypoint = target;
  state.autoPath = path.slice(1).map(cellCenter);
  revealAround(state, state.cell, 2.3);
  return true;
}
