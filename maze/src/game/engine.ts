import { findShortestPath, generateClassicMaze, getOpenNeighbors } from './mazeGenerator';
import {
  CellPos,
  ClassicMazeState,
  MazeDifficultyId,
  MazeShapeId,
  WALL_E,
  WALL_N,
  WALL_S,
  WALL_W,
} from './types';

export function sameCell(a: CellPos, b: CellPos): boolean {
  return a.r === b.r && a.c === b.c;
}

export function canStepBetween(
  state: ClassicMazeState,
  from: CellPos,
  to: CellPos,
): boolean {
  const { grid, rows, cols } = state.puzzle;
  if (to.r < 0 || to.r >= rows || to.c < 0 || to.c >= cols) return false;
  if (!grid[from.r][from.c].active || !grid[to.r][to.c].active) return false;

  const dr = to.r - from.r;
  const dc = to.c - from.c;
  if (Math.abs(dr) + Math.abs(dc) !== 1) return false;

  const walls = grid[from.r][from.c].walls;
  if (dr === -1) return (walls & WALL_N) === 0;
  if (dr === 1) return (walls & WALL_S) === 0;
  if (dc === 1) return (walls & WALL_E) === 0;
  return (walls & WALL_W) === 0;
}

export function createClassicMazeState(opts: {
  difficulty: MazeDifficultyId;
  shape: MazeShapeId;
  puzzleNumber: number;
  seed?: number;
}): ClassicMazeState {
  const puzzle = generateClassicMaze(opts);
  return {
    puzzle,
    path: [{ ...puzzle.start }],
    hintPath: [],
    hintsUsed: 0,
    solutionRevealed: false,
    status: 'ready',
    elapsedSec: 0,
    backtracks: 0,
  };
}

export type PenStepResult = 'none' | 'advanced' | 'backtracked' | 'solved';

/**
 * Steps the pen by 1 cardinal direction (used by keyboard arrows/WASD).
 * Stepping backward onto the previous trail cell erases cleanly like a pencil!
 */
export function stepPenCardinal(
  state: ClassicMazeState,
  dr: -1 | 0 | 1,
  dc: -1 | 0 | 1,
): PenStepResult {
  if (state.status === 'solved') return 'none';
  const head = state.path[state.path.length - 1];
  const next: CellPos = { r: head.r + dr, c: head.c + dc };
  return movePenTowardCell(state, next);
}

/**
 * Moves or retracts the pen cleanly toward a hovered/dragged cell without ever crossing walls:
 * - Dragging back onto ANY earlier cell on your drawn trail cleanly retracts/erases back to that cell!
 * - Dragging to an adjacent open cell advances smoothly.
 * - Dragging quickly down a straight open corridor or single open L-bend glides seamlessly without
 *   ever jumping across walls or teleporting around U-turns!
 */
