import { describe, expect, it } from 'vitest';
import { generatePuzzle } from './generator';
import {
  DIFFICULTY_CONFIGS,
  extractWordFromCells,
  getCellsBetween,
  matchSelectedWord,
  snapPointerToCell,
} from './geometry';
import { parseCustomWords, WORD_CATEGORIES } from './wordPacks';
import { buildShareSummary, formatTime } from '../utils/format';
import { DEFAULT_STATS, recordPuzzleCompletion } from '../utils/storage';

describe('LexiGrid Word Search Engine', () => {
  it('generates deterministic daily puzzles for the same date and difficulty', () => {
    const a = generatePuzzle({
      difficulty: 'classic',
      categoryId: 'daily',
      dateKey: '2026-12-21',
    });
    const b = generatePuzzle({
      difficulty: 'classic',
      categoryId: 'daily',
      dateKey: '2026-12-21',
    });

    expect(a.seed).toBe(b.seed);
    expect(a.grid).toEqual(b.grid);
    expect(a.placedWords.map((w) => w.word)).toEqual(b.placedWords.map((w) => w.word));
    expect(a.placedWords.length).toBe(DIFFICULTY_CONFIGS.classic.wordCount);
  });

  it('places every word faithfully onto the grid across all difficulties and categories', () => {
    const difficulties = ['relaxed', 'classic', 'master'] as const;

    for (const difficulty of difficulties) {
      const config = DIFFICULTY_CONFIGS[difficulty];
      for (const category of WORD_CATEGORIES) {
        const puzzle = generatePuzzle({
          difficulty,
          categoryId: category.id,
          seed: 424242,
        });

        expect(puzzle.grid.length).toBe(config.gridSize);
        expect(puzzle.grid.every((row) => row.length === config.gridSize)).toBe(true);
        expect(puzzle.grid.flat().every((ch) => /^[A-Z]$/.test(ch))).toBe(true);
        expect(puzzle.placedWords.length).toBe(config.wordCount);

        for (const placed of puzzle.placedWords) {
          expect(placed.cells.length).toBe(placed.word.length);
          const extracted = extractWordFromCells(puzzle.grid, placed.cells);
          expect(extracted).toBe(placed.word);
        }
      }
    }
  });

  it('supports custom user word lists with sanitization and deduplication', () => {
    const parsed = parseCustomWords('neon, prism!  quantum\nprism; 123, ai, orbit', 10);
    expect(parsed).toEqual(['NEON', 'PRISM', 'QUANTUM', 'ORBIT']);

    const puzzle = generatePuzzle({
      difficulty: 'classic',
      categoryId: 'custom',
      customWordsRaw: 'REACT, TYPESCRIPT, VITE, DESIGN, MODERN, PUZZLE',
      seed: 1337,
    });

    expect(puzzle.placedWords.map((w) => w.word).sort()).toEqual([
      'DESIGN',
      'MODERN',
      'PUZZLE',
      'REACT',
      'TYPESCRIPT',
      'VITE',
    ]);
  });

  it('computes valid 8-direction lines and rejects non-collinear endpoints', () => {
    const horizontal = getCellsBetween({ row: 2, col: 1 }, { row: 2, col: 4 });
    expect(horizontal).toEqual([
      { row: 2, col: 1 },
      { row: 2, col: 2 },
      { row: 2, col: 3 },
      { row: 2, col: 4 },
    ]);

    const diag = getCellsBetween({ row: 4, col: 4 }, { row: 1, col: 1 });
    expect(diag).toEqual([
      { row: 4, col: 4 },
      { row: 3, col: 3 },
      { row: 2, col: 2 },
      { row: 1, col: 1 },
    ]);

    expect(getCellsBetween({ row: 0, col: 0 }, { row: 1, col: 2 })).toBeNull();
  });

  it('snaps continuous pointer deltas cleanly to 45-degree rays and clamps along the ray', () => {
    // Dragging ~3 cells diagonally SE on a 10x10 grid with 40px cell step
    const seTarget = snapPointerToCell({ row: 1, col: 1 }, 122, 118, 40, 10);
    expect(seTarget).toEqual({ row: 4, col: 4 });

    // Dragging way past bottom-right corner diagonally from (7, 8) should stay strictly 45° -> (8, 9)
    const clampedDiag = snapPointerToCell({ row: 7, col: 8 }, 300, 300, 40, 10);
    expect(clampedDiag).toEqual({ row: 8, col: 9 });
  });

  it('matches selected words both forward and in reverse', () => {
    const puzzle = generatePuzzle({
      difficulty: 'relaxed',
      categoryId: 'cosmos',
      seed: 99,
    });
    const target = puzzle.placedWords[0];
    const reversedCells = [...target.cells].reverse();

    expect(matchSelectedWord(puzzle.grid, target.cells, puzzle.placedWords)?.word).toBe(
      target.word,
    );
    expect(matchSelectedWord(puzzle.grid, reversedCells, puzzle.placedWords)?.word).toBe(
      target.word,
    );
  });

  it('tracks daily streaks, personal bests, and share card formatting', () => {
    const day1 = recordPuzzleCompletion(DEFAULT_STATS, {
      difficulty: 'classic',
      elapsedSeconds: 95,
      wordsFoundCount: 10,
      dateKey: '2026-12-20',
    });
    expect(day1.currentDailyStreak).toBe(1);
    expect(day1.bestTimeSeconds.classic).toBe(95);

    const day2 = recordPuzzleCompletion(day1, {
      difficulty: 'classic',
      elapsedSeconds: 74,
      wordsFoundCount: 10,
      dateKey: '2026-12-21',
    });
    expect(day2.currentDailyStreak).toBe(2);
    expect(day2.bestDailyStreak).toBe(2);
    expect(day2.bestTimeSeconds.classic).toBe(74);

    // Completing the same daily twice should not double-increment streak
    const day2Replay = recordPuzzleCompletion(day2, {
      difficulty: 'classic',
      elapsedSeconds: 80,
      wordsFoundCount: 10,
      dateKey: '2026-12-21',
    });
    expect(day2Replay.currentDailyStreak).toBe(2);
    expect(day2Replay.bestTimeSeconds.classic).toBe(74);

    const puzzle = generatePuzzle({
      difficulty: 'classic',
      categoryId: 'daily',
      dateKey: '2026-12-21',
    });
    expect(formatTime(74)).toBe('01:14');
    const summary = buildShareSummary({
      puzzle,
      elapsedSeconds: 74,
      hintsUsed: 0,
      mysteryMode: true,
      dailyStreak: 2,
    });
    expect(summary).toContain('LexiGrid Daily · 2026-12-21');
    expect(summary).toContain('01:14');
    expect(summary).toContain('Flawless');
    expect(summary).toContain('Mystery Mode');
  });
});
