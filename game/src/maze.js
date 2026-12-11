// Seeded maze generation: recursive backtracker over a cell graph, a few
// extra loops knocked through so a wrong turn is a detour, not a dead run.
// Walls live between cells; rendering expands cells to a tile grid.

export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const DIRS = [
  { dx: 1, dy: 0, wall: 'e', opp: 'w' },
  { dx: -1, dy: 0, wall: 'w', opp: 'e' },
  { dx: 0, dy: 1, wall: 's', opp: 'n' },
  { dx: 0, dy: -1, wall: 'n', opp: 's' },
];

export function generateMaze(cols, rows, loops, rng) {
  const cells = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    cells.push({ x, y, walls: { n: true, s: true, e: true, w: true }, seen: false });
  }
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows) ? null : cells[y * cols + x];
  const stack = [at(0, rows - 1)];
  stack[0].seen = true;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = DIRS.filter((d) => { const n = at(cur.x + d.dx, cur.y + d.dy); return n && !n.seen; });
    if (!options.length) { stack.pop(); continue; }
    const d = options[Math.floor(rng() * options.length)];
    const next = at(cur.x + d.dx, cur.y + d.dy);
    cur.walls[d.wall] = false;
    next.walls[d.opp] = false;
    next.seen = true;
    stack.push(next);
  }
  // Knock through a few walls to create loops / shortcuts.
  let opened = 0, guard = 0;
  while (opened < loops && guard++ < loops * 60) {
    const c = cells[Math.floor(rng() * cells.length)];
    const d = DIRS[Math.floor(rng() * 4)];
    const n = at(c.x + d.dx, c.y + d.dy);
    if (n && c.walls[d.wall]) { c.walls[d.wall] = false; n.walls[d.opp] = false; opened++; }
  }
  for (const c of cells) c.seen = false;
  return { cols, rows, cells, at };
}

export function neighbours(maze, cell) {
  const out = [];
  for (const d of DIRS) {
    if (!cell.walls[d.wall]) {
      const n = maze.at(cell.x + d.dx, cell.y + d.dy);
      if (n) out.push(n);
    }
  }
  return out;
}

// Breadth-first distances / path over the cell graph.
export function bfs(maze, from) {
  const dist = new Map([[from, 0]]);
  const prev = new Map();
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    for (const n of neighbours(maze, cur)) {
      if (!dist.has(n)) { dist.set(n, dist.get(cur) + 1); prev.set(n, cur); queue.push(n); }
    }
  }
  return { dist, prev };
}

export function pathTo(maze, from, to) {
  const { dist, prev } = bfs(maze, from);
  if (!dist.has(to)) return null;
  const path = [to];
  let cur = to;
  while (cur !== from) { cur = prev.get(cur); path.push(cur); }
  return path.reverse();
}

export function deadEnds(maze) {
  return maze.cells.filter((c) => neighbours(maze, c).length === 1);
}

// Spread picks far apart: sort candidates by distance from start, then take
// evenly spaced ones so shards force real exploration of separate wings.
export function spreadPicks(maze, start, count, rng, exclude = new Set()) {
  const { dist } = bfs(maze, start);
  const far = maze.cells
    .filter((c) => !exclude.has(c) && (dist.get(c) ?? 0) >= 6)
    .sort((a, b) => (dist.get(b) - dist.get(a)) || (hash2(a.x, a.y, 9) - hash2(b.x, b.y, 9)));
  const picks = [];
  const pool = far.slice(0, Math.max(count * 6, 18));
  while (picks.length < count && pool.length) {
    let best = null, bestScore = -1;
    for (const c of pool) {
      const nearest = picks.length
        ? Math.min(...picks.map((p) => Math.abs(p.x - c.x) + Math.abs(p.y - c.y)))
        : 99;
      const score = nearest * 3 + (dist.get(c) ?? 0) * 0.35 + rng() * 2;
      if (score > bestScore) { bestScore = score; best = c; }
    }
    picks.push(best);
    pool.splice(pool.indexOf(best), 1);
  }
  return picks;
}
