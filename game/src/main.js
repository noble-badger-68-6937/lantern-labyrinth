// Lantern Labyrinth — entry point: input, fixed-step loop, screens,
// best times, and the ?seed / ?shot / ?selftest URL modes.

import { VIEW_W, VIEW_H, PLAY_W, LEVELS } from './config.js';
import { bfsDistances, cellKey } from './maze.js';
import {
  newRun, update, useFlare, dropChalk, setWaypoint, cellCenter,
  gateOpen, mappedPercent, say,
} from './world.js';
import { draw, UI, cameraFor } from './render.js';
import { SoundBank } from './audio.js';
import { setupShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(window.location.search);
const seed = Number.parseInt(params.get('seed') || '7', 10) || 7;
const shotName = params.get('shot');
const sound = new SoundBank();

window.addEventListener('error', (event) => {
  document.title = `GAME ERROR: ${event.message}`;
});

function bestKey(levelIndex) {
  return `lantern-labyrinth.best.${levelIndex}`;
}

function loadBest(levelIndex) {
  try {
    const value = Number.parseFloat(window.localStorage.getItem(bestKey(levelIndex)));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function saveBest(levelIndex, time) {
  try {
    const previous = loadBest(levelIndex);
    if (previous === null || time < previous) {
      window.localStorage.setItem(bestKey(levelIndex), String(time));
    }
  } catch {
    // Private browsing and friends: best times are a nicety, not a need.
  }
}

let state = newRun(0, seed);
let best = loadBest(0);
const keys = new Set();

function startLevel(levelIndex, screen = 'playing') {
  state = newRun(levelIndex, seed);
  state.screen = screen;
  best = loadBest(levelIndex);
  if (screen === 'playing') {
    say(state, `Gather ${state.level.shards} moon shards to unchain the golden gate.`, 3.2);
  }
}

function handleEvents(events) {
  for (const event of events) {
    if (event === 'shard') sound.play('shard', state.shardsGot);
    else sound.play(event);
    if (event === 'win') saveBest(state.levelIndex, state.time);
  }
}

function currentInput() {
  let x = 0;
  let y = 0;
  if (keys.has('a') || keys.has('arrowleft')) x -= 1;
  if (keys.has('d') || keys.has('arrowright')) x += 1;
  if (keys.has('w') || keys.has('arrowup')) y -= 1;
  if (keys.has('s') || keys.has('arrowdown')) y += 1;
  return { x, y, dash: keys.has('shift') };
}

function advance() {
  if (state.screen === 'title') {
    state.screen = 'playing';
    say(state, `Gather ${state.level.shards} moon shards to unchain the golden gate.`, 3.2);
    sound.play('click');
  } else if (state.screen === 'win') {
    const next = state.levelIndex + 1;
    startLevel(next < LEVELS.length ? next : 0);
    sound.play('click');
  } else if (state.screen === 'over') {
    startLevel(state.levelIndex);
    sound.play('click');
  }
}

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
    event.preventDefault();
  }
  sound.ensure();
  keys.add(key === ' ' ? 'space' : key);
  if (event.repeat) return;

  if (key === 'enter') advance();
  else if (key === 'm') {
    const muted = sound.toggleMute();
    say(state, muted ? 'Sound off.' : 'Sound on.', 1.6);
  } else if (key === 'p' || key === 'escape') {
    if (state.screen === 'playing') state.screen = 'paused';
    else if (state.screen === 'paused') state.screen = 'playing';
  } else if (key === 'r') {
    startLevel(state.levelIndex, state.screen === 'title' ? 'title' : 'playing');
  } else if (key >= '1' && key <= '3') {
    startLevel(Number(key) - 1, state.screen === 'title' ? 'title' : 'playing');
  } else if (key === ' ' && state.screen === 'playing') {
    if (useFlare(state)) sound.play('flare');
    else say(state, 'Not enough flare oil — find a glowing flask.', 2);
  } else if (key === 'c' && state.screen === 'playing') {
    if (dropChalk(state)) sound.play('chalk');
  }
});

window.addEventListener('keyup', (event) => {
  const key = event.key.toLowerCase();
  keys.delete(key === ' ' ? 'space' : key);
});
window.addEventListener('blur', () => keys.clear());

canvas.addEventListener('pointerdown', (event) => {
  sound.ensure();
  const rect = canvas.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * VIEW_W;
  const y = ((event.clientY - rect.top) / rect.height) * VIEW_H;
  for (const b of UI.buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      if (b.id === 'enter' || b.id === 'next') advance();
      else if (b.id === 'resume') state.screen = 'playing';
      else if (b.id.startsWith('level')) {
        const levelIndex = Number(b.id.slice('level'.length));
        startLevel(levelIndex, 'title');
        sound.play('click');
      }
      return;
    }
  }
  if (state.screen === 'playing' && x < PLAY_W) {
    const cam = cameraFor(state);
    if (setWaypoint(state, x + cam.x, y + cam.y)) sound.play('click');
  }
});

