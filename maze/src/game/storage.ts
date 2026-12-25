import { MazeMode, MazeSizeId } from './types';

export interface MazeRecords {
  bestScore: number;
  highestFloor: number;
  bestTimes: Record<string, number>; // `${mode}:${sizeId}` -> seconds
  totalClears: number;
}

const STORAGE_KEY = 'lumina_maze_records_v1';

const DEFAULT_RECORDS: MazeRecords = {
  bestScore: 0,
  highestFloor: 1,
  bestTimes: {},
  totalClears: 0,
};

export function loadMazeRecords(): MazeRecords {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_RECORDS, bestTimes: {} };
    const parsed = JSON.parse(raw) as Partial<MazeRecords>;
    return {
      bestScore: typeof parsed.bestScore === 'number' ? parsed.bestScore : 0,
      highestFloor: typeof parsed.highestFloor === 'number' ? parsed.highestFloor : 1,
      bestTimes: parsed.bestTimes && typeof parsed.bestTimes === 'object' ? parsed.bestTimes : {},
      totalClears: typeof parsed.totalClears === 'number' ? parsed.totalClears : 0,
    };
  } catch {
    return { ...DEFAULT_RECORDS, bestTimes: {} };
  }
}

export function saveFloorClearRecord(opts: {
  mode: MazeMode;
  sizeId: MazeSizeId;
  floor: number;
  elapsedSec: number;
  totalScore: number;
}): { records: MazeRecords; isNewBestTime: boolean } {
  const rec = loadMazeRecords();
  const key = `${opts.mode}:${opts.sizeId}`;
  const prevBest = rec.bestTimes[key];
  const isNewBestTime = prevBest === undefined || opts.elapsedSec < prevBest;
  if (isNewBestTime) {
    rec.bestTimes[key] = Number(opts.elapsedSec.toFixed(2));
  }
  rec.bestScore = Math.max(rec.bestScore, opts.totalScore);
  rec.highestFloor = Math.max(rec.highestFloor, opts.floor + 1);
  rec.totalClears += 1;

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rec));
  } catch {
    // Ignore storage quota errors
  }
  return { records: rec, isNewBestTime };
}
