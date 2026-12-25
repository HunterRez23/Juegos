export type MazeDifficultyId = 'easy' | 'medium' | 'hard' | 'giant';
export type PenColorId = 'blue' | 'red' | 'emerald' | 'pencil';

export const WALL_N = 1;
export const WALL_E = 2;
export const WALL_S = 4;
export const WALL_W = 8;

export type CardinalSide = 'N' | 'E' | 'S' | 'W';

export interface CellPos {
  r: number;
  c: number;
}

export interface MazeCell {
  r: number;
  c: number;
  /** Bitmask of walls: WALL_N | WALL_E | WALL_S | WALL_W */
  walls: number;
}

export interface DifficultyConfig {
  id: MazeDifficultyId;
  label: string;
  cols: number;
  rows: number;
}

export interface ClassicMazePuzzle {
  cols: number;
  rows: number;
  grid: MazeCell[][];
  difficulty: MazeDifficultyId;
  puzzleNumber: number;
  start: CellPos;
  startOpenSide: CardinalSide;
  exit: CellPos;
  exitOpenSide: CardinalSide;
  solution: CellPos[];
}

export interface ClassicMazeState {
  puzzle: ClassicMazePuzzle;
  /** Ordered trail of connected open cells drawn by the player's pen/pencil */
  path: CellPos[];
  /** Short dashed hint path from the current pen tip */
  hintPath: CellPos[];
  hintsUsed: number;
  solutionRevealed: boolean;
  status: 'ready' | 'playing' | 'solved';
  elapsedSec: number;
}
