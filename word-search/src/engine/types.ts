export interface Coord {
  row: number;
  col: number;
}

export interface Direction {
  dr: number;
  dc: number;
  name: string;
}

export type Difficulty = 'relaxed' | 'classic' | 'master';

export interface DifficultyConfig {
  id: Difficulty;
  label: string;
  tagline: string;
  gridSize: number;
  wordCount: number;
  allowedDirections: Direction[];
  minWordLength: number;
  maxWordLength: number;
}

export type CategoryId =
  | 'daily'
  | 'cosmos'
  | 'tech'
  | 'nature'
  | 'cuisine'
  | 'music'
  | 'ocean'
  | 'custom';

export interface WordCategory {
  id: Exclude<CategoryId, 'daily' | 'custom'>;
  name: string;
  subtitle: string;
  accent: string;
  words: string[];
}

export interface PlacedWord {
  word: string;
  start: Coord;
  end: Coord;
  direction: Direction;
  cells: Coord[];
}

export interface FoundWord {
  word: string;
  start: Coord;
  end: Coord;
  cells: Coord[];
  colorIndex: number;
  foundAtMs: number;
}

export interface Puzzle {
  id: string;
  seed: number;
  dateKey?: string;
  categoryId: CategoryId;
  categoryName: string;
  difficulty: Difficulty;
  gridSize: number;
  grid: string[][];
  placedWords: PlacedWord[];
}

export interface ColorSwatch {
  id: string;
  pillDark: string;
  pillLight: string;
  strokeDark: string;
  strokeLight: string;
  dot: string;
}

export interface GameStats {
  gamesCompleted: number;
  totalWordsFound: number;
  currentDailyStreak: number;
  bestDailyStreak: number;
  lastDailyCompletedDate: string | null;
  bestTimeSeconds: Record<Difficulty, number | null>;
}

export interface SavedSession {
  puzzle: Puzzle;
  foundWords: FoundWord[];
  elapsedSeconds: number;
  hintsUsed: number;
  mysteryMode: boolean;
  completed: boolean;
}
