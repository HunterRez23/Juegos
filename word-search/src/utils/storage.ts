import { getPreviousDateKey } from '../engine/prng';
import { Difficulty, GameStats, SavedSession } from '../engine/types';

const KEYS = {
  STATS: 'lexigrid.stats.v1',
  SESSION: 'lexigrid.session.v1',
  THEME: 'lexigrid.theme.v1',
  SOUND: 'lexigrid.sound.v1',
} as const;

export type ThemeMode = 'dark' | 'light';

export const DEFAULT_STATS: GameStats = {
  gamesCompleted: 0,
  totalWordsFound: 0,
  currentDailyStreak: 0,
  bestDailyStreak: 0,
  lastDailyCompletedDate: null,
  bestTimeSeconds: {
    relaxed: null,
    classic: null,
    master: null,
  },
};

export function loadStats(): GameStats {
  try {
    const raw = localStorage.getItem(KEYS.STATS);
    if (!raw) return { ...DEFAULT_STATS, bestTimeSeconds: { ...DEFAULT_STATS.bestTimeSeconds } };
    const parsed = JSON.parse(raw) as Partial<GameStats>;
    return {
      ...DEFAULT_STATS,
      ...parsed,
      bestTimeSeconds: {
        ...DEFAULT_STATS.bestTimeSeconds,
        ...(parsed.bestTimeSeconds ?? {}),
      },
    };
  } catch {
    return { ...DEFAULT_STATS, bestTimeSeconds: { ...DEFAULT_STATS.bestTimeSeconds } };
  }
}

export function saveStats(stats: GameStats): void {
  try {
    localStorage.setItem(KEYS.STATS, JSON.stringify(stats));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function recordPuzzleCompletion(
  prev: GameStats,
  params: {
    difficulty: Difficulty;
    elapsedSeconds: number;
    wordsFoundCount: number;
    dateKey?: string;
  },
): GameStats {
  const next: GameStats = {
    ...prev,
    gamesCompleted: prev.gamesCompleted + 1,
    totalWordsFound: prev.totalWordsFound + params.wordsFoundCount,
    bestTimeSeconds: { ...prev.bestTimeSeconds },
  };

  const currentBest = prev.bestTimeSeconds[params.difficulty];
  if (currentBest === null || params.elapsedSeconds < currentBest) {
    next.bestTimeSeconds[params.difficulty] = params.elapsedSeconds;
  }

  if (params.dateKey) {
    if (prev.lastDailyCompletedDate !== params.dateKey) {
      const yesterday = getPreviousDateKey(params.dateKey);
      const continuesStreak = prev.lastDailyCompletedDate === yesterday;
      next.currentDailyStreak = continuesStreak ? prev.currentDailyStreak + 1 : 1;
      next.bestDailyStreak = Math.max(prev.bestDailyStreak, next.currentDailyStreak);
      next.lastDailyCompletedDate = params.dateKey;
    }
  }

  saveStats(next);
  return next;
}

export function loadSavedSession(): SavedSession | null {
  try {
    const raw = localStorage.getItem(KEYS.SESSION);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedSession;
    if (!parsed?.puzzle?.grid || !Array.isArray(parsed.foundWords)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveSession(session: SavedSession): void {
  try {
    localStorage.setItem(KEYS.SESSION, JSON.stringify(session));
  } catch {
    // Ignore storage errors
  }
}

export function loadTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(KEYS.THEME);
    if (saved === 'dark' || saved === 'light') return saved;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches) {
      return 'light';
    }
  } catch {
    // fallback
  }
  return 'dark';
}

export function saveTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(KEYS.THEME, theme);
  } catch {
    // ignore
  }
}

export function loadSoundEnabled(): boolean {
  try {
    const saved = localStorage.getItem(KEYS.SOUND);
    if (saved === 'false') return false;
  } catch {
    // fallback
  }
  return true;
}

export function saveSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(KEYS.SOUND, String(enabled));
  } catch {
    // ignore
  }
}
