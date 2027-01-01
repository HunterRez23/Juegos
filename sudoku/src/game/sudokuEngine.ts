import { Difficulty, DifficultyConfig, SmartHint, SudokuPuzzle } from './types';

export const DIFFICULTIES: Record<Difficulty, DifficultyConfig> = {
  easy: {
    id: 'easy',
    label: 'Easy',
    targetClues: 40,
    maxMistakes: 3,
    badge: 'Relaxed',
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    targetClues: 33,
    maxMistakes: 3,
    badge: 'Classic',
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    targetClues: 28,
    maxMistakes: 3,
    badge: 'Tactical',
  },
  expert: {
    id: 'expert',
    label: 'Expert',
    targetClues: 24,
    maxMistakes: 3,
    badge: 'Master',
  },
  daily: {
    id: 'daily',
    label: 'Daily',
    targetClues: 31,
    maxMistakes: 3,
    badge: 'Today',
  },
};

export const DIFFICULTY_ORDER: Difficulty[] = ['easy', 'medium', 'hard', 'expert', 'daily'];

const ALL_DIGITS_MASK = 0x3fe; // bits 1..9

export function rowOf(index: number): number {
  return Math.floor(index / 9);
}

export function colOf(index: number): number {
  return index % 9;
}

export function boxOf(index: number): number {
  return Math.floor(index / 27) * 3 + Math.floor((index % 9) / 3);
}

export function indexOfRC(r: number, c: number): number {
  return r * 9 + c;
}

export function getRowIndices(r: number): number[] {
  const out: number[] = [];
  for (let c = 0; c < 9; c += 1) out.push(r * 9 + c);
  return out;
}

export function getColIndices(c: number): number[] {
  const out: number[] = [];
  for (let r = 0; r < 9; r += 1) out.push(r * 9 + c);
  return out;
}

export function getBoxIndices(box: number): number[] {
  const br = Math.floor(box / 3) * 3;
  const bc = (box % 3) * 3;
  const out: number[] = [];
  for (let r = br; r < br + 3; r += 1) {
    for (let c = bc; c < bc + 3; c += 1) {
      out.push(r * 9 + c);
    }
  }
  return out;
}

export function arePeers(a: number, b: number): boolean {
  if (a === b) return false;
  return rowOf(a) === rowOf(b) || colOf(a) === colOf(b) || boxOf(a) === boxOf(b);
}

export function getPeerIndices(index: number): number[] {
  const r = rowOf(index);
  const c = colOf(index);
  const b = boxOf(index);
  const seen = new Set<number>();
  for (const i of getRowIndices(r)) seen.add(i);
  for (const i of getColIndices(c)) seen.add(i);
  for (const i of getBoxIndices(b)) seen.add(i);
  seen.delete(index);
  return Array.from(seen);
}

