// World simulation: one run of one maze.
//
// update() advances the keeper, the sentries and every timer, and
// returns a list of event names ('shard', 'hurt', 'unlock', ...) that
// the caller turns into sound. Rendering only reads this state.

import {
  CELL, TILE, LEVELS, PLAYER_R, PLAYER_SPEED, DASH_SPEED,
  SENTRY_SPEED, SENTRY_ALERT_MULT, clamp, dist,
} from './config.js';
import {
  mulberry32, generateMaze, bfsDistances, pathTo, spreadPicks, cellKey,
} from './maze.js';

export function cellCenter(cx, cy) {
  return { x: (2 * cx + 1.5) * TILE, y: (2 * cy + 1.5) * TILE };
}

export function pixelToCell(px, py) {
  return {
    x: Math.floor((px / TILE - 1) / 2),
    y: Math.floor((py / TILE - 1) / 2),
  };
}

export function mazePixelSize(maze) {
  return { w: (2 * maze.cols + 1) * TILE, h: (2 * maze.rows + 1) * TILE };
}

// Is tile (tx, ty) hedge? Cell floors sit on odd/odd tiles; the tile
// between two cells is hedge exactly when the shared wall stands, and
// every even/even corner tile is hedge.
export function isWallTile(maze, tx, ty) {
  const maxTx = 2 * maze.cols;
  const maxTy = 2 * maze.rows;
  if (tx < 0 || ty < 0 || tx > maxTx || ty > maxTy) return true;
  const oddX = tx % 2 === 1;
  const oddY = ty % 2 === 1;
  if (oddX && oddY) return false;
  if (!oddX && !oddY) return true;
  if (!oddX) {
    // Vertical wall tile between cell (tx/2 - 1, cy) and (tx/2, cy).
    const cy = (ty - 1) / 2;
    if (tx === 0 || tx === maxTx) return true;
    return maze.cells[cy][tx / 2 - 1].walls.e;
  }
  // Horizontal wall tile between cell (cx, ty/2 - 1) and (cx, ty/2).
  const cx = (tx - 1) / 2;
  if (ty === 0 || ty === maxTy) return true;
  return maze.cells[ty / 2 - 1][cx].walls.s;
}

function placeAll(maze, level, rng) {
  const taken = new Set([cellKey(maze.start.x, maze.start.y), cellKey(maze.exit.x, maze.exit.y)]);
  const claim = (picks) => {
    for (const pick of picks) taken.add(cellKey(pick.x, pick.y));
    return picks;
  };
  const shards = claim(spreadPicks(maze, level.shards, taken, rng));
  const oil = claim(spreadPicks(maze, level.oil, taken, rng));
  const thorns = claim(spreadPicks(maze, level.thorns, taken, rng));
  const sentries = claim(spreadPicks(maze, level.sentries, taken, rng, 8));
  const withPixels = (picks) => picks.map((p) => ({ cx: p.x, cy: p.y, ...cellCenter(p.x, p.y), taken: false }));
  return {
    shards: withPixels(shards),
    oil: withPixels(oil),
    thorns: withPixels(thorns),
    sentries: sentries.map((p, i) => ({
      cx: p.x, cy: p.y, ...cellCenter(p.x, p.y),
      path: null, pathIndex: 0, alert: 0, repath: i * 0.7, phase: rng() * Math.PI * 2,
    })),
  };
}

export function newRun(levelIndex, seed) {
  const level = LEVELS[levelIndex];
  const rng = mulberry32(seed * 100003 + levelIndex * 7919 + 17);
  const maze = generateMaze(level.cols, level.rows, level.loops, rng);
  const placed = placeAll(maze, level, rng);
  const startPx = cellCenter(maze.start.x, maze.start.y);
  const state = {
    levelIndex,
    seed,
    level,
    maze,
    rng,
    screen: 'title', // title | playing | paused | win | over
    player: {
      x: startPx.x, y: startPx.y, r: PLAYER_R,
      cx: maze.start.x, cy: maze.start.y,
      facing: 1, walkPhase: 0, moving: false, dashing: false,
    },
    shards: placed.shards,
    oil: placed.oil,
    thorns: placed.thorns,
    sentries: placed.sentries,
    shardsGot: 0,
    oilGot: 0,
    hearts: 3,
    flare: 0.65,
    flareGlow: 0,
    time: 0,
    steps: 0,
    explored: new Set(),
    chalk: new Set(),
    particles: [],
    floaters: [],
    autoPath: [],
    message: '',
    messageT: 0,
    invulnerable: 0,
    thornCooldown: 0,
    gateMessageCooldown: 0,
    bumpCooldown: 0,
    stepSoundT: 0,
    finishedAt: 0,
  };
  reveal(state, maze.start.x, maze.start.y, 2.6);
  return state;
}

