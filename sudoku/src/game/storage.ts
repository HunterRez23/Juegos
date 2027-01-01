import { Difficulty, SavedGameState, SudokuStats, ThemeMode } from './types';

const KEY_GAME = 'zengrid_sudoku_active_v1';
const KEY_STATS = 'zengrid_sudoku_stats_v1';
const KEY_THEME = 'zengrid_sudoku_theme_v1';

export function defaultStats(): SudokuStats {
  return {
    gamesWon: 0,
    currentStreak: 0,
    bestStreak: 0,
    bestTimes: {},
    completedDailyDates: [],
  };
}

export function loadStats(): SudokuStats {
  try {
    const raw = localStorage.getItem(KEY_STATS);
    if (!raw) return defaultStats();
    const parsed = JSON.parse(raw) as Partial<SudokuStats>;
    return {
      gamesWon: typeof parsed.gamesWon === 'number' ? parsed.gamesWon : 0,
      currentStreak: typeof parsed.currentStreak === 'number' ? parsed.currentStreak : 0,
      bestStreak: typeof parsed.bestStreak === 'number' ? parsed.bestStreak : 0,
      bestTimes: parsed.bestTimes && typeof parsed.bestTimes === 'object' ? parsed.bestTimes : {},
      completedDailyDates: Array.isArray(parsed.completedDailyDates)
        ? parsed.completedDailyDates.slice(-60)
        : [],
    };
  } catch {
    return defaultStats();
  }
}

export function saveStats(stats: SudokuStats): void {
  try {
    localStorage.setItem(KEY_STATS, JSON.stringify(stats));
  } catch {
    // Ignore storage quota issues
  }
}

export function recordWin(
  prev: SudokuStats,
  difficulty: Difficulty,
  elapsedSec: number,
  dateKey?: string,
): SudokuStats {
  const nextStreak = prev.currentStreak + 1;
  const bestTime = prev.bestTimes[difficulty];
  const nextBestTimes = {
    ...prev.bestTimes,
    [difficulty]: bestTime === undefined ? elapsedSec : Math.min(bestTime, elapsedSec),
  };
  const completedDailyDates =
    dateKey && !prev.completedDailyDates.includes(dateKey)
      ? [...prev.completedDailyDates.slice(-59), dateKey]
      : prev.completedDailyDates;

  return {
    gamesWon: prev.gamesWon + 1,
    currentStreak: nextStreak,
    bestStreak: Math.max(prev.bestStreak, nextStreak),
    bestTimes: nextBestTimes,
    completedDailyDates,
  };
}

export function loadSavedGame(): SavedGameState | null {
  try {
    const raw = localStorage.getItem(KEY_GAME);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedGameState;
    if (
      !parsed?.puzzle ||
      !Array.isArray(parsed.puzzle.givens) ||
      parsed.puzzle.givens.length !== 81 ||
      !Array.isArray(parsed.puzzle.solution) ||
      parsed.puzzle.solution.length !== 81 ||
      !Array.isArray(parsed.values) ||
      parsed.values.length !== 81 ||
      !Array.isArray(parsed.notes) ||
      parsed.notes.length !== 81
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveActiveGame(state: SavedGameState): void {
  try {
    localStorage.setItem(KEY_GAME, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

export function loadTheme(): ThemeMode {
  try {
    const v = localStorage.getItem(KEY_THEME);
    return v === 'midnight' ? 'midnight' : 'paper';
  } catch {
    return 'paper';
  }
}

export function saveTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(KEY_THEME, theme);
  } catch {
    // Ignore storage errors
  }
}
