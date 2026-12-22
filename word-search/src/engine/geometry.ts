import { Coord, Difficulty, DifficultyConfig, Direction, PlacedWord } from './types';

export const DIR_E: Direction = { dr: 0, dc: 1, name: 'E' };
export const DIR_S: Direction = { dr: 1, dc: 0, name: 'S' };
export const DIR_SE: Direction = { dr: 1, dc: 1, name: 'SE' };
export const DIR_NE: Direction = { dr: -1, dc: 1, name: 'NE' };
export const DIR_W: Direction = { dr: 0, dc: -1, name: 'W' };
export const DIR_N: Direction = { dr: -1, dc: 0, name: 'N' };
export const DIR_NW: Direction = { dr: -1, dc: -1, name: 'NW' };
export const DIR_SW: Direction = { dr: 1, dc: -1, name: 'SW' };

export const ALL_DIRECTIONS: Direction[] = [
  DIR_E,
  DIR_SE,
  DIR_S,
  DIR_SW,
  DIR_W,
  DIR_NW,
  DIR_N,
  DIR_NE,
];

export const DIFFICULTY_CONFIGS: Record<Difficulty, DifficultyConfig> = {
  relaxed: {
    id: 'relaxed',
    label: 'Relaxed',
    tagline: '8×8 grid · Horizontal & vertical',
    gridSize: 8,
    wordCount: 7,
    allowedDirections: [DIR_E, DIR_S],
    minWordLength: 4,
    maxWordLength: 7,
  },
  classic: {
    id: 'classic',
    label: 'Classic',
    tagline: '10×10 grid · Forward & diagonals',
    gridSize: 10,
    wordCount: 10,
    allowedDirections: [DIR_E, DIR_S, DIR_SE, DIR_NE],
    minWordLength: 4,
    maxWordLength: 8,
  },
  master: {
    id: 'master',
    label: 'Master',
    tagline: '12×12 grid · All 8 directions',
    gridSize: 12,
    wordCount: 13,
    allowedDirections: ALL_DIRECTIONS,
    minWordLength: 4,
    maxWordLength: 10,
  },
};

export function coordsEqual(a: Coord, b: Coord): boolean {
  return a.row === b.row && a.col === b.col;
}

/**
 * Returns the ordered cells along the straight horizontal, vertical, or 45-degree diagonal
 * segment between `start` and `end` (inclusive), or `null` if they are not collinear along
 * one of the 8 compass directions.
 */
export function getCellsBetween(start: Coord, end: Coord): Coord[] | null {
  const dRow = end.row - start.row;
  const dCol = end.col - start.col;

  if (dRow === 0 && dCol === 0) {
    return [{ ...start }];
  }

  const absR = Math.abs(dRow);
  const absC = Math.abs(dCol);

  if (absR !== 0 && absC !== 0 && absR !== absC) {
    return null;
  }

  const steps = Math.max(absR, absC);
  const stepR = Math.sign(dRow);
  const stepC = Math.sign(dCol);

  const cells: Coord[] = [];
  for (let i = 0; i <= steps; i += 1) {
    cells.push({
      row: start.row + stepR * i,
      col: start.col + stepC * i,
    });
  }
  return cells;
}

/**
 * Projects a continuous pointer delta `(dx, dy)` in pixels from the center of `start`
 * onto the nearest of the 8 compass rays, clamping cleanly along that ray inside the grid.
 */
export function snapPointerToCell(
  start: Coord,
  dx: number,
  dy: number,
  cellStepPx: number,
  gridSize: number,
): Coord {
  if (cellStepPx <= 0) {
    return { ...start };
  }

  const distance = Math.hypot(dx, dy);
  if (distance < cellStepPx * 0.35) {
    return { ...start };
  }

  // Angle in radians: 0 is East (+x), PI/2 is South (+y)
  const angle = Math.atan2(dy, dx);
  const octant = ((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8;

  // Octant order matches ALL_DIRECTIONS: E, SE, S, SW, W, NW, N, NE
  const dir = ALL_DIRECTIONS[octant];
  const isDiagonal = dir.dr !== 0 && dir.dc !== 0;

  const dirLen = isDiagonal ? Math.SQRT2 : 1;
  const ux = dir.dc / dirLen;
  const uy = dir.dr / dirLen;

  // Length of one grid step along this ray in pixels
  const stepPx = cellStepPx * dirLen;
  const projectedPx = dx * ux + dy * uy;
  const rawSteps = Math.max(0, Math.round(projectedPx / stepPx));

  // Clamp steps along the ray so the segment never bends off-angle at board edges
  let maxSteps = gridSize - 1;
  if (dir.dr > 0) {
    maxSteps = Math.min(maxSteps, gridSize - 1 - start.row);
  } else if (dir.dr < 0) {
    maxSteps = Math.min(maxSteps, start.row);
  }
  if (dir.dc > 0) {
    maxSteps = Math.min(maxSteps, gridSize - 1 - start.col);
  } else if (dir.dc < 0) {
    maxSteps = Math.min(maxSteps, start.col);
  }

  const clampedSteps = Math.max(0, Math.min(rawSteps, maxSteps));

  return {
    row: start.row + dir.dr * clampedSteps,
    col: start.col + dir.dc * clampedSteps,
  };
}

export function extractWordFromCells(grid: string[][], cells: Coord[]): string {
  return cells.map((cell) => grid[cell.row]?.[cell.col] ?? '').join('');
}

/**
 * Matches a user-selected line of cells against any remaining unfound target word
 * (either forward or reversed).
 */
export function matchSelectedWord(
  grid: string[][],
  cells: Coord[],
  unfoundWords: PlacedWord[],
): PlacedWord | null {
  if (cells.length < 2) {
    return null;
  }

  const forward = extractWordFromCells(grid, cells);
  const reversed = forward.split('').reverse().join('');

  for (const candidate of unfoundWords) {
    if (candidate.word === forward || candidate.word === reversed) {
      return candidate;
    }
  }
  return null;
}