export function gateOpen(state) {
  return state.shardsGot >= state.level.shards;
}

export function mappedPercent(state) {
  const total = state.maze.cols * state.maze.rows;
  return Math.round((state.explored.size / total) * 100);
}

// The side-panel map fills in as the keeper explores: every cell within
// `radius` cells of the keeper is inked onto the map for good.
export function reveal(state, cx, cy, radius) {
  const r = Math.ceil(radius);
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= state.maze.cols || y >= state.maze.rows) continue;
      if (Math.hypot(x - cx, y - cy) <= radius) state.explored.add(cellKey(x, y));
    }
  }
}

function burst(state, x, y, colour, count, speed = 130) {
  for (let i = 0; i < count; i++) {
    const angle = state.rng() * Math.PI * 2;
    const v = speed * (0.35 + state.rng() * 0.85);
    state.particles.push({
      x, y,
      vx: Math.cos(angle) * v,
      vy: Math.sin(angle) * v - 26,
      life: 0.55 + state.rng() * 0.6,
      maxLife: 1.15,
      colour,
      size: 2 + state.rng() * 3.4,
    });
  }
}

function floater(state, x, y, text, colour) {
  state.floaters.push({ x, y, text, colour, life: 1.5 });
}

export function say(state, text, seconds = 2.6) {
  state.message = text;
  state.messageT = seconds;
}

function circleHitsWall(maze, x, y, r) {
  const minTx = Math.floor((x - r) / TILE);
  const maxTx = Math.floor((x + r) / TILE);
  const minTy = Math.floor((y - r) / TILE);
  const maxTy = Math.floor((y + r) / TILE);
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (!isWallTile(maze, tx, ty)) continue;
      const nearX = clamp(x, tx * TILE, tx * TILE + TILE);
      const nearY = clamp(y, ty * TILE, ty * TILE + TILE);
      if (Math.hypot(x - nearX, y - nearY) < r) return true;
    }
  }
  return false;
}

// Move a circle axis by axis so it slides along hedges instead of
// sticking to them. Returns true when a wall blocked part of the move.
function moveCircle(state, body, dx, dy) {
  let blocked = false;
  if (dx !== 0) {
    if (circleHitsWall(state.maze, body.x + dx, body.y, body.r ?? 13)) blocked = true;
    else body.x += dx;
  }
  if (dy !== 0) {
    if (circleHitsWall(state.maze, body.x, body.y + dy, body.r ?? 13)) blocked = true;
    else body.y += dy;
  }
  return blocked;
}

function hurt(state, events, sourceX, sourceY) {
  if (state.invulnerable > 0 || state.screen !== 'playing') return;
  state.hearts -= 1;
  state.invulnerable = 1.6;
  events.push('hurt');
  burst(state, state.player.x, state.player.y, '#ff5d5d', 18, 150);
  floater(state, state.player.x, state.player.y - 34, '-1 ♥', '#ff8f8f');
  // A small shove away from whatever hurt the keeper.
  const angle = Math.atan2(state.player.y - sourceY, state.player.x - sourceX);
  moveCircle(state, state.player, Math.cos(angle) * 16, Math.sin(angle) * 16);
  if (state.hearts <= 0) {
    state.screen = 'over';
    state.finishedAt = state.time;
    events.push('lose');
    burst(state, state.player.x, state.player.y, '#ffc94d', 42, 190);
  } else {
    say(state, 'Ouch! The thorns bite — keep your lantern high.', 2.2);
  }
}

function sentryTargetCell(state, sentry) {
  const distances = bfsDistances(state.maze, { x: sentry.cx, y: sentry.cy });
  const far = [];
  for (const [key, d] of distances) {
    if (d >= 7) {
      const [x, y] = key.split(',').map(Number);
      far.push({ x, y });
    }
  }
  if (far.length === 0) return { x: sentry.cx, y: sentry.cy };
  return far[Math.floor(state.rng() * far.length)];
}

