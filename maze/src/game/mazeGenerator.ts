import { DIFFICULTIES } from './themes';
import {
  CardinalSide,
  CellPos,
  ClassicMazePuzzle,
  MazeCell,
  MazeDifficultyId,
  MazeShapeId,
  WALL_E,
  WALL_N,
  WALL_S,
  WALL_W,
} from './types';

interface DirDef {
  side: CardinalSide;
  dr: number;
  dc: number;
  bit: number;
  opposite: number;
}

export const DIRECTIONS: DirDef[] = [
  { side: 'N', dr: -1, dc: 0, bit: WALL_N, opposite: WALL_S },
  { side: 'E', dr: 0, dc: 1, bit: WALL_E, opposite: WALL_W },
  { side: 'S', dr: 1, dc: 0, bit: WALL_S, opposite: WALL_N },
  { side: 'W', dr: 0, dc: -1, bit: WALL_W, opposite: WALL_E },
];

export function sideToWallBit(side: CardinalSide): number {
  switch (side) {
    case 'N':
      return WALL_N;
    case 'E':
      return WALL_E;
    case 'S':
      return WALL_S;
    case 'W':
      return WALL_W;
  }
}

export function createRng(seed?: number): () => number {
  let state = (seed ?? Math.floor(Math.random() * 0xffffffff)) >>> 0;
  if (state === 0) state = 0x9e3779b9;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function isCellInShape(r: number, c: number, rows: number, cols: number, shape: MazeShapeId): boolean {
  if (shape === 'rectangle') return true;

  const cx = (cols - 1) * 0.5;
  const cy = (rows - 1) * 0.5;
  const nx = (c - cx) / Math.max(1, cols * 0.5);
  const ny = (r - cy) / Math.max(1, rows * 0.5);

  if (shape === 'circle') {
    return nx * nx + ny * ny <= 0.96;
  }
  if (shape === 'diamond') {
    return Math.abs(nx) + Math.abs(ny) <= 1.02;
  }
  // Cross / Plus shape
  return Math.abs(nx) <= 0.44 || Math.abs(ny) <= 0.44;
}

export function getOpenNeighbors(grid: MazeCell[][], r: number, c: number): CellPos[] {
  const rows = grid.length;
  const cols = grid[0].length;
  const cell = grid[r][c];
  if (!cell.active) return [];

  const out: CellPos[] = [];
  for (const d of DIRECTIONS) {
    if ((cell.walls & d.bit) === 0) {
      const nr = r + d.dr;
      const nc = c + d.dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && grid[nr][nc].active) {
        out.push({ r: nr, c: nc });
      }
    }
  }
  return out;
}

export function findShortestPath(grid: MazeCell[][], from: CellPos, to: CellPos): CellPos[] {
  if (from.r === to.r && from.c === to.c) return [from];

  const rows = grid.length;
  const cols = grid[0].length;
  const visited = new Uint8Array(rows * cols);
  const parent = new Int32Array(rows * cols).fill(-1);

  const startIdx = from.r * cols + from.c;
  const goalIdx = to.r * cols + to.c;
  const queue: number[] = [startIdx];
  visited[startIdx] = 1;

  let head = 0;
  let found = false;
  while (head < queue.length) {
    const cur = queue[head++];
    if (cur === goalIdx) {
      found = true;
      break;
    }
    const r = Math.floor(cur / cols);
    const c = cur % cols;
    for (const nb of getOpenNeighbors(grid, r, c)) {
      const nIdx = nb.r * cols + nb.c;
      if (!visited[nIdx]) {
        visited[nIdx] = 1;
        parent[nIdx] = cur;
        queue.push(nIdx);
      }
    }
  }

  if (!found) return [];
  const path: CellPos[] = [];
  let cur = goalIdx;
  while (cur !== -1) {
    path.push({ r: Math.floor(cur / cols), c: cur % cols });
    cur = parent[cur];
  }
  path.reverse();
  return path;
}

