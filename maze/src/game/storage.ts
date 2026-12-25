import { MazeDifficultyId, MazeShapeId } from './types';

export interface ClassicMazeRecords {
  solvedCount: number;
  streak: number;
  bestTimes: Record<string, number>; // `${difficulty}:${shape}` -> seconds
}

const STORAGE_KEY = 'classic_paper_maze_records_v1';

const DEFAULT_RECORDS: ClassicMazeRecords = {
  solvedCount: 0,
  streak: 0,
  bestTimes: {},
};

export function loadClassicRecords(): ClassicMazeRecords {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_RECORDS, bestTimes: {} };
    const p = JSON.parse(raw) as Partial<ClassicMazeRecords>;
    return {
      solvedCount: typeof p.solvedCount === 'number' ? p.solvedCount : 0,
      streak: typeof p.streak === 'number' ? p.streak : 0,
      bestTimes: p.bestTimes && typeof p.bestTimes === 'object' ? p.bestTimes : {},
    };
  } catch {
    return { ...DEFAULT_RECORDS, bestTimes: {} };
  }
}

export function recordClassicSolve(opts: {
  difficulty: MazeDifficultyId;
  shape: MazeShapeId;
  elapsedSec: number;
  assisted: boolean;
}): { records: ClassicMazeRecords; isNewBest: boolean } {
  const rec = loadClassicRecords();
  rec.solvedCount += 1;
  rec.streak = opts.assisted ? 0 : rec.streak + 1;

  const key = `${opts.difficulty}:${opts.shape}`;
  let isNewBest = false;
  if (!opts.assisted) {
    const prev = rec.bestTimes[key];
    if (prev === undefined || opts.elapsedSec < prev) {
      rec.bestTimes[key] = Number(opts.elapsedSec.toFixed(1));
      isNewBest = true;
    }
  }

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rec));
  } catch {
    // Ignore storage errors
  }
  return { records: rec, isNewBest };
}
