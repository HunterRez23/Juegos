import { MazeDifficultyId } from './types';

export interface ClassicMazeRecords {
  solvedCount: number;
  bestTimes: Record<string, number>;
}

const STORAGE_KEY = 'bw_classic_maze_records_v1';

export function loadClassicRecords(): ClassicMazeRecords {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { solvedCount: 0, bestTimes: {} };
    const p = JSON.parse(raw) as Partial<ClassicMazeRecords>;
    return {
      solvedCount: typeof p.solvedCount === 'number' ? p.solvedCount : 0,
      bestTimes: p.bestTimes && typeof p.bestTimes === 'object' ? p.bestTimes : {},
    };
  } catch {
    return { solvedCount: 0, bestTimes: {} };
  }
}

export function recordClassicSolve(opts: {
  difficulty: MazeDifficultyId;
  elapsedSec: number;
  assisted: boolean;
}): { records: ClassicMazeRecords; isNewBest: boolean } {
  const rec = loadClassicRecords();
  rec.solvedCount += 1;

  let isNewBest = false;
  if (!opts.assisted) {
    const prev = rec.bestTimes[opts.difficulty];
    if (prev === undefined || opts.elapsedSec < prev) {
      rec.bestTimes[opts.difficulty] = Number(opts.elapsedSec.toFixed(1));
      isNewBest = true;
    }
  }

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rec));
  } catch {
    // Ignore storage quota errors
  }
  return { records: rec, isNewBest };
}