/** Deterministic Mulberry32 PRNG seeded from any string */
function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createSeededRng(seed: string): () => number {
  let state = hashString(seed) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function popCount(mask: number): number {
  let m = mask;
  let c = 0;
  while (m > 0) {
    m &= m - 1;
    c += 1;
  }
  return c;
}

/**
 * Counts valid Sudoku solutions up to `limit` using fast bitmask MRV backtracking.
 * Verifies uniqueness (`countSolutions(grid, 2) === 1`) in < 0.5 ms!
 */
export function countSolutions(board: number[], limit = 2): number {
  const rowMask = new Int32Array(9);
  const colMask = new Int32Array(9);
  const boxMask = new Int32Array(9);
  const empties: number[] = [];

  for (let i = 0; i < 81; i += 1) {
    const v = board[i];
    if (v === 0) {
      empties.push(i);
      continue;
    }
    if (v < 1 || v > 9) return 0;
    const bit = 1 << v;
    const r = rowOf(i);
    const c = colOf(i);
    const b = boxOf(i);
    if ((rowMask[r] & bit) || (colMask[c] & bit) || (boxMask[b] & bit)) {
      return 0;
    }
    rowMask[r] |= bit;
    colMask[c] |= bit;
    boxMask[b] |= bit;
  }

  let found = 0;
  const n = empties.length;

  const dfs = (pos: number): void => {
    if (found >= limit) return;
    if (pos === n) {
      found += 1;
      return;
    }

    // MRV: pick the empty slot with fewest legal candidates
    let bestPos = pos;
    let bestMask = 0;
    let bestCount = 10;

    for (let k = pos; k < n; k += 1) {
      const idx = empties[k];
      const r = rowOf(idx);
      const c = colOf(idx);
      const b = boxOf(idx);
      const avail = ALL_DIGITS_MASK & ~(rowMask[r] | colMask[c] | boxMask[b]);
      if (avail === 0) return; // Instant dead end
      const cnt = popCount(avail);
      if (cnt < bestCount) {
        bestCount = cnt;
        bestPos = k;
        bestMask = avail;
        if (cnt === 1) break;
      }
    }

    // Swap chosen cell into `pos`
    const chosen = empties[bestPos];
    empties[bestPos] = empties[pos];
    empties[pos] = chosen;

    const r = rowOf(chosen);
    const c = colOf(chosen);
    const b = boxOf(chosen);

    let mask = bestMask;
    while (mask > 0 && found < limit) {
      const bit = mask & -mask;
      mask ^= bit;
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;

      dfs(pos + 1);

      rowMask[r] ^= bit;
      colMask[c] ^= bit;
      boxMask[b] ^= bit;
    }

    // Restore swap
    empties[pos] = empties[bestPos];
    empties[bestPos] = chosen;
  };

  dfs(0);
  return found;
}

/** Generates a randomized complete valid 9×9 Sudoku solution grid */
export function generateSolvedGrid(rng: () => number): number[] {
  const board = new Array<number>(81).fill(0);
  const rowMask = new Int32Array(9);
  const colMask = new Int32Array(9);
  const boxMask = new Int32Array(9);

  // Fill the 3 independent diagonal 3×3 boxes first for instant variety
  for (let diag = 0; diag < 3; diag += 1) {
    const digits = shuffleInPlace([1, 2, 3, 4, 5, 6, 7, 8, 9], rng);
    const startR = diag * 3;
    const startC = diag * 3;
    let k = 0;
    for (let r = startR; r < startR + 3; r += 1) {
      for (let c = startC; c < startC + 3; c += 1) {
        const d = digits[k++];
        const idx = r * 9 + c;
        const bit = 1 << d;
        board[idx] = d;
        rowMask[r] |= bit;
        colMask[c] |= bit;
        boxMask[diag * 4] |= bit;
      }
    }
  }

  const empties: number[] = [];
  for (let i = 0; i < 81; i += 1) {
    if (board[i] === 0) empties.push(i);
  }

  const fill = (pos: number): boolean => {
    if (pos === empties.length) return true;

    let bestPos = pos;
    let bestMask = 0;
    let bestCount = 10;
    for (let k = pos; k < empties.length; k += 1) {
      const idx = empties[k];
      const avail =
        ALL_DIGITS_MASK & ~(rowMask[rowOf(idx)] | colMask[colOf(idx)] | boxMask[boxOf(idx)]);
      if (avail === 0) return false;
      const cnt = popCount(avail);
      if (cnt < bestCount) {
        bestCount = cnt;
        bestPos = k;
        bestMask = avail;
        if (cnt === 1) break;
      }
    }

    const chosen = empties[bestPos];
    empties[bestPos] = empties[pos];
    empties[pos] = chosen;

    const r = rowOf(chosen);
    const c = colOf(chosen);
    const b = boxOf(chosen);

    const candidates: number[] = [];
    for (let d = 1; d <= 9; d += 1) {
      if (bestMask & (1 << d)) candidates.push(d);
    }
    shuffleInPlace(candidates, rng);

    for (const d of candidates) {
      const bit = 1 << d;
      board[chosen] = d;
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;

      if (fill(pos + 1)) return true;

      board[chosen] = 0;
      rowMask[r] ^= bit;
      colMask[c] ^= bit;
      boxMask[b] ^= bit;
    }

    empties[pos] = empties[bestPos];
    empties[bestPos] = chosen;
    return false;
  };

  fill(0);
  return board;
}

export function getTodayDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Generates a guaranteed unique-solution 9×9 Sudoku puzzle for any difficulty tier.
 * Uses 180°-symmetric clue carving first, then targeted single-clue carving if needed.
 */
export function generatePuzzle(difficulty: Difficulty, customSeed?: string): SudokuPuzzle {
  const dateKey = difficulty === 'daily' ? getTodayDateKey() : undefined;
  const seed =
    customSeed ??
    (difficulty === 'daily'
      ? `zengrid-daily-${dateKey}`
      : `zengrid-${difficulty}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const rng = createSeededRng(seed);
  const solution = generateSolvedGrid(rng);
  const givens = solution.slice();
  const targetClues = DIFFICULTIES[difficulty].targetClues;
  let cluesLeft = 81;

  // Phase 1: 180-degree symmetric pair carving (classic crisp newspaper symmetry!)
  const halfIndices: number[] = [];
  for (let i = 0; i <= 40; i += 1) halfIndices.push(i);
  shuffleInPlace(halfIndices, rng);

  for (const i of halfIndices) {
    if (cluesLeft <= targetClues) break;
    const mirror = 80 - i;
    const stepRemove = i === mirror ? 1 : 2;
    if (cluesLeft - stepRemove < targetClues) continue;

    const backupA = givens[i];
    const backupB = givens[mirror];
    if (backupA === 0) continue;

    givens[i] = 0;
    givens[mirror] = 0;

    if (countSolutions(givens, 2) === 1) {
      cluesLeft -= stepRemove;
    } else {
      givens[i] = backupA;
      givens[mirror] = backupB;
    }
  }

  // Phase 2: Fine single-cell carving to hit tighter Hard/Expert clue targets while keeping uniqueness
  if (cluesLeft > targetClues) {
    const remaining: number[] = [];
    for (let i = 0; i < 81; i += 1) {
      if (givens[i] !== 0) remaining.push(i);
    }
    shuffleInPlace(remaining, rng);

    for (const i of remaining) {
      if (cluesLeft <= targetClues) break;
      const backup = givens[i];
      givens[i] = 0;
      if (countSolutions(givens, 2) === 1) {
        cluesLeft -= 1;
      } else {
        givens[i] = backup;
      }
    }
  }

  return {
    difficulty,
    seed,
    dateKey,
    givens,
    solution,
  };
}

/** Returns bitmask of legal digits (bits 1..9) for cell `index` given current board state */
export function getLegalCandidatesMask(board: number[], index: number): number {
  if (board[index] !== 0) return 0;
  let used = 0;
  const r = rowOf(index);
  const c = colOf(index);
  const b = boxOf(index);
  for (const i of getRowIndices(r)) {
    if (board[i] > 0) used |= 1 << board[i];
  }
  for (const i of getColIndices(c)) {
    if (board[i] > 0) used |= 1 << board[i];
  }
  for (const i of getBoxIndices(b)) {
    if (board[i] > 0) used |= 1 << board[i];
  }
  return ALL_DIGITS_MASK & ~used;
}

export function maskToDigits(mask: number): number[] {
  const out: number[] = [];
  for (let d = 1; d <= 9; d += 1) {
    if (mask & (1 << d)) out.push(d);
  }
  return out;
}

/** Returns all cell indices currently violating Sudoku row/col/box uniqueness */
export function getConflictIndices(board: number[]): Set<number> {
  const conflicts = new Set<number>();

  const checkUnit = (indices: number[]) => {
    const firstSeen = new Int8Array(10).fill(-1);
    for (const idx of indices) {
      const v = board[idx];
      if (v < 1 || v > 9) continue;
      if (firstSeen[v] !== -1) {
        conflicts.add(firstSeen[v]);
        conflicts.add(idx);
      } else {
        firstSeen[v] = idx;
      }
    }
  };

  for (let u = 0; u < 9; u += 1) {
    checkUnit(getRowIndices(u));
    checkUnit(getColIndices(u));
    checkUnit(getBoxIndices(u));
  }
  return conflicts;
}

/** Checks if the entire 9×9 board is completely and validly solved */
export function isBoardSolved(board: number[]): boolean {
  for (let i = 0; i < 81; i += 1) {
    if (board[i] < 1 || board[i] > 9) return false;
  }
  return getConflictIndices(board).size === 0;
}

/** Computes how many of each digit (1..9) remain to be validly placed */
export function getRemainingDigitCounts(board: number[], solution: number[], mistakeGuard: boolean): number[] {
  const placed = new Array<number>(10).fill(0);
  const conflicts = getConflictIndices(board);
  for (let i = 0; i < 81; i += 1) {
    const v = board[i];
    if (v < 1 || v > 9) continue;
    if (mistakeGuard ? v === solution[i] : !conflicts.has(i)) {
      placed[v] += 1;
    }
  }
  return placed.map((cnt, d) => (d === 0 ? 0 : Math.max(0, 9 - cnt)));
}

/** Returns all rows, cols, and boxes that are completely and validly filled with digits 1..9 */
export function getCompletedUnits(board: number[]): {
  rows: Set<number>;
  cols: Set<number>;
  boxes: Set<number>;
} {
  const rows = new Set<number>();
  const cols = new Set<number>();
  const boxes = new Set<number>();

  const isUnitComplete = (indices: number[]): boolean => {
    let mask = 0;
    for (const idx of indices) {
      const v = board[idx];
      if (v < 1 || v > 9) return false;
      mask |= 1 << v;
    }
    return mask === ALL_DIGITS_MASK;
  };

  for (let u = 0; u < 9; u += 1) {
    if (isUnitComplete(getRowIndices(u))) rows.add(u);
    if (isUnitComplete(getColIndices(u))) cols.add(u);
    if (isUnitComplete(getBoxIndices(u))) boxes.add(u);
  }
  return { rows, cols, boxes };
}

/** Auto-cleans placed digit `digit` from pencil marks in all peers of `index` */
export function cleanPeerNotes(notes: number[], index: number, digit: number): number[] {
  const next = notes.slice();
  const clearBit = ~(1 << digit);
  next[index] = 0;
  for (const peer of getPeerIndices(index)) {
    next[peer] &= clearBit;
  }
  return next;
}

/** Populates all legal pencil-mark candidates for every empty cell */
export function computeAutoNotes(board: number[]): number[] {
  const notes = new Array<number>(81).fill(0);
  for (let i = 0; i < 81; i += 1) {
    if (board[i] === 0) {
      notes[i] = getLegalCandidatesMask(board, i);
    }
  }
  return notes;
}

/**
 * Human-style Smart Hint Engine:
 * 1. Fixes an existing mistake if present
 * 2. Finds a Naked Single (cell with only 1 legal candidate)
 * 3. Finds a Hidden Single in a 3×3 box, row, or column
 * 4. Falls back to the most constrained empty cell with its unique solution
 */
export function getSmartHint(
  board: number[],
  solution: number[],
  givens: number[],
  preferredIndex: number | null = null,
): SmartHint | null {
  // 1. Check for any wrong player entry first
  for (let i = 0; i < 81; i += 1) {
    if (givens[i] === 0 && board[i] !== 0 && board[i] !== solution[i]) {
      const r = rowOf(i) + 1;
      const c = colOf(i) + 1;
      return {
        kind: 'fixMistake',
        index: i,
        digit: solution[i],
        reason: `R${r}C${c} had ${board[i]}, which breaks the unique solution — it should be ${solution[i]}.`,
        highlightCells: [i],
      };
    }
  }

  // 2. Look for Naked Singles (prioritize currently selected cell if it's one!)
  const checkOrder: number[] = [];
  if (preferredIndex !== null && board[preferredIndex] === 0) {
    checkOrder.push(preferredIndex);
  }
  for (let i = 0; i < 81; i += 1) {
    if (i !== preferredIndex && board[i] === 0) checkOrder.push(i);
  }
  if (checkOrder.length === 0) return null;

  for (const idx of checkOrder) {
    const mask = getLegalCandidatesMask(board, idx);
    if (popCount(mask) === 1) {
      const digit = maskToDigits(mask)[0];
      const r = rowOf(idx) + 1;
      const c = colOf(idx) + 1;
      return {
        kind: 'nakedSingle',
        index: idx,
        digit,
        reason: `Naked Single: only ${digit} fits in R${r}C${c} because every other digit appears in its row, column, or box.`,
        highlightCells: getPeerIndices(idx),
      };
    }
  }

  // 3. Look for Hidden Singles in boxes, then rows, then columns
  const unitTypes: Array<{ label: string; get: (u: number) => number[] }> = [
    { label: 'Box', get: getBoxIndices },
    { label: 'Row', get: getRowIndices },
    { label: 'Column', get: getColIndices },
  ];

  for (const ut of unitTypes) {
    for (let u = 0; u < 9; u += 1) {
      const cells = ut.get(u);
      for (let d = 1; d <= 9; d += 1) {
        const bit = 1 << d;
        let alreadyPlaced = false;
        const spots: number[] = [];
        for (const idx of cells) {
          if (board[idx] === d) {
            alreadyPlaced = true;
            break;
          }
          if (board[idx] === 0 && (getLegalCandidatesMask(board, idx) & bit)) {
            spots.push(idx);
          }
        }
        if (!alreadyPlaced && spots.length === 1) {
          const target = spots[0];
          const r = rowOf(target) + 1;
          const c = colOf(target) + 1;
          return {
            kind: 'hiddenSingle',
            index: target,
            digit: d,
            reason: `Hidden Single: in ${ut.label} ${u + 1}, digit ${d} can only go in R${r}C${c}.`,
            highlightCells: cells,
          };
        }
      }
    }
  }

  // 4. Fallback: pick most constrained empty cell (or preferred cell)
  let bestIdx = checkOrder[0];
  let bestCnt = 10;
  for (const idx of checkOrder) {
    const cnt = popCount(getLegalCandidatesMask(board, idx));
    if (cnt > 0 && cnt < bestCnt) {
      bestCnt = cnt;
      bestIdx = idx;
    }
  }
  const r = rowOf(bestIdx) + 1;
  const c = colOf(bestIdx) + 1;
  return {
    kind: 'deduction',
    index: bestIdx,
    digit: solution[bestIdx],
    reason: `Advanced Deduction: R${r}C${c} must be ${solution[bestIdx]} to satisfy the board's unique solution.`,
    highlightCells: getBoxIndices(boxOf(bestIdx)),
  };
}