function updateSentry(state, sentry, dt, events) {
  const player = state.player;
  const cell = pixelToCell(sentry.x, sentry.y);
  sentry.cx = clamp(cell.x, 0, state.maze.cols - 1);
  sentry.cy = clamp(cell.y, 0, state.maze.rows - 1);

  const seesPlayer =
    dist(sentry.x, sentry.y, player.x, player.y) < TILE * 4.4 &&
    state.explored.has(cellKey(sentry.cx, sentry.cy));
  if (seesPlayer && sentry.alert <= 0) {
    sentry.alert = 2.4;
    events.push('warn');
    floater(state, sentry.x, sentry.y - 40, '!', '#ff5d5d');
    sentry.path = pathTo(state.maze, { x: sentry.cx, y: sentry.cy }, { x: player.cx, y: player.cy });
    sentry.pathIndex = 1;
    sentry.repath = 0.9;
  } else if (seesPlayer) {
    sentry.alert = Math.max(sentry.alert, 1.2);
  } else if (sentry.alert > 0) {
    sentry.alert -= dt;
  }

  sentry.repath -= dt;
  const pathDone = !sentry.path || sentry.pathIndex >= sentry.path.length;
  if (pathDone || (sentry.alert > 0 && sentry.repath <= 0)) {
    const goal = sentry.alert > 0
      ? { x: player.cx, y: player.cy }
      : sentryTargetCell(state, sentry);
    sentry.path = pathTo(state.maze, { x: sentry.cx, y: sentry.cy }, goal);
    sentry.pathIndex = 1;
    sentry.repath = sentry.alert > 0 ? 0.9 : 2.5;
  }

  if (sentry.path && sentry.pathIndex < sentry.path.length) {
    const targetCell = sentry.path[sentry.pathIndex];
    const target = cellCenter(targetCell.x, targetCell.y);
    const dx = target.x - sentry.x;
    const dy = target.y - sentry.y;
    const d = Math.hypot(dx, dy);
    const speed = SENTRY_SPEED * (sentry.alert > 0 ? SENTRY_ALERT_MULT : 1);
    if (d < 4) {
      sentry.pathIndex++;
    } else {
      sentry.x += (dx / d) * Math.min(d, speed * dt);
      sentry.y += (dy / d) * Math.min(d, speed * dt);
    }
  }
  sentry.phase += dt * (sentry.alert > 0 ? 9 : 5);

  if (dist(sentry.x, sentry.y, player.x, player.y) < 27) {
    hurt(state, events, sentry.x, sentry.y);
  }
}

function checkPickups(state, events) {
  const player = state.player;
  for (const shard of state.shards) {
    if (shard.taken) continue;
    if (dist(player.x, player.y, shard.x, shard.y) < 30) {
      shard.taken = true;
      state.shardsGot++;
      events.push('shard');
      burst(state, shard.x, shard.y, '#5ee7e0', 26, 160);
      floater(state, shard.x, shard.y - 36, 'MOON SHARD', '#5ee7e0');
      if (gateOpen(state)) {
        events.push('unlock');
        say(state, '✦ The golden gate is unchained — run for the WAY OUT! ✦', 3.4);
        const gate = cellCenter(state.maze.exit.x, state.maze.exit.y);
        burst(state, gate.x, gate.y, '#ffc94d', 36, 180);
      } else {
        const left = state.level.shards - state.shardsGot;
        say(state, `Moon shard gathered — ${left} more to unchain the gate.`, 2.6);
      }
    }
  }
  for (const oil of state.oil) {
    if (oil.taken) continue;
    if (dist(player.x, player.y, oil.x, oil.y) < 28) {
      oil.taken = true;
      state.oilGot++;
      state.flare = clamp(state.flare + 0.55, 0, 1);
      events.push('oil');
      burst(state, oil.x, oil.y, '#ffc94d', 16, 120);
      floater(state, oil.x, oil.y - 32, '+ FLARE OIL', '#ffc94d');
    }
  }
  if (state.thornCooldown <= 0) {
    for (const thorn of state.thorns) {
      if (dist(player.x, player.y, thorn.x, thorn.y) < 20) {
        state.thornCooldown = 1.4;
        hurt(state, events, thorn.x, thorn.y);
        break;
      }
    }
  }
}

function checkExit(state, events) {
  const gate = cellCenter(state.maze.exit.x, state.maze.exit.y);
  if (dist(state.player.x, state.player.y, gate.x, gate.y) >= 34) return;
  if (gateOpen(state)) {
    state.screen = 'win';
    state.finishedAt = state.time;
    events.push('win');
    burst(state, gate.x, gate.y, '#ffc94d', 60, 230);
    burst(state, gate.x, gate.y, '#5ee7e0', 40, 180);
    say(state, '', 0);
  } else if (state.gateMessageCooldown <= 0) {
    state.gateMessageCooldown = 3;
    events.push('bump');
    say(
      state,
      `Chained shut — ${state.shardsGot}/${state.level.shards} moon shards. The gate needs them all.`,
      2.8,
    );
  }
}

