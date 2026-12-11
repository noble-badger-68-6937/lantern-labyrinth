// Lantern Labyrinth — tuning, levels and palette.
// Original game: a lantern keeper crosses three moonlit hedge mazes,
// gathering moon shards to unchain the golden gate at the far corner.

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const PLAY_W = 896;          // maze viewport; right 384px is the map panel
export const TILE = 42;             // pixels per maze tile (walls are tiles too)
export const PLAYER_R = 13;
export const PLAYER_SPEED = 178;    // px/s
export const DASH_SPEED = 292;
export const SENTRY_SPEED = 74;
export const STEP = 1 / 60;

export const LEVELS = [
  { name: 'The First Hedge', cols: 17, rows: 12, shards: 3, sentries: 2, thorns: 5, oil: 4, loops: 7, par: 95 },
  { name: 'Thornwick Deep', cols: 21, rows: 14, shards: 4, sentries: 3, thorns: 9, oil: 5, loops: 10, par: 140 },
  { name: 'The Sunken Court', cols: 25, rows: 16, shards: 5, sentries: 4, thorns: 13, oil: 6, loops: 14, par: 190 },
];

export const PALETTE = {
  night: '#07131f', deep: '#0a1e2e', panel: '#0d2436', panelEdge: '#2b5a6e',
  floorA: '#21506a', floorB: '#1b4258', floorLine: '#0e2836',
  hedge: '#176b3a', hedgeTop: '#27a35c', hedgeLight: '#34b36b', moss: '#7ee2a0',
  stone: '#27566b', gold: '#ffc94d', goldBright: '#ffe9a8', amber: '#ff9d3c',
  cream: '#fff6df', muted: '#9fc6cf', cyan: '#5ee7e0', violet: '#b79cff',
  rose: '#ff7d9c', red: '#ff5d5d', cloak: '#ff8a3d', cloakDark: '#c85a1e',
};

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function levelScore(state) {
  const parBonus = Math.max(0, Math.round((state.level.par - state.time) * 8));
  return Math.max(0, state.shardsGot * 300 + state.oilGot * 50 + parBonus
    - Math.max(0, state.steps - 60) * 2 + (state.screen === 'win' ? 500 : 0));
}

export function starsFor(state) {
  if (state.time <= state.level.par && state.hearts >= 3) return 3;
  if (state.time <= state.level.par * 1.6) return 2;
  return 1;
}
