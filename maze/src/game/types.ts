export type MazeDifficultyId = 'easy' | 'medium' | 'hard' | 'expert';
export type MazeShapeId = 'rectangle' | 'circle' | 'diamond' | 'cross';
export type PaperThemeId = 'newspaper' | 'notebook' | 'parchment' | 'blueprint';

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
  /** False for cells masked out by non-rectangular puzzle shapes (Circle, Diamond, Cross) */
  active: boolean;
  /** Bitmask of walls: WALL_N | WALL_E | WALL_S | WALL_W */
  walls: number;
}

export interface DifficultyConfig {
  id: MazeDifficultyId;
  label: string;
  cols: number;
  rows: number;
  desc: string;
}

export interface PaperTheme {
  id: PaperThemeId;
  name: string;
  pageBg: string;
  sheetBg: string;
  sheetShadow: string;
  sheetBorder: string;
  gridLine: string;
  marginLine: string | null;
  wallColor: string;
  penColor: string;
  penGlow: string;
  hintColor: string;
  solutionColor: string;
  startColor: string;
  finishColor: string;
  inkText: string;
  mutedText: string;
  accentHex: string;
  isDark: boolean;
}

export interface ClassicMazePuzzle {
  cols: number;
  rows: number;
  grid: MazeCell[][];
  shape: MazeShapeId;
  difficulty: MazeDifficultyId;
  puzzleNumber: number;
  start: CellPos;
  startOpenSide: CardinalSide;
  exit: CellPos;
  exitOpenSide: CardinalSide;
  solution: CellPos[];
  activeCellCount: number;
}

export interface ClassicMazeState {
  puzzle: ClassicMazePuzzle;
  /** Ordered trail of connected open cells drawn by the player's pen */
  path: CellPos[];
  /** Number of steps currently highlighted as a hint from the pen tip */
  hintPath: CellPos[];
  hintsUsed: number;
  solutionRevealed: boolean;
  status: 'ready' | 'playing' | 'solved';
  elapsedSec: number;
  backtracks: number;
}
