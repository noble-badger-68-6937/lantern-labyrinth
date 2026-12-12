// Maze generation and graph helpers.
//
// The maze is a graph of cells. Each cell knows which of its four walls
// stand; rendering expands the graph into tiles (cell floors on odd/odd
// tiles, walls on the tiles between them). Generation is a recursive
// backtracker over the cell graph, then a few extra walls are knocked
// through so the maze has loops and shortcuts instead of one true path.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Deterministic 0..1 hash for decoration, so leaves, speckles and stars
// sit in the same place every frame without storing them anywhere.
export function hash2(x, y, salt = 0) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(salt | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const DIRS = [
  { name: 'n', dx: 0, dy: -1, opposite: 's' },
  { name: 's', dx: 0, dy: 1, opposite: 'n' },
  { name: 'e', dx: 1, dy: 0, opposite: 'w' },
  { name: 'w', dx: -1, dy: 0, opposite: 'e' },
];

export function cellKey(x, y) {
  return `${x},${y}`;
}

export function parseKey(key) {
  const [x, y] = key.split(',').map(Number);
  return { x, y };
}

export function generateMaze(cols, rows, loops, rng) {
  const cells = [];
  for (let y = 0; y < rows; y++) {
    const row = [];
    for (let x = 0; x < cols; x++) {
      row.push({ x, y, walls: { n: true, s: true, e: true, w: true }, seen: false });
    }
    cells.push(row);
  }

  // Recursive backtracker, written iteratively with an explicit stack.
  const stack = [cells[rows - 1][0]];
  stack[0].seen = true;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = [];
    for (const dir of DIRS) {
      const nx = current.x + dir.dx;
      const ny = current.y + dir.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (!cells[ny][nx].seen) options.push({ dir, cell: cells[ny][nx] });
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const { dir, cell: next } = options[Math.floor(rng() * options.length)];
    current.walls[dir.name] = false;
    next.walls[dir.opposite] = false;
    next.seen = true;
    stack.push(next);
  }

  // Knock through extra walls: loops give the keeper (and the sentries)
  // more than one way around, which makes chases and detours interesting.
  let knocked = 0;
  let guard = 0;
  while (knocked < loops && guard < loops * 60) {
    guard++;
    const x = Math.floor(rng() * cols);
    const y = Math.floor(rng() * rows);
    const dir = DIRS[Math.floor(rng() * DIRS.length)];
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
    if (!cells[y][x].walls[dir.name]) continue;
    cells[y][x].walls[dir.name] = false;
    cells[ny][nx].walls[dir.opposite] = false;
    knocked++;
  }

  for (const row of cells) for (const cell of row) delete cell.seen;
  return { cols, rows, cells, start: { x: 0, y: rows - 1 }, exit: { x: cols - 1, y: 0 } };
}

export function neighbours(maze, x, y) {
  const cell = maze.cells[y][x];
  const out = [];
  for (const dir of DIRS) {
    if (cell.walls[dir.name]) continue;
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (nx < 0 || ny < 0 || nx >= maze.cols || ny >= maze.rows) continue;
    out.push({ x: nx, y: ny });
  }
  return out;
}

// Breadth-first distances from one cell to every reachable cell.
export function bfsDistances(maze, from) {
  const dist = new Map();
  const queue = [from];
  dist.set(cellKey(from.x, from.y), 0);
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const d = dist.get(cellKey(cur.x, cur.y));
    for (const next of neighbours(maze, cur.x, cur.y)) {
      const key = cellKey(next.x, next.y);
      if (!dist.has(key)) {
        dist.set(key, d + 1);
        queue.push(next);
      }
    }
  }
  return dist;
}

// Shortest cell path from `from` to `to`, inclusive of both ends,
// or null when the target cannot be reached.
export function pathTo(maze, from, to) {
  if (from.x === to.x && from.y === to.y) return [{ x: from.x, y: from.y }];
  const prev = new Map();
  const queue = [from];
  prev.set(cellKey(from.x, from.y), null);
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    for (const next of neighbours(maze, cur.x, cur.y)) {
      const key = cellKey(next.x, next.y);
      if (prev.has(key)) continue;
      prev.set(key, cur);
      if (next.x === to.x && next.y === to.y) {
        const path = [next];
        let step = cur;
        while (step) {
          path.unshift(step);
          step = prev.get(cellKey(step.x, step.y));
        }
        return path;
      }
      queue.push(next);
    }
  }
  return null;
}

export function deadEnds(maze) {
  const out = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (neighbours(maze, x, y).length === 1) out.push({ x, y });
    }
  }
  return out;
}

// Pick `count` cells spread far apart and far from the start, avoiding
// every cell in `excluded`. Greedy: each new pick maximises the distance
// to its nearest already-picked cell plus a share of its distance from
// the start, so shards, oil, thorns and sentries land in separate wings.
export function spreadPicks(maze, count, excluded, rng, minFromStart = 6) {
  const fromStart = bfsDistances(maze, maze.start);
  const candidates = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const key = cellKey(x, y);
      if (excluded.has(key)) continue;
      const d = fromStart.get(key);
      if (d === undefined || d < minFromStart) continue;
      candidates.push({ x, y, fromStart: d, jitter: rng() * 2.5 });
    }
  }
  const picks = [];
  const pickDistances = [];
  while (picks.length < count && candidates.length > 0) {
    let best = null;
    let bestScore = -Infinity;
    for (const cand of candidates) {
      let nearest = 26;
      for (const distMap of pickDistances) {
        const d = distMap.get(cellKey(cand.x, cand.y));
        if (d !== undefined && d < nearest) nearest = d;
      }
      const score = nearest * 2 + cand.fromStart * 0.55 + cand.jitter;
      if (score > bestScore) {
        bestScore = score;
        best = cand;
      }
    }
    picks.push({ x: best.x, y: best.y });
    pickDistances.push(bfsDistances(maze, best));
    candidates.splice(candidates.indexOf(best), 1);
  }
  return picks;
}