function getBoundaryOpenSide(
  grid: MazeCell[][],
  pos: CellPos,
  preferred: CardinalSide[],
): CardinalSide {
  const rows = grid.length;
  const cols = grid[0].length;
  for (const side of preferred) {
    const d = DIRECTIONS.find((dir) => dir.side === side)!;
    const nr = pos.r + d.dr;
    const nc = pos.c + d.dc;
    if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || !grid[nr][nc].active) {
      return side;
    }
  }
  return preferred[0];
}

function isBoundaryCell(grid: MazeCell[][], r: number, c: number): boolean {
  if (!grid[r][c].active) return false;
  const rows = grid.length;
  const cols = grid[0].length;
  for (const d of DIRECTIONS) {
    const nr = r + d.dr;
    const nc = c + d.dc;
    if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || !grid[nr][nc].active) {
      return true;
    }
  }
  return false;
}

/**
 * Generates a pure, guaranteed-unique-solution classic newspaper / school-worksheet maze!
 * - Uses true spanning-tree Recursive Backtracker (so there is ONE crisp, authentic solution path
 *   and plenty of winding classic dead-end branches — just like real printed mazes!)
 * - Supports Classic Rectangle, Circle, Diamond, and Cross shapes.
 * - Opens real outer-wall Entrance & Exit gaps with START -> and -> FINISH markers.
 */
