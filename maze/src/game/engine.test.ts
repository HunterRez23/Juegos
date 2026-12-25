import { describe, expect, it } from 'vitest';
import {
  createMazeGameState,
  resolvePlayerWallCollisions,
  stepMazeSimulation,
  triggerSonarPulse,
} from './engine';
import {
  computeBfsDistances,
  findShortestPath,
  generateMazeLayout,
  getOpenNeighbors,
} from './mazeGenerator';
import { WALL_E, WALL_N, WALL_S, WALL_W } from './types';

describe('Lumina Maze Engine & Procedural Generator', () => {
  it('generates a fully connected maze where every single cell is reachable from start', () => {
    for (const sizeId of ['small', 'medium', 'large', 'colossal'] as const) {
      const layout = generateMazeLayout({
        sizeId,
        mode: 'torchlight',
        themeId: 'amber',
        floor: 1,
        seed: 1337,
      });

      const dist = computeBfsDistances(layout.grid, layout.start);
      for (let r = 0; r < layout.rows; r += 1) {
        for (let c = 0; c < layout.cols; c += 1) {
          expect(dist[r][c]).toBeGreaterThanOrEqual(0);
        }
      }

      // Outer border walls must remain 100% sealed
      for (let c = 0; c < layout.cols; c += 1) {
        expect(layout.grid[0][c].walls & WALL_N).not.toBe(0);
        expect(layout.grid[layout.rows - 1][c].walls & WALL_S).not.toBe(0);
      }
      for (let r = 0; r < layout.rows; r += 1) {
        expect(layout.grid[r][0].walls & WALL_W).not.toBe(0);
        expect(layout.grid[r][layout.cols - 1].walls & WALL_E).not.toBe(0);
      }
    }
  });

  it('finds a valid wall-respecting BFS shortest path from start to exit', () => {
    const layout = generateMazeLayout({
      sizeId: 'large',
      mode: 'classic',
      themeId: 'cyber',
      floor: 2,
      seed: 4242,
    });
    const path = findShortestPath(layout.grid, layout.start, layout.exit);
    expect(path.length).toBeGreaterThan(10);
    expect(path[0]).toEqual(layout.start);
    expect(path[path.length - 1]).toEqual(layout.exit);

    for (let i = 0; i < path.length - 1; i += 1) {
      const cur = path[i];
      const next = path[i + 1];
      const neighbors = getOpenNeighbors(layout.grid, cur.r, cur.c);
      expect(neighbors.some((n) => n.r === next.r && n.c === next.c)).toBe(true);
    }
  });

  it('spawns patrolling sentinels safely outside the player start area', () => {
    const layout = generateMazeLayout({
      sizeId: 'colossal',
      mode: 'torchlight',
      themeId: 'crimson',
      floor: 3,
      seed: 9001,
    });
    expect(layout.sentinels.length).toBeGreaterThanOrEqual(4);
    for (const s of layout.sentinels) {
      const dist = Math.hypot(s.x - (layout.start.c + 0.5), s.y - (layout.start.r + 0.5));
      expect(dist).toBeGreaterThanOrEqual(4.0);
      expect(s.patrolPath.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('strictly blocks player from clipping through sealed walls', () => {
    const state = createMazeGameState({
      sizeId: 'small',
      mode: 'classic',
      themeId: 'amber',
      seed: 777,
    });
    // Cell (0,0) always has WALL_N and WALL_W sealed
    const resolved = resolvePlayerWallCollisions(state.grid, -2, -2);
    expect(resolved.x).toBeGreaterThan(0.25);
    expect(resolved.y).toBeGreaterThan(0.25);
  });

  it('unlocks the exit portal after collecting all keys and wins upon entering exit', () => {
    const state = createMazeGameState({
      sizeId: 'small',
      mode: 'classic',
      themeId: 'emerald',
      seed: 555,
    });
    expect(state.keysTotal).toBeGreaterThanOrEqual(1);
    expect(state.exitUnlocked).toBe(false);

    // Move onto every key and tick simulation
    for (const item of state.collectibles.filter((i) => i.kind === 'key')) {
      state.player.x = item.x;
      state.player.y = item.y;
      stepMazeSimulation(state, { x: 0, y: 0, dashPressed: false, sonarPressed: false }, 0.016);
    }
    expect(state.exitUnlocked).toBe(true);

    // Step onto exit portal -> win!
    state.player.x = state.exit.c + 0.5;
    state.player.y = state.exit.r + 0.5;
    const evs = stepMazeSimulation(
      state,
      { x: 0, y: 0, dashPressed: false, sonarPressed: false },
      0.016,
    );
    expect(state.status).toBe('won');
    expect(state.starsEarned).toBeGreaterThanOrEqual(1);
    expect(evs.some((e) => e.type === 'win')).toBe(true);
  });

  it('sonar pulse computes a live hint path toward objective and sets cooldown', () => {
    const state = createMazeGameState({
      sizeId: 'medium',
      mode: 'torchlight',
      themeId: 'cyber',
      seed: 1234,
    });
    const ok = triggerSonarPulse(state);
    expect(ok).toBe(true);
    expect(state.sonarPath.length).toBeGreaterThan(1);
    expect(state.sonarCooldown).toBeGreaterThan(0);
    // Cannot spam while on cooldown
    expect(triggerSonarPulse(state)).toBe(false);
  });
});