// input: { x, y } desired direction (not normalised), dash: boolean.
export function update(state, input, dt) {
  const events = [];
  if (state.screen !== 'playing') return events;
  const player = state.player;

  state.time += dt;
  state.messageT = Math.max(0, state.messageT - dt);
  state.invulnerable = Math.max(0, state.invulnerable - dt);
  state.thornCooldown = Math.max(0, state.thornCooldown - dt);
  state.gateMessageCooldown = Math.max(0, state.gateMessageCooldown - dt);
  state.bumpCooldown = Math.max(0, state.bumpCooldown - dt);
  state.flareGlow = Math.max(0, state.flareGlow - dt * 0.45);
  state.flare = clamp(state.flare + dt * 0.035, 0, 1);

  // Movement: keys win over a click-to-walk route; any key cancels it.
  let mx = input.x || 0;
  let my = input.y || 0;
  if (mx !== 0 || my !== 0) state.autoPath = [];
  if (mx === 0 && my === 0 && state.autoPath.length > 0) {
    const target = state.autoPath[0];
    const dx = target.x - player.x;
    const dy = target.y - player.y;
    if (Math.hypot(dx, dy) < 5) {
      state.autoPath.shift();
    } else {
      mx = dx;
      my = dy;
    }
  }
  const length = Math.hypot(mx, my);
  player.moving = length > 0;
  player.dashing = Boolean(input.dash) && player.moving;
  if (player.moving) {
    const speed = player.dashing ? DASH_SPEED : PLAYER_SPEED;
    const vx = (mx / length) * speed * dt;
    const vy = (my / length) * speed * dt;
    if (mx !== 0) player.facing = mx > 0 ? 1 : -1;
    const blocked = moveCircle(state, player, vx, vy);
    if (blocked && state.autoPath.length > 0) state.autoPath = [];
    if (blocked && state.bumpCooldown <= 0) {
      state.bumpCooldown = 0.45;
      events.push('bump');
    }
    player.walkPhase += dt * (player.dashing ? 15 : 10.5);
    state.stepSoundT -= dt;
    if (state.stepSoundT <= 0) {
      state.stepSoundT = player.dashing ? 0.24 : 0.34;
      events.push('step');
    }
  }

  // Entering a new cell is one step, and inks more of the map.
  const cell = pixelToCell(player.x, player.y);
  const cx = clamp(cell.x, 0, state.maze.cols - 1);
  const cy = clamp(cell.y, 0, state.maze.rows - 1);
  if (cx !== player.cx || cy !== player.cy) {
    player.cx = cx;
    player.cy = cy;
    state.steps++;
    reveal(state, cx, cy, 1.85 + state.flareGlow * 2.4);
  }

  checkPickups(state, events);
  for (const sentry of state.sentries) updateSentry(state, sentry, dt, events);
  if (state.screen === 'playing') checkExit(state, events);

  for (const p of state.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.92;
    p.vy = p.vy * 0.92 + 60 * dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const f of state.floaters) {
    f.life -= dt;
    f.y -= 26 * dt;
  }
  state.floaters = state.floaters.filter((f) => f.life > 0);
  return events;
}

// Burn lantern oil for a bright flare that reveals a wide ring of map.
export function useFlare(state) {
  if (state.screen !== 'playing' || state.flare < 0.34) return false;
  state.flare -= 0.34;
  state.flareGlow = 1;
  reveal(state, state.player.cx, state.player.cy, 6.4);
  burst(state, state.player.x, state.player.y, '#ffd98a', 30, 210);
  say(state, 'Flare! The hedges glow and the map drinks in the light.', 2.2);
  return true;
}

// Chalk an X on the current cell (or rub it out) to mark a dead end.
export function dropChalk(state) {
  if (state.screen !== 'playing') return false;
  const key = cellKey(state.player.cx, state.player.cy);
  if (state.chalk.has(key)) state.chalk.delete(key);
  else state.chalk.add(key);
  return true;
}

// Click-to-walk: route along the shortest cell path to a clicked point.
export function setWaypoint(state, px, py) {
  const cell = pixelToCell(px, py);
  const cx = clamp(cell.x, 0, state.maze.cols - 1);
  const cy = clamp(cell.y, 0, state.maze.rows - 1);
  const path = pathTo(state.maze, { x: state.player.cx, y: state.player.cy }, { x: cx, y: cy });
  if (!path || path.length < 2) {
    state.autoPath = [];
    return false;
  }
  state.autoPath = path.slice(1).map((c) => cellCenter(c.x, c.y));
  return true;
}

// Nearest remaining shard (for the compass), or null when all are held.
export function nearestShard(state) {
  let best = null;
  let bestDist = Infinity;
  for (const shard of state.shards) {
    if (shard.taken) continue;
    const d = dist(state.player.x, state.player.y, shard.x, shard.y);
    if (d < bestDist) {
      bestDist = d;
      best = shard;
    }
  }
  return best;
}

export { CELL };