export function generateClassicMaze(opts: {
  difficulty: MazeDifficultyId;
  shape: MazeShapeId;
  puzzleNumber: number;
  seed?: number;
}): ClassicMazePuzzle {
  const cfg = DIFFICULTIES[opts.difficulty];
  const rng = createRng(opts.seed);

  // For circular/diamond/cross shapes, use a balanced square-ish grid so shapes look geometric!
  const cols = opts.shape === 'rectangle' ? cfg.cols : Math.max(cfg.rows, Math.round((cfg.cols + cfg.rows) * 0.5) | 1);
  const rows = opts.shape === 'rectangle' ? cfg.rows : cols;

  const grid: MazeCell[][] = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => ({
      r,
      c,
      active: isCellInShape(r, c, rows, cols, opts.shape),
      walls: WALL_N | WALL_E | WALL_S | WALL_W,
    })),
  );

  // Find center active cell to guarantee full connectivity across the masked shape
  const centerR = Math.floor(rows / 2);
  const centerC = Math.floor(cols / 2);
  const reachable = new Uint8Array(rows * cols);
  const floodQ: CellPos[] = [{ r: centerR, c: centerC }];
  reachable[centerR * cols + centerC] = 1;
  let fh = 0;
  while (fh < floodQ.length) {
    const cur = floodQ[fh++];
    for (const d of DIRECTIONS) {
      const nr = cur.r + d.dr;
      const nc = cur.c + d.dc;
      if (
        nr >= 0 &&
        nr < rows &&
        nc >= 0 &&
        nc < cols &&
        grid[nr][nc].active &&
        !reachable[nr * cols + nc]
      ) {
        reachable[nr * cols + nc] = 1;
        floodQ.push({ r: nr, c: nc });
      }
    }
  }
  // Deactivate any tiny disconnected corner islands (if any)
  let activeCellCount = 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (grid[r][c].active && !reachable[r * cols + c]) {
        grid[r][c].active = false;
      }
      if (grid[r][c].active) activeCellCount += 1;
    }
  }

  // Pick crisp classic Start cell along the top-left / left boundary
  const boundaryCells: CellPos[] = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (isBoundaryCell(grid, r, c)) boundaryCells.push({ r, c });
    }
  }

  let start: CellPos = boundaryCells[0];
  if (opts.shape === 'rectangle') {
    // Classic top-left entrance (row 0, col 0) or left edge upper third
    start = { r: 0, c: 0 };
  } else {
    // Pick leftmost-upper boundary cell for clean left-to-right newspaper flow
    start = boundaryCells.reduce((best, cur) =>
      cur.c * 1.4 + cur.r < best.c * 1.4 + best.r ? cur : best,
    );
  }

  // Carve pure spanning-tree maze via Randomized Recursive Backtracker (true newspaper feel:
  // long winding corridors + deceptive forks, guaranteed unique solution!)
  const visited = new Uint8Array(rows * cols);
  const stack: CellPos[] = [start];
  visited[start.r * cols + start.c] = 1;

  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const unvisitedDirs: DirDef[] = [];
    for (const d of DIRECTIONS) {
      const nr = cur.r + d.dr;
      const nc = cur.c + d.dc;
      if (
        nr >= 0 &&
        nr < rows &&
        nc >= 0 &&
        nc < cols &&
        grid[nr][nc].active &&
        !visited[nr * cols + nc]
      ) {
        unvisitedDirs.push(d);
      }
    }

    if (unvisitedDirs.length === 0) {
      stack.pop();
      continue;
    }

    const chosen = unvisitedDirs[Math.floor(rng() * unvisitedDirs.length)];
    const nr = cur.r + chosen.dr;
    const nc = cur.c + chosen.dc;
    grid[cur.r][cur.c].walls &= ~chosen.bit;
    grid[nr][nc].walls &= ~chosen.opposite;
    visited[nr * cols + nc] = 1;
    stack.push({ r: nr, c: nc });
  }

  // Pick the Exit on the boundary farthest from Start via BFS so the puzzle is genuinely rewarding!
  const dist = new Int32Array(rows * cols).fill(-1);
  const q: CellPos[] = [start];
  dist[start.r * cols + start.c] = 0;
  let qh = 0;
  while (qh < q.length) {
    const cur = q[qh++];
    const nd = dist[cur.r * cols + cur.c] + 1;
    for (const nb of getOpenNeighbors(grid, cur.r, cur.c)) {
      const idx = nb.r * cols + nb.c;
      if (dist[idx] === -1) {
        dist[idx] = nd;
        q.push(nb);
      }
    }
  }

  let exit: CellPos = boundaryCells[boundaryCells.length - 1];
  if (opts.shape === 'rectangle') {
    // Prefer bottom-right area boundary with max BFS distance (classic newspaper start-top-left, finish-bottom-right!)
    let bestScore = -1;
    for (const b of boundaryCells) {
      if (b.r === start.r && b.c === start.c) continue;
      const d = dist[b.r * cols + b.c];
      const cornerBias = b.r === rows - 1 && b.c === cols - 1 ? d * 0.25 : 0;
      const rightBottomBias = (b.c / cols + b.r / rows) * (d * 0.12);
      const score = d + cornerBias + rightBottomBias;
      if (score > bestScore) {
        bestScore = score;
        exit = b;
      }
    }
  } else {
    let bestD = -1;
    for (const b of boundaryCells) {
      if (b.r === start.r && b.c === start.c) continue;
      const d = dist[b.r * cols + b.c];
      if (d > bestD) {
        bestD = d;
        exit = b;
      }
    }
  }

  // Open authentic physical gaps in the outer wall at Start and Exit!
  const startOpenSide = getBoundaryOpenSide(grid, start, ['W', 'N', 'S', 'E']);
  const exitOpenSide = getBoundaryOpenSide(grid, exit, ['E', 'S', 'N', 'W']);
  grid[start.r][start.c].walls &= ~sideToWallBit(startOpenSide);
  grid[exit.r][exit.c].walls &= ~sideToWallBit(exitOpenSide);

  const solution = findShortestPath(grid, start, exit);

  return {
    cols,
    rows,
    grid,
    shape: opts.shape,
    difficulty: opts.difficulty,
    puzzleNumber: opts.puzzleNumber,
    start,
    startOpenSide,
    exit,
    exitOpenSide,
    solution,
    activeCellCount,
  };
}
