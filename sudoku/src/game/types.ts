export type Difficulty = 'easy' | 'medium' | 'hard' | 'expert' | 'daily';

export type ThemeMode = 'paper' | 'midnight';

export interface DifficultyConfig {
  id: Difficulty;
  label: string;
  targetClues: number;
  maxMistakes: number;
  badge: string;
}

export interface SudokuPuzzle {
  difficulty: Difficulty;
  seed: string;
  dateKey?: string;
  givens: number[]; // length 81, 0 = empty, 1..9 = fixed clue
  solution: number[]; // length 81, complete unique 1..9 solution
}

export interface HistoryEntry {
  values: number[];
  notes: number[]; // length 81 bitmasks (bit (1 << d) for d = 1..9)
  selectedIndex: number | null;
}

export interface SmartHint {
  kind: 'fixMistake' | 'nakedSingle' | 'hiddenSingle' | 'deduction';
  index: number;
  digit: number;
  reason: string;
  highlightCells: number[];
}

export interface SavedGameState {
  puzzle: SudokuPuzzle;
  values: number[];
  notes: number[];
  mistakes: number;
  hintsUsed: number;
  elapsedSec: number;
  mistakeGuard: boolean;
  isComplete: boolean;
  isFailed: boolean;
}

export interface SudokuStats {
  gamesWon: number;
  currentStreak: number;
  bestStreak: number;
  bestTimes: Partial<Record<Difficulty, number>>;
  completedDailyDates: string[];
}
