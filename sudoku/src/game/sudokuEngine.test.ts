import { describe, expect, it } from 'vitest';
import {
  cleanPeerNotes,
  computeAutoNotes,
  countSolutions,
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  generatePuzzle,
  getCompletedUnits,
  getConflictIndices,
  getRemainingDigitCounts,
  getSmartHint,
  isBoardSolved,
} from './sudokuEngine';

describe('ZENGRID Sudoku — Generator, Uniqueness Solver, Notes & Smart Hints', () => {
  it('generates guaranteed unique-solution puzzles for all 5 difficulty tiers', () => {
    for (const diff of DIFFICULTY_ORDER) {
      const puzzle = generatePuzzle(diff, `unit-test-${diff}`);
      expect(puzzle.givens.length).toBe(81);
      expect(puzzle.solution.length).toBe(81);
      expect(isBoardSolved(puzzle.solution)).toBe(true);
      expect(getConflictIndices(puzzle.givens).size).toBe(0);

      // Every given matches the solution
      let clueCount = 0;
      for (let i = 0; i < 81; i += 1) {
        if (puzzle.givens[i] !== 0) {
          clueCount += 1;
          expect(puzzle.givens[i]).toBe(puzzle.solution[i]);
        }
      }

      // Clues are near target and strictly unique!
      expect(clueCount).toBeLessThanOrEqual(DIFFICULTIES[diff].targetClues + 4);
      expect(clueCount).toBeGreaterThanOrEqual(20);
      expect(countSolutions(puzzle.givens, 2)).toBe(1);
    }
  });

  it('produces identical deterministic boards for the Daily Challenge on the same date', () => {
    const d1 = generatePuzzle('daily');
    const d2 = generatePuzzle('daily');
    expect(d1.seed).toBe(d2.seed);
    expect(d1.givens).toEqual(d2.givens);
    expect(d1.solution).toEqual(d2.solution);
  });

  it('detects row/col/box conflicts, completed units, remaining digit counts, and auto-cleans peer notes', () => {
    const puzzle = generatePuzzle('easy', 'notes-and-conflicts-test');
    const board = puzzle.givens.slice();
    const notes = computeAutoNotes(board);

    // Find an empty cell and verify its solution digit is among auto-notes
    const emptyIdx = board.findIndex((v) => v === 0);
    expect(emptyIdx).toBeGreaterThanOrEqual(0);
    const correctDigit = puzzle.solution[emptyIdx];
    expect((notes[emptyIdx] & (1 << correctDigit)) !== 0).toBe(true);

    // Placing correctDigit should clear that digit from peer notes
    board[emptyIdx] = correctDigit;
    const cleaned = cleanPeerNotes(notes, emptyIdx, correctDigit);
    expect(cleaned[emptyIdx]).toBe(0);

    // Introduce a deliberate row conflict and verify conflict detection
    const row = Math.floor(emptyIdx / 9);
    let conflictTarget = -1;
    for (let c = 0; c < 9; c += 1) {
      const idx = row * 9 + c;
      if (idx !== emptyIdx && puzzle.givens[idx] === 0) {
        conflictTarget = idx;
        break;
      }
    }
    if (conflictTarget !== -1) {
      board[conflictTarget] = correctDigit;
      const conflicts = getConflictIndices(board);
      expect(conflicts.has(emptyIdx)).toBe(true);
      expect(conflicts.has(conflictTarget)).toBe(true);
    }

    // Completed solution has all 9 rows, 9 cols, 9 boxes complete and 0 remaining digits
    const completed = getCompletedUnits(puzzle.solution);
    expect(completed.rows.size).toBe(9);
    expect(completed.cols.size).toBe(9);
    expect(completed.boxes.size).toBe(9);

    const remaining = getRemainingDigitCounts(puzzle.solution, puzzle.solution, true);
    for (let d = 1; d <= 9; d += 1) {
      expect(remaining[d]).toBe(0);
    }
  });

  it('provides human-readable Smart Hints that fix mistakes first and solve puzzles cleanly', () => {
    const puzzle = generatePuzzle('medium', 'smart-hint-test');
    const board = puzzle.givens.slice();

    // Inject a mistake on an empty cell
    const emptyIdx = board.findIndex((v) => v === 0);
    const wrongDigit = (puzzle.solution[emptyIdx] % 9) + 1;
    board[emptyIdx] = wrongDigit;

    const fixHint = getSmartHint(board, puzzle.solution, puzzle.givens);
    expect(fixHint).not.toBeNull();
    expect(fixHint!.kind).toBe('fixMistake');
    expect(fixHint!.index).toBe(emptyIdx);
    expect(fixHint!.digit).toBe(puzzle.solution[emptyIdx]);

    // Apply fix and let Smart Hints solve a few steps cleanly
    board[fixHint!.index] = fixHint!.digit;
    for (let step = 0; step < 8; step += 1) {
      const h = getSmartHint(board, puzzle.solution, puzzle.givens);
      expect(h).not.toBeNull();
      expect(h!.digit).toBe(puzzle.solution[h!.index]);
      board[h!.index] = h!.digit;
    }
    expect(getConflictIndices(board).size).toBe(0);
  });
});