export function movePenTowardCell(state: ClassicMazeState, target: CellPos): PenStepResult {
  if (state.status === 'solved') return 'none';
  const { rows, cols, grid, exit } = state.puzzle;
  if (target.r < 0 || target.r >= rows || target.c < 0 || target.c >= cols) return 'none';
  if (!grid[target.r][target.c].active) return 'none';

  const head = state.path[state.path.length - 1];
  if (sameCell(head, target)) return 'none';

  // 1. Retract / Erase if pointer touches any earlier cell already on your ink trail!
  const existingIdx = state.path.findIndex((p) => sameCell(p, target));
  if (existingIdx !== -1 && existingIdx < state.path.length - 1) {
    state.path.length = existingIdx + 1;
    state.backtracks += 1;
    if (state.status === 'ready') state.status = 'playing';
    trimHintIfReached(state);
    return 'backtracked';
  }

  // 2. Direct 1-cell open step
  if (canStepBetween(state, head, target)) {
    state.path.push({ ...target });
    if (state.status === 'ready') state.status = 'playing';
    trimHintIfReached(state);
    if (sameCell(target, exit)) {
      state.status = 'solved';
      return 'solved';
    }
    return 'advanced';
  }

  // 3. Fast swipe along a straight open hallway (same row OR same col with zero walls between!)
  if (head.r === target.r || head.c === target.c) {
    const stepR = Math.sign(target.r - head.r);
    const stepC = Math.sign(target.c - head.c);
    const steps = Math.abs(target.r - head.r) + Math.abs(target.c - head.c);
    if (steps <= 12) {
      const chain: CellPos[] = [];
      let cur = head;
      let ok = true;
      for (let i = 0; i < steps; i += 1) {
        const nxt = { r: cur.r + stepR, c: cur.c + stepC };
        if (!canStepBetween(state, cur, nxt)) {
          ok = false;
          break;
        }
        chain.push(nxt);
        cur = nxt;
      }
      if (ok && chain.length > 0) {
        return appendChain(state, chain);
      }
    }
  }

  // 4. Fast swipe around a crisp 1-corner L-bend (Manhattan distance <= 4 along open path,
  //    strictly bounded within the bounding box of head..target so it NEVER jumps around U-turns!)
  const manhattan = Math.abs(target.r - head.r) + Math.abs(target.c - head.c);
  if (manhattan >= 2 && manhattan <= 4) {
    const minR = Math.min(head.r, target.r);
    const maxR = Math.max(head.r, target.r);
    const minC = Math.min(head.c, target.c);
    const maxC = Math.max(head.c, target.c);

    // Mini BFS strictly inside the head..target rectangle
    const q: { pos: CellPos; chain: CellPos[] }[] = [{ pos: head, chain: [] }];
    const seen = new Set<number>([(head.r << 10) | head.c]);
    let foundChain: CellPos[] | null = null;

    while (q.length > 0) {
      const { pos, chain } = q.shift()!;
      if (sameCell(pos, target)) {
        foundChain = chain;
        break;
      }
      if (chain.length >= manhattan) continue;
      for (const nb of getOpenNeighbors(grid, pos.r, pos.c)) {
        if (nb.r < minR || nb.r > maxR || nb.c < minC || nb.c > maxC) continue;
        const k = (nb.r << 10) | nb.c;
        if (seen.has(k)) continue;
        seen.add(k);
        q.push({ pos: nb, chain: [...chain, nb] });
      }
    }

    if (foundChain && foundChain.length > 0) {
      return appendChain(state, foundChain);
    }
  }

  // 5. Gentle diagonal wall-slide assist: if dragging diagonally slightly into a corridor wall,
  //    slide cleanly forward along the single open axis matching the drag direction!
  if (target.r !== head.r && target.c !== head.c && manhattan <= 3) {
    const stepH: CellPos = { r: head.r, c: head.c + Math.sign(target.c - head.c) };
    const stepV: CellPos = { r: head.r + Math.sign(target.r - head.r), c: head.c };
    const hOpen =
      canStepBetween(state, head, stepH) && !state.path.some((p) => sameCell(p, stepH));
    const vOpen =
      canStepBetween(state, head, stepV) && !state.path.some((p) => sameCell(p, stepV));

    if (hOpen && !vOpen) {
      return appendChain(state, [stepH]);
    }
    if (vOpen && !hOpen) {
      return appendChain(state, [stepV]);
    }
  }

  return 'none';
}

function appendChain(state: ClassicMazeState, chain: CellPos[]): PenStepResult {
  if (state.status === 'ready') state.status = 'playing';
  let result: PenStepResult = 'advanced';
  for (const step of chain) {
    const prevIdx = state.path.findIndex((p) => sameCell(p, step));
    if (prevIdx !== -1) {
      state.path.length = prevIdx + 1;
      result = 'backtracked';
    } else {
      state.path.push({ ...step });
      if (sameCell(step, state.puzzle.exit)) {
        state.status = 'solved';
        trimHintIfReached(state);
        return 'solved';
      }
    }
  }
  trimHintIfReached(state);
  return result;
}

/**
 * Jumps the pen cleanly back to the previous fork/junction (or Start), just like erasing a dead-end!
 */
export function backtrackToLastJunction(state: ClassicMazeState): boolean {
  if (state.status === 'solved' || state.path.length <= 1) return false;
  const { grid } = state.puzzle;
  state.path.pop();
  while (state.path.length > 1) {
    const cur = state.path[state.path.length - 1];
    const openDeg = getOpenNeighbors(grid, cur.r, cur.c).length;
    if (openDeg >= 3) break;
    state.path.pop();
  }
  state.backtracks += 1;
  trimHintIfReached(state);
  return true;
}

export function clearPenTrail(state: ClassicMazeState): void {
  state.path = [{ ...state.puzzle.start }];
  state.hintPath = [];
  if (state.status === 'solved') {
    state.status = 'playing';
  }
}

/**
 * Reveals the next 7 cells along the exact BFS path from your current pen tip to the Finish!
 */
export function requestHint(state: ClassicMazeState): boolean {
  if (state.status === 'solved') return false;
  const head = state.path[state.path.length - 1];
  const full = findShortestPath(state.puzzle.grid, head, state.puzzle.exit);
  if (full.length <= 1) return false;
  state.hintPath = full.slice(0, 8);
  state.hintsUsed += 1;
  return true;
}

function trimHintIfReached(state: ClassicMazeState): void {
  if (state.hintPath.length === 0) return;
  const head = state.path[state.path.length - 1];
  const lastHint = state.hintPath[state.hintPath.length - 1];
  if (sameCell(head, lastHint)) {
    state.hintPath = [];
  }
}
