import {
  CellPos,
  CollectibleItem,
  MazeCell,
  MazeMode,
  MazeSizeId,
  MazeThemeId,
  SentinelDrone,
  WALL_E,
  WALL_N,
  WALL_S,
  WALL_W,
  WarpPad,
} from './types';
import { MAZE_SIZES, MAZE_THEMES } from './themes';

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

function cellKey(r: number, c: number): number {
  return (r << 10) | c;
}

export function getOpenNeighbors(grid: MazeCell[][], r: number, c: number): CellPos[] {
  const rows = grid.length;
  const cols = grid[0].length;
  const cell = grid[r][c];
  const out: CellPos[] = [];

  for (const d of DIRECTIONS) {
    if ((cell.walls & d.bit) === 0) {
      const nr = r + d.dr;
      const nc = c + d.dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
        out.push({ r: nr, c: nc });
      }
    }
  }
  return out;
}

export function computeBfsDistances(grid: MazeCell[][], origin: CellPos): number[][] {
  const rows = grid.length;
  const cols = grid[0].length;
  const dist: number[][] = Array.from({ length: rows }, () => Array(cols).fill(-1));
  const queue: CellPos[] = [origin];
  dist[origin.r][origin.c] = 0;

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const nextDist = dist[cur.r][cur.c] + 1;
    for (const nb of getOpenNeighbors(grid, cur.r, cur.c)) {
      if (dist[nb.r][nb.c] === -1) {
        dist[nb.r][nb.c] = nextDist;
        queue.push(nb);
      }
    }
  }
  return dist;
}

/**
 * Exact BFS shortest path between two maze cells (optionally using linked warp pads!).
 */
