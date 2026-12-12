// Lantern Labyrinth — shared constants: layout, levels, palette, scoring.
// Everything visual is drawn in code; there are no assets and no network.

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const PLAY_W = 896;          // maze viewport, left of the side panel
export const PANEL_X = 896;         // side panel starts here (384 px wide)
export const PANEL_W = VIEW_W - PANEL_X;
export const TILE = 42;             // one tile; a maze cell spans 2 tiles
export const CELL = TILE * 2;       // distance between neighbouring cell centres
export const OVERSCROLL = 118;      // camera may drift this far past the hedge

export const PLAYER_R = 13;
export const PLAYER_SPEED = 178;    // px per second
export const DASH_SPEED = 292;
export const SENTRY_SPEED = 74;
export const SENTRY_ALERT_MULT = 1.55;

export const LEVELS = [
  {
    name: 'The First Hedge',
    short: 'Hedge',
    cols: 17, rows: 12,
    shards: 3, sentries: 2, thorns: 5, oil: 4,
    loops: 7, par: 95,
  },
  {
    name: 'Thornwick Deep',
    short: 'Thornwick',
    cols: 21, rows: 14,
    shards: 4, sentries: 3, thorns: 9, oil: 5,
    loops: 10, par: 140,
  },
  {
    name: 'The Sunken Court',
    short: 'Sunken',
    cols: 25, rows: 16,
    shards: 5, sentries: 4, thorns: 13, oil: 6,
    loops: 14, par: 190,
  },
];

export const PALETTE = {
  night: '#071c2b',
  nightDeep: '#04121e',
  floorA: '#21506a',
  floorB: '#1b4258',
  floorEdge: 'rgba(94, 231, 224, 0.07)',
  hedgeTop: '#27a35c',
  hedgeMid: '#176b3a',
  hedgeDeep: '#0b3d22',
  hedgeLeaf: '#35c474',
  hedgeShadow: 'rgba(2, 24, 14, 0.55)',
  gold: '#ffc94d',
  goldDeep: '#c98a1d',
  cyan: '#5ee7e0',
  cyanDeep: '#1d9db4',
  cream: '#fff3d6',
  creamDim: 'rgba(255, 243, 214, 0.72)',
  orange: '#ff8b3d',
  cloak: '#e8641e',
  cloakDeep: '#9c3d0d',
  violet: '#8b5cf6',
  violetDeep: '#4c2a85',
  danger: '#ff5d5d',
  panel: '#0a2536',
  panelEdge: 'rgba(255, 201, 77, 0.55)',
  panelSoft: 'rgba(255, 243, 214, 0.08)',
};

export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(total / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

// Score rewards shards and oil, finishing under par, and a short route.
export function scoreFor(state) {
  const level = LEVELS[state.levelIndex];
  const shardPoints = state.shardsGot * 300;
  const oilPoints = state.oilGot * 50;
  const parBonus = Math.max(0, Math.round(level.par - state.time)) * 8;
  const stepPenalty = Math.max(0, state.steps - 60) * 2;
  const winBonus = state.screen === 'win' ? 500 : 0;
  return Math.max(0, shardPoints + oilPoints + parBonus - stepPenalty + winBonus);
}

export function starsFor(state) {
  const level = LEVELS[state.levelIndex];
  if (state.time <= level.par && state.hearts >= 3) return 3;
  if (state.time <= level.par * 1.6) return 2;
  return 1;
}

export function clamp(value, lo, hi) {
  return value < lo ? lo : value > hi ? hi : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function dist(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.hypot(dx, dy);
}
