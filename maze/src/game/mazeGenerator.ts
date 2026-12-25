import { DIFFICULTIES } from './themes';
import {
  CellPos,
  ClassicMazePuzzle,
  MazeCell,
  MazeDifficultyId,
  WALL_E,
  WALL_N,
  WALL_S,
  WALL_W,
} from './types';

interface DirDef {
  dr: number;
  dc: number;
  bit: number;
  opposite: number;
}

export const DIRECTIONS: DirDef[] = [
  { dr: -1, dc: 0, bit: WALL_N, opposite: WALL_S },
  { dr: 0, dc: 1, bit: WALL_E, opposite: WALL_W },
  { dr: 1, dc: 0, bit: WALL_S, opposite: WALL_N },
  { dr: 0, dc: -1, bit: WALL_W, opposite: WALL_E },
];

export function createRng(seed?: number): () => number {
  let state = (seed ?? Math.floor(Math.random() * 0xffffffff)) >>> 0;
  if (state === 0) state = 0x9e3779b9;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function getOpenNeighbors(grid: MazeCell[][], r: number, c: number): CellPos[] {
  const rows = grid.length;
  const cols = grid[0].length;
  const walls = grid[r][c].walls;
  const out: CellPos[] = [];

  for (const d of DIRECTIONS) {
    if ((walls & d.bit) === 0) {
      const nr = r + d.dr;
      const nc = c + d.dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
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

/**
 * Generates an authentic classic black-and-white newspaper / school-worksheet rectangular maze:
 * - Pure spanning-tree Recursive Backtracker (one unique guaranteed solution + classic winding branches)
 * - Open Entrance gap at Top-Left (West outer wall) and Open Exit gap at Bottom-Right (East outer wall)
 */
export function generateClassicMaze(opts: {
  difficulty: MazeDifficultyId;
  puzzleNumber: number;
  seed?: number;
}): ClassicMazePuzzle {
  const cfg = DIFFICULTIES[opts.difficulty];
  const { cols, rows } = cfg;
  const rng = createRng(opts.seed);

  const grid: MazeCell[][] = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => ({
      r,
      c,
      walls: WALL_N | WALL_E | WALL_S | WALL_W,
    })),
  );

  const start: CellPos = { r: 0, c: 0 };
  const exit: CellPos = { r: rows - 1, c: cols - 1 };

  const visited = new Uint8Array(rows * cols);
  const stack: CellPos[] = [start];
  visited[0] = 1;

  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const unvisitedDirs: DirDef[] = [];
    for (const d of DIRECTIONS) {
      const nr = cur.r + d.dr;
      const nc = cur.c + d.dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !visited[nr * cols + nc]) {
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

  // Open true classic Entrance gap (left wall of top-left cell) and Exit gap (right wall of bottom-right cell)
  grid[start.r][start.c].walls &= ~WALL_W;
  grid[exit.r][exit.c].walls &= ~WALL_E;

  const solution = findShortestPath(grid, start, exit);

  return {
    cols,
    rows,
    grid,
    difficulty: opts.difficulty,
    puzzleNumber: opts.puzzleNumber,
    start,
    startOpenSide: 'W',
    exit,
    exitOpenSide: 'E',
    solution,
  };
}
