import { describe, expect, it } from 'vitest';
import {
  backtrackToLastJunction,
  canStepBetween,
  clearPenTrail,
  createClassicMazeState,
  movePenTowardCell,
  requestHint,
} from './engine';
import { findShortestPath, generateClassicMaze, getOpenNeighbors } from './mazeGenerator';
import { MazeDifficultyId, MazeShapeId } from './types';

describe('Classic Newspaper Maze Generator & Pen Engine', () => {
  it('generates a solvable unique-path maze for all 4 newspaper shapes and difficulties', () => {
    const shapes: MazeShapeId[] = ['rectangle', 'circle', 'diamond', 'cross'];
    const diffs: MazeDifficultyId[] = ['easy', 'medium', 'hard', 'expert'];

    for (const shape of shapes) {
      const puzzle = generateClassicMaze({
        difficulty: 'medium',
        shape,
        puzzleNumber: 1,
        seed: 2026,
      });
      expect(puzzle.activeCellCount).toBeGreaterThan(40);
      expect(puzzle.solution.length).toBeGreaterThan(10);
      expect(puzzle.solution[0]).toEqual(puzzle.start);
      expect(puzzle.solution[puzzle.solution.length - 1]).toEqual(puzzle.exit);

      // Every step along solution must be a valid open corridor with zero wall crossing
      for (let i = 0; i < puzzle.solution.length - 1; i += 1) {
        const a = puzzle.solution[i];
        const b = puzzle.solution[i + 1];
        const nbs = getOpenNeighbors(puzzle.grid, a.r, a.c);
        expect(nbs.some((n) => n.r === b.r && n.c === b.c)).toBe(true);
      }
    }

    for (const difficulty of diffs) {
      const puzzle = generateClassicMaze({
        difficulty,
        shape: 'rectangle',
        puzzleNumber: 2,
        seed: 999,
      });
      const check = findShortestPath(puzzle.grid, puzzle.start, puzzle.exit);
      expect(check.length).toEqual(puzzle.solution.length);
    }
  });

  it('never allows pen to draw across a closed wall', () => {
    const state = createClassicMazeState({
      difficulty: 'easy',
      shape: 'rectangle',
      puzzleNumber: 1,
      seed: 101,
    });
    const head = state.path[0];
    // Find any neighbor separated by a wall
    const neighbors = [
      { r: head.r - 1, c: head.c },
      { r: head.r + 1, c: head.c },
      { r: head.r, c: head.c - 1 },
      { r: head.r, c: head.c + 1 },
    ];
    for (const nb of neighbors) {
      if (!canStepBetween(state, head, nb)) {
        const res = movePenTowardCell(state, nb);
        expect(res).toBe('none');
        expect(state.path.length).toBe(1);
      }
    }
  });

  it('advances smoothly along the solution, backtracks cleanly, and solves at the exit', () => {
    const state = createClassicMazeState({
      difficulty: 'easy',
      shape: 'rectangle',
      puzzleNumber: 3,
      seed: 777,
    });
    const sol = state.puzzle.solution;
    expect(sol.length).toBeGreaterThan(4);

    // Draw first 3 steps
    expect(movePenTowardCell(state, sol[1])).toBe('advanced');
    expect(movePenTowardCell(state, sol[2])).toBe('advanced');
    expect(movePenTowardCell(state, sol[3])).toBe('advanced');
    expect(state.path.length).toBe(4);

    // Dragging back onto sol[1] cleanly erases back to sol[1]!
    expect(movePenTowardCell(state, sol[1])).toBe('backtracked');
    expect(state.path.length).toBe(2);

    // Requesting hint returns a crisp guide path
    expect(requestHint(state)).toBe(true);
    expect(state.hintPath.length).toBeGreaterThan(1);

    // Trace remaining solution to Finish
    let lastRes = 'none';
    for (let i = 2; i < sol.length; i += 1) {
      lastRes = movePenTowardCell(state, sol[i]);
    }
    expect(lastRes).toBe('solved');
    expect(state.status).toBe('solved');

    // Clear resets back to start cleanly
    clearPenTrail(state);
    expect(state.path.length).toBe(1);
  });

  it('backtracks cleanly to the previous junction or start', () => {
    const state = createClassicMazeState({
      difficulty: 'medium',
      shape: 'circle',
      puzzleNumber: 4,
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
});
