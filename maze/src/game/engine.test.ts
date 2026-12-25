import { describe, expect, it } from 'vitest';
import {
  backtrackToLastJunction,
  canStepBetween,
  clearPenTrail,
  createClassicMazeState,
  movePenTowardCell,
  requestHint,
  stepPenCardinal,
} from './engine';
import { findShortestPath, generateClassicMaze, getOpenNeighbors } from './mazeGenerator';
import { MazeDifficultyId } from './types';

describe('Classic Black & White Maze Generator & Pen Engine', () => {
  it('generates a solvable unique-path rectangular maze for all 4 difficulties', () => {
    const diffs: MazeDifficultyId[] = ['easy', 'medium', 'hard', 'giant'];

    for (const difficulty of diffs) {
      const puzzle = generateClassicMaze({
        difficulty,
        puzzleNumber: 1,
        seed: 2026,
      });
      expect(puzzle.solution.length).toBeGreaterThan(10);
      expect(puzzle.solution[0]).toEqual(puzzle.start);
      expect(puzzle.solution[puzzle.solution.length - 1]).toEqual(puzzle.exit);

      for (let i = 0; i < puzzle.solution.length - 1; i += 1) {
        const a = puzzle.solution[i];
        const b = puzzle.solution[i + 1];
        const nbs = getOpenNeighbors(puzzle.grid, a.r, a.c);
        expect(nbs.some((n) => n.r === b.r && n.c === b.c)).toBe(true);
      }

      const check = findShortestPath(puzzle.grid, puzzle.start, puzzle.exit);
      expect(check.length).toEqual(puzzle.solution.length);
    }
  });

  it('never lets the pencil cross a black wall', () => {
    const state = createClassicMazeState({
      difficulty: 'easy',
      puzzleNumber: 1,
      seed: 101,
    });
    const head = state.path[0];
    const neighbors = [
      { r: head.r - 1, c: head.c },
      { r: head.r + 1, c: head.c },
      { r: head.r, c: head.c - 1 },
      { r: head.r, c: head.c + 1 },
    ];
    for (const nb of neighbors) {
      if (!canStepBetween(state, head, nb)) {
        expect(movePenTowardCell(state, nb)).toBe('none');
        expect(state.path.length).toBe(1);
      }
    }
  });

  it('draws smoothly, erases on backtrack, gives hints, and solves at Finish', () => {
    const state = createClassicMazeState({
      difficulty: 'easy',
      puzzleNumber: 2,
      seed: 777,
    });
    const sol = state.puzzle.solution;
    expect(movePenTowardCell(state, sol[1])).toBe('advanced');
    expect(movePenTowardCell(state, sol[2])).toBe('advanced');
    expect(movePenTowardCell(state, sol[3])).toBe('advanced');
    expect(state.path.length).toBe(4);

    // Drag back to erase cleanly
    expect(movePenTowardCell(state, sol[1])).toBe('backtracked');
    expect(state.path.length).toBe(2);

    expect(requestHint(state)).toBe(true);
    expect(state.hintPath.length).toBeGreaterThan(1);

    let last = 'none';
    for (let i = 2; i < sol.length; i += 1) {
      last = movePenTowardCell(state, sol[i]);
    }
    expect(last).toBe('solved');
    expect(state.status).toBe('solved');

    clearPenTrail(state);
    expect(state.path.length).toBe(1);
  });

  it('undoes back to the last branch cleanly', () => {
    const state = createClassicMazeState({
      difficulty: 'medium',
      puzzleNumber: 3,
      seed: 404,
    });
    const sol = state.puzzle.solution;
    for (let i = 1; i <= Math.min(6, sol.length - 1); i += 1) {
      movePenTowardCell(state, sol[i]);
    }
    const before = state.path.length;
    expect(backtrackToLastJunction(state)).toBe(true);
    expect(state.path.length).toBeLessThan(before);
    expect(state.path.length).toBeGreaterThanOrEqual(1);
  });

  it('never loses progress or backtracks when clicking or pressing toward a wall separating an earlier trail cell', () => {
    const state = createClassicMazeState({
      difficulty: 'medium',
      puzzleNumber: 5,
      seed: 1337,
    });
    const sol = state.puzzle.solution;
    // Trace along the solution until we reach a cell adjacent to an earlier trail cell across a wall
    let testedWallPair = false;
    for (let i = 1; i < sol.length - 1; i += 1) {
      movePenTowardCell(state, sol[i]);
      const head = state.path[state.path.length - 1];
      for (let j = 0; j < state.path.length - 2; j += 1) {
        const earlier = state.path[j];
        const dr = earlier.r - head.r;
        const dc = earlier.c - head.c;
        if (Math.abs(dr) + Math.abs(dc) === 1 && !canStepBetween(state, head, earlier)) {
          const lenBefore = state.path.length;
          expect(movePenTowardCell(state, earlier)).toBe('none');
          expect(state.path.length).toBe(lenBefore);
          expect(stepPenCardinal(state, dr as -1 | 0 | 1, dc as -1 | 0 | 1)).toBe('none');
          expect(state.path.length).toBe(lenBefore);
          testedWallPair = true;
          break;
        }
      }
      if (testedWallPair) break;
    }
    expect(testedWallPair).toBe(true);
  });
});