// --- Self-test (?selftest=1): proves every maze is solvable end to end.
function runSelfTest() {
  const problems = [];
  const check = (ok, label) => { if (!ok) problems.push(label); };

  for (let levelIndex = 0; levelIndex < LEVELS.length; levelIndex++) {
    const run = newRun(levelIndex, seed);
    const distances = bfsDistances(run.maze, run.maze.start);
    check(
      distances.size === run.maze.cols * run.maze.rows,
      `level ${levelIndex + 1}: not every cell reachable`,
    );
    check(distances.has(cellKey(run.maze.exit.x, run.maze.exit.y)), `level ${levelIndex + 1}: exit unreachable`);
    check(run.shards.length === LEVELS[levelIndex].shards, `level ${levelIndex + 1}: shards not placed`);
    check(run.sentries.length === LEVELS[levelIndex].sentries, `level ${levelIndex + 1}: sentries not placed`);
  }

  // Wall collision: pushing north from the start cell for two seconds
  // must never leave the maze or cross a standing hedge.
  const probe = newRun(0, seed);
  probe.screen = 'playing';
  for (let i = 0; i < 120; i++) update(probe, { x: 0, y: -1, dash: true }, 1 / 60);
  check(probe.player.y > 0, 'collision: keeper escaped the maze');

  // The locked gate refuses entry.
  const locked = newRun(0, seed);
  locked.screen = 'playing';
  const gate = cellCenter(locked.maze.exit.x, locked.maze.exit.y);
  locked.player.x = gate.x;
  locked.player.y = gate.y + 20;
  locked.player.cx = locked.maze.exit.x;
  locked.player.cy = locked.maze.exit.y;
  update(locked, { x: 0, y: 0, dash: false }, 1 / 60);
  check(locked.screen === 'playing' && !gateOpen(locked), 'locked gate let the keeper through');

  // Full scripted playthrough: shards, then the gate, timed and counted.
  const run = newRun(0, seed);
  run.screen = 'playing';
  run.hearts = 99;
  const walk = (cx, cy) => {
    const target = cellCenter(cx, cy);
    setWaypoint(run, target.x, target.y);
    for (let i = 0; i < 60 * 60 && run.autoPath.length > 0 && run.screen === 'playing'; i++) {
      update(run, { x: 0, y: 0, dash: true }, 1 / 60);
    }
  };
  for (let guard = 0; guard < 8 && run.shardsGot < run.level.shards; guard++) {
    const distances = bfsDistances(run.maze, { x: run.player.cx, y: run.player.cy });
    let nearest = null;
    let nearestDist = Infinity;
    for (const shard of run.shards) {
      if (shard.taken) continue;
      const d = distances.get(cellKey(shard.cx, shard.cy));
      if (d !== undefined && d < nearestDist) {
        nearestDist = d;
        nearest = shard;
      }
    }
    if (!nearest) break;
    walk(nearest.cx, nearest.cy);
  }
  check(gateOpen(run), 'playthrough: gate never opened');
  const mappedBefore = mappedPercent(run);
  walk(run.maze.exit.x, run.maze.exit.y);
  check(run.screen === 'win', 'playthrough: reaching the open gate did not win');
  check(run.time > 0 && run.steps > 0, 'playthrough: run was not timed and step-counted');
  check(mappedBefore > 25, 'playthrough: map did not fill in');

  document.title = problems.length === 0 ? 'SELFTEST PASS' : `SELFTEST FAIL: ${problems.join('; ')}`;
  return problems.length === 0;
}

// --- Boot.
if (params.get('selftest') === '1') {
  runSelfTest();
} else if (shotName) {
  const scene = setupShot(shotName, seed);
  if (scene) {
    state = scene;
    best = null;
  }
}
window.__lanternState = () => state;

const STEP = 1 / 60;
let last = performance.now();
let accumulator = 0;
let clock = 0;

function frame(nowMs) {
  const now = nowMs / 1000;
  clock = now;
  let elapsed = Math.min(0.25, (nowMs - last) / 1000);
  last = nowMs;
  // Screenshot scenes hold their pose; only idle animation runs.
  if (!shotName && state.screen === 'playing') {
    accumulator += elapsed;
    while (accumulator >= STEP) {
      handleEvents(update(state, currentInput(), STEP));
      accumulator -= STEP;
      if (state.screen !== 'playing') {
        accumulator = 0;
        break;
      }
    }
  } else {
    accumulator = 0;
    elapsed = 0;
  }
  draw(ctx, state, clock, best);
  window.requestAnimationFrame(frame);
}
window.requestAnimationFrame(frame);