export function findShortestPath(
  grid: MazeCell[][],
  from: CellPos,
  to: CellPos,
  warps: WarpPad[] = [],
): CellPos[] {
  if (from.r === to.r && from.c === to.c) return [from];

  const rows = grid.length;
  const cols = grid[0].length;
  const visited = new Uint8Array(rows * cols);
  const parent = new Int32Array(rows * cols).fill(-1);
  const warpLookup = new Map<number, CellPos>();
  for (const w of warps) {
    warpLookup.set(w.r * cols + w.c, { r: w.targetR, c: w.targetC });
  }

  const startIdx = from.r * cols + from.c;
  const goalIdx = to.r * cols + to.c;
  const queue: number[] = [startIdx];
  visited[startIdx] = 1;

  let head = 0;
  let found = false;
  while (head < queue.length) {
    const curIdx = queue[head++];
    if (curIdx === goalIdx) {
      found = true;
      break;
    }
    const r = Math.floor(curIdx / cols);
    const c = curIdx % cols;

    for (const nb of getOpenNeighbors(grid, r, c)) {
      const nIdx = nb.r * cols + nb.c;
      if (!visited[nIdx]) {
        visited[nIdx] = 1;
        parent[nIdx] = curIdx;
        queue.push(nIdx);
      }
    }

    const warpDest = warpLookup.get(curIdx);
    if (warpDest) {
      const wIdx = warpDest.r * cols + warpDest.c;
      if (!visited[wIdx]) {
        visited[wIdx] = 1;
        parent[wIdx] = curIdx;
        queue.push(wIdx);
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

export interface GeneratedMazeLayout {
  cols: number;
  rows: number;
  grid: MazeCell[][];
  start: CellPos;
  exit: CellPos;
  collectibles: CollectibleItem[];
  warps: WarpPad[];
  sentinels: SentinelDrone[];
  parTimeSec: number;
  rushTimeSec: number;
}

/**
 * Generates a guaranteed-solvable braided labyrinth with:
 * - True BFS-farthest Exit Portal
 * - Strategic Key branches, Dead-End Gems, Time Shards (Rush mode)
 * - Optional Linked Twin Warp Portals
 * - Patrol Sentinel Drones spawned strictly outside the starting safe zone
 */
export function generateMazeLayout(opts: {
  sizeId: MazeSizeId;
  mode: MazeMode;
  themeId: MazeThemeId;
  floor: number;
  seed?: number;
}): GeneratedMazeLayout {
  const cfg = MAZE_SIZES[opts.sizeId];
  const theme = MAZE_THEMES[opts.themeId];
  const rng = createRng(opts.seed);

  // Subtle organic size growth on higher floors (capped cleanly so it stays crisp)
  const floorBoost = Math.min(3, Math.floor((opts.floor - 1) / 2));
  const cols = cfg.cols + floorBoost * 2;
  const rows = cfg.rows + floorBoost;

  const grid: MazeCell[][] = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => ({
      r,
      c,
      walls: WALL_N | WALL_E | WALL_S | WALL_W,
      discovered: false,
      revealAlpha: 0,
      visitedGlow: 0,
    })),
  );

  // 1. Randomized Recursive Backtracker (iterative stack — zero recursion limit risk)
  const visited = new Uint8Array(rows * cols);
  const startR = 0;
  const startC = 0;
  const stack: CellPos[] = [{ r: startR, c: startC }];
  visited[startR * cols + startC] = 1;

  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const candidates: DirDef[] = [];
    for (const d of DIRECTIONS) {
      const nr = cur.r + d.dr;
      const nc = cur.c + d.dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !visited[nr * cols + nc]) {
        candidates.push(d);
      }
    }

    if (candidates.length === 0) {
      stack.pop();
      continue;
    }

    const chosen = candidates[Math.floor(rng() * candidates.length)];
    const nr = cur.r + chosen.dr;
    const nc = cur.c + chosen.dc;

    grid[cur.r][cur.c].walls &= ~chosen.bit;
    grid[nr][nc].walls &= ~chosen.opposite;
    visited[nr * cols + nc] = 1;
    stack.push({ r: nr, c: nc });
  }

  // 2. Controlled Braiding: open a small percentage of dead-ends into tactical loops!
  const deadEnds: CellPos[] = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (getOpenNeighbors(grid, r, c).length === 1) {
        deadEnds.push({ r, c });
      }
    }
  }
  // Shuffle dead-ends deterministically
  for (let i = deadEnds.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [deadEnds[i], deadEnds[j]] = [deadEnds[j], deadEnds[i]];
  }
  const braidCount = Math.floor(deadEnds.length * cfg.braidRatio);
  for (let i = 0; i < braidCount; i += 1) {
    const de = deadEnds[i];
    if (getOpenNeighbors(grid, de.r, de.c).length !== 1) continue;
    const wallDirs = DIRECTIONS.filter((d) => {
      const nr = de.r + d.dr;
      const nc = de.c + d.dc;
      return (
        nr >= 0 &&
        nr < rows &&
        nc >= 0 &&
        nc < cols &&
        (grid[de.r][de.c].walls & d.bit) !== 0
      );
    });
    if (wallDirs.length > 0) {
      const openDir = wallDirs[Math.floor(rng() * wallDirs.length)];
      const nr = de.r + openDir.dr;
      const nc = de.c + openDir.dc;
      grid[de.r][de.c].walls &= ~openDir.bit;
      grid[nr][nc].walls &= ~openDir.opposite;
    }
  }

  // 3. Place Start & Farthest Exit via exact BFS distance map
  const start: CellPos = { r: startR, c: startC };
  const distFromStart = computeBfsDistances(grid, start);

  let exit: CellPos = { r: rows - 1, c: cols - 1 };
  let maxDist = -1;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (distFromStart[r][c] > maxDist) {
        maxDist = distFromStart[r][c];
        exit = { r, c };
      }
    }
  }

  const occupied = new Set<number>([cellKey(start.r, start.c), cellKey(exit.r, exit.c)]);
  const allCells: CellPos[] = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (!occupied.has(cellKey(r, c))) allCells.push({ r, c });
    }
  }

  // 4. Place Relic Keys on deep, well-separated branches!
  const collectibles: CollectibleItem[] = [];
  let nextItemId = 1;
  const keyCount = cfg.keys + (opts.floor >= 4 && cfg.keys < 3 ? 1 : 0);
  const keyCells: CellPos[] = [];

  for (let k = 0; k < keyCount; k += 1) {
    let bestCell: CellPos | null = null;
    let bestScore = -1;
    for (const cell of allCells) {
      if (occupied.has(cellKey(cell.r, cell.c))) continue;
      const dStart = distFromStart[cell.r][cell.c];
      if (dStart < Math.max(4, Math.floor(maxDist * 0.28))) continue;
      const dExit = Math.hypot(cell.r - exit.r, cell.c - exit.c);
      let minKeySep = 999;
      for (const prev of keyCells) {
        minKeySep = Math.min(minKeySep, Math.hypot(cell.r - prev.r, cell.c - prev.c));
      }
      const isDeadEnd = getOpenNeighbors(grid, cell.r, cell.c).length === 1 ? 3.5 : 0;
      const score = Math.min(dExit, minKeySep) * 1.6 + dStart * 0.12 + isDeadEnd + rng() * 1.4;
      if (score > bestScore) {
        bestScore = score;
        bestCell = cell;
      }
    }
    if (bestCell) {
      occupied.add(cellKey(bestCell.r, bestCell.c));
      keyCells.push(bestCell);
      collectibles.push({
        id: nextItemId++,
        kind: 'key',
        r: bestCell.r,
        c: bestCell.c,
        x: bestCell.c + 0.5,
        y: bestCell.r + 0.5,
        collected: false,
        phase: rng() * Math.PI * 2,
      });
    }
  }

  // 5. Place Bonus Energy Gems (preferring dead-ends & alcoves!) + Time Shards in Rush mode
  const gemCandidates = allCells
    .filter((c) => !occupied.has(cellKey(c.r, c.c)) && distFromStart[c.r][c.c] >= 3)
    .sort((a, b) => {
      const degA = getOpenNeighbors(grid, a.r, a.c).length;
      const degB = getOpenNeighbors(grid, b.r, b.c).length;
      return degA - degB + (rng() - 0.5) * 1.6;
    });

  const targetGems = cfg.gems + floorBoost * 2;
  for (const cand of gemCandidates) {
    if (collectibles.filter((i) => i.kind === 'gem').length >= targetGems) break;
    // Keep gems nicely spaced out
    const tooClose = collectibles.some(
      (it) => Math.hypot(it.r - cand.r, it.c - cand.c) < 2.2,
    );
    if (tooClose) continue;
    occupied.add(cellKey(cand.r, cand.c));
    collectibles.push({
      id: nextItemId++,
      kind: 'gem',
      r: cand.r,
      c: cand.c,
      x: cand.c + 0.5,
      y: cand.r + 0.5,
      collected: false,
      phase: rng() * Math.PI * 2,
    });
  }

  if (opts.mode === 'rush') {
    const timeCount = Math.max(3, Math.floor(targetGems * 0.45));
    for (const cand of gemCandidates) {
      if (collectibles.filter((i) => i.kind === 'time').length >= timeCount) break;
      if (occupied.has(cellKey(cand.r, cand.c))) continue;
      const tooClose = collectibles.some(
        (it) => it.kind === 'time' && Math.hypot(it.r - cand.r, it.c - cand.c) < 3.5,
      );
      if (tooClose) continue;
      occupied.add(cellKey(cand.r, cand.c));
      collectibles.push({
        id: nextItemId++,
        kind: 'time',
        r: cand.r,
        c: cand.c,
        x: cand.c + 0.5,
        y: cand.r + 0.5,
        collected: false,
        phase: rng() * Math.PI * 2,
      });
    }
  }

  // 6. Place Linked Twin Warp Portals (Large/Colossal or Floor 3+)
  const warps: WarpPad[] = [];
  const warpPairCount = cfg.warpPairs + (cfg.warpPairs === 0 && opts.floor >= 3 ? 1 : 0);
  const warpColors = [theme.warpA, theme.warpB];
  let nextWarpId = 1;

  for (let p = 0; p < warpPairCount; p += 1) {
    const free = allCells.filter(
      (c) => !occupied.has(cellKey(c.r, c.c)) && distFromStart[c.r][c.c] >= 4,
    );
    if (free.length < 2) break;
    const padA = free[Math.floor(rng() * free.length)];
    let padB: CellPos | null = null;
    let bestSep = -1;
    for (const cand of free) {
      const sep = Math.hypot(cand.r - padA.r, cand.c - padA.c);
      if (sep > bestSep) {
        bestSep = sep;
        padB = cand;
      }
    }
    if (!padB || bestSep < Math.min(rows, cols) * 0.45) break;

    occupied.add(cellKey(padA.r, padA.c));
    occupied.add(cellKey(padB.r, padB.c));
    const col = warpColors[p % warpColors.length];
    warps.push(
      {
        id: nextWarpId++,
        pairId: p,
        r: padA.r,
        c: padA.c,
        x: padA.c + 0.5,
        y: padA.r + 0.5,
        targetR: padB.r,
        targetC: padB.c,
        color: col,
      },
      {
        id: nextWarpId++,
        pairId: p,
        r: padB.r,
        c: padB.c,
        x: padB.c + 0.5,
        y: padB.r + 0.5,
        targetR: padA.r,
        targetC: padA.c,
        color: col,
      },
    );
  }

  // 7. Place Patrolling Sentinel Drones safely away from player start!
  const sentinels: SentinelDrone[] = [];
  const desiredSentinels =
    cfg.sentinels + (opts.sizeId === 'small' ? (opts.floor >= 2 ? 1 : 0) : Math.min(2, floorBoost));

  const sentinelAnchors = allCells.filter(
    (c) => distFromStart[c.r][c.c] >= 7 && Math.hypot(c.r - start.r, c.c - start.c) >= 4.5,
  );
  for (let i = sentinelAnchors.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [sentinelAnchors[i], sentinelAnchors[j]] = [sentinelAnchors[j], sentinelAnchors[i]];
  }

  for (const anchor of sentinelAnchors) {
    if (sentinels.length >= desiredSentinels) break;
    const tooNearOther = sentinels.some(
      (s) => Math.hypot(s.x - (anchor.c + 0.5), s.y - (anchor.r + 0.5)) < 4.5,
    );
    if (tooNearOther) continue;

    // Build a smooth 5..9 cell patrol corridor avoiding the spawn safe zone!
    const path: CellPos[] = [anchor];
    const inPath = new Set<number>([cellKey(anchor.r, anchor.c)]);
    const targetLen = 5 + Math.floor(rng() * 5);

    while (path.length < targetLen) {
      const tail = path[path.length - 1];
      const nexts = getOpenNeighbors(grid, tail.r, tail.c).filter(
        (nb) => !inPath.has(cellKey(nb.r, nb.c)) && distFromStart[nb.r][nb.c] >= 5,
      );
      if (nexts.length === 0) break;
      const pick = nexts[Math.floor(rng() * nexts.length)];
      inPath.add(cellKey(pick.r, pick.c));
      path.push(pick);
    }

    if (path.length < 3) continue;
    const p0 = path[0];
    const p1 = path[1];
    sentinels.push({
      id: sentinels.length + 1,
      x: p0.c + 0.5,
      y: p0.r + 0.5,
      angle: Math.atan2(p1.r - p0.r, p1.c - p0.c),
      baseSpeed: 1.55 + Math.min(0.65, (opts.floor - 1) * 0.1) + rng() * 0.25,
      patrolPath: path,
      pathIndex: 1,
      dirSign: 1,
      alertTimer: 0,
      visionRange: 3.4,
    });
  }

  const parTimeSec = Math.round(cfg.parSec + floorBoost * 12);
  const rushTimeSec = Math.round(cfg.rushSec + floorBoost * 8);

  return {
    cols,
    rows,
    grid,
    start,
    exit,
    collectibles,
    warps,
    sentinels,
    parTimeSec,
    rushTimeSec,
  };
}
