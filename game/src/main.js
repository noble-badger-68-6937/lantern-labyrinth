// Lantern Labyrinth — entry point: input (keyboard + mouse), fixed-step
// loop, screen flow, best-time storage, screenshot/selftest hooks.

import { VIEW_W, VIEW_H, PLAY_W, STEP } from './config.js';
import { newRun, update, useFlare, dropChalk, setWaypoint, say } from './world.js';
import { draw, cameraFor, UI } from './render.js';
import { SoundBank } from './audio.js';
import { makeShot, runSelfTest } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7) || 7;
const sound = new SoundBank();

window.addEventListener('error', (e) => { document.title = `GAME ERROR: ${e.message}`; });

let state = newRun(0, seed);
const shot = params.get('shot');
if (shot) state = makeShot(shot, seed);
if (params.get('selftest')) {
  const result = runSelfTest();
  document.title = result.pass ? 'SELFTEST PASS' : `SELFTEST FAIL ${result.checks.join('; ')}`;
  window.__selftest = result;
  console.log(result.checks.join('\n'));
}

const keys = new Set();
let mouse = { x: 0, y: 0 };

function bestKey(level) { return `lantern-labyrinth.best.${level}`; }
function loadBest(level) {
  try { const v = localStorage.getItem(bestKey(level)); return v ? JSON.parse(v) : null; }
  catch { return null; }
}
function saveBest() {
  if (state.screen !== 'win') return;
  const prev = loadBest(state.levelIndex);
  if (!prev || state.time < prev.time) {
    try { localStorage.setItem(bestKey(state.levelIndex), JSON.stringify({ time: state.time, steps: state.steps })); } catch { /* private mode */ }
  }
}

function startLevel(levelIndex) {
  const keepScreen = 'play';
  state = newRun(levelIndex, seed);
  state.screen = keepScreen;
  state.best = loadBest(levelIndex);
  say(state, `Level ${levelIndex + 1}: ${state.level.name} — find ${state.level.shards} moon shards.`, 3.6);
  sound.ensure(); sound.click();
}

function handleEvents(events) {
  for (const e of events) {
    if (e === 'step') sound.step();
    else if (e === 'bump') sound.bump();
    else if (e === 'shard') sound.shard(state.shardsGot);
    else if (e === 'oil') sound.oil();
    else if (e === 'warn') sound.warn();
    else if (e === 'hurt') sound.hurt();
    else if (e === 'unlock') sound.unlock();
    else if (e === 'win') { sound.win(); saveBest(); }
    else if (e === 'lose') sound.lose();
  }
}

function inputVector() {
  let x = 0, y = 0;
  if (keys.has('arrowleft') || keys.has('a')) x -= 1;
  if (keys.has('arrowright') || keys.has('d')) x += 1;
  if (keys.has('arrowup') || keys.has('w')) y -= 1;
  if (keys.has('arrowdown') || keys.has('s')) y += 1;
  return { x, y, dash: keys.has('shift') };
}

window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(key)) e.preventDefault();
  keys.add(key);
  sound.ensure();
  if (key === 'm') { say(state, sound.toggleMute() ? 'Sound off.' : 'Sound on.', 1.4); return; }
  if (state.screen === 'title') {
    if (key === 'enter' || key === ' ') startLevel(state.levelIndex);
    if (key >= '1' && key <= '3') startLevel(Number(key) - 1);
    return;
  }
  if (state.screen === 'win' || state.screen === 'over') {
    if (key === 'enter' || key === ' ') {
      startLevel(state.screen === 'win' && state.levelIndex < 2 ? state.levelIndex + 1 : state.levelIndex);
    }
    if (key === 'r') startLevel(state.levelIndex);
    return;
  }
  if (key === 'p' || key === 'escape') {
    state.screen = state.screen === 'paused' ? 'play' : 'paused';
    sound.click();
    return;
  }
  if (state.screen !== 'play') return;
  if (key === ' ') { if (useFlare(state)) sound.flare(); else say(state, 'Not enough lantern oil for a flare.', 1.6); }
  if (key === 'c') { if (dropChalk(state)) sound.chalk(); }
  if (key === 'r') startLevel(state.levelIndex);
  if (key >= '1' && key <= '3') startLevel(Number(key) - 1);
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());

function canvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) / rect.width) * VIEW_W,
    y: ((e.clientY - rect.top) / rect.height) * VIEW_H,
  };
}

canvas.addEventListener('mousemove', (e) => { mouse = canvasPoint(e); });
canvas.addEventListener('click', (e) => {
  sound.ensure();
  const p = canvasPoint(e);
  for (const b of UI.buttons) {
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      if (b.id === 'play') startLevel(state.levelIndex);
      else if (b.id.startsWith('level')) startLevel(Number(b.id.slice(5)) - 1);
      else if (b.id === 'next') startLevel(Math.min(2, state.levelIndex + 1));
      else if (b.id === 'again') startLevel(state.levelIndex);
      return;
    }
  }
  if (state.screen === 'play' && p.x < PLAY_W) {
    const cam = cameraFor(state);
    if (setWaypoint(state, p.x + cam.x, p.y + cam.y)) {
      sound.click();
      say(state, 'Walking the dotted path — any key takes over.', 1.8);
    }
  }
});

let last = performance.now();
let acc = 0;
function frame(now) {
  acc += Math.min(0.1, (now - last) / 1000);
  last = now;
  while (acc >= STEP) {
    acc -= STEP;
    if (!shot) handleEvents(update(state, inputVector(), STEP));
    else state.elapsed += STEP; // screenshot scenes: gentle idle animation only
  }
  draw(ctx, state);
  requestAnimationFrame(frame);
}
draw(ctx, state);
requestAnimationFrame(frame);
