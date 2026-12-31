import { describe, expect, it } from 'vitest';
import { createAiBrain, updateAiMallet } from './ai';
import { normalizeRoomCode, packSnapshot } from './online';
import {
  createArenaWorld,
  MAX_PUCK_SPEED,
  resetForFaceOff,
  stepAirHockeyPhysics,
} from './physics';
import {
  CENTER_X,
  CENTER_Y,
  clampMalletPosition,
  CORNER_R,
  MALLET_R,
  TABLE_H,
  TABLE_W,
} from './table';
import { MatchState } from './types';

describe('HYPERGLIDE Air Hockey Physics, AI, Powers & Online Sync', () => {
  it('strictly clamps mallets inside their table halves and rounded corners', () => {
    const p1Cross = clampMalletPosition(1, CENTER_X + 180, CENTER_Y, MALLET_R);
    expect(p1Cross.x).toBeLessThanOrEqual(CENTER_X - MALLET_R);

    const p2Cross = clampMalletPosition(2, CENTER_X - 180, CENTER_Y, MALLET_R);
    expect(p2Cross.x).toBeGreaterThanOrEqual(CENTER_X + MALLET_R);

    // Top-left rounded corner clamp
    const corner = clampMalletPosition(1, 0, 0, MALLET_R);
    const distFromCornerCenter = Math.hypot(corner.x - CORNER_R, corner.y - CORNER_R);
    expect(distFromCornerCenter).toBeLessThanOrEqual(CORNER_R - MALLET_R);
  });

  it('transfers high-speed mallet strikes cleanly without tunneling and caps puck velocity', () => {
    const world = createArenaWorld(1);
    const p = world.pucks[0];
    p.x = 320;
    p.y = CENTER_Y;
    world.mallets[0].x = 240;
    world.mallets[0].y = CENTER_Y;
    world.mallets[0].targetX = 420;
    world.mallets[0].targetY = CENTER_Y;

    let struck = false;
    for (let i = 0; i < 12; i += 1) {
      const evs = stepAirHockeyPhysics(world, 1 / 60, 'classic');
      if (evs.some((e) => e.type === 'malletHit')) struck = true;
    }
    expect(struck).toBe(true);
    expect(p.vx).toBeGreaterThan(500);
    expect(Math.hypot(p.vx, p.vy)).toBeLessThanOrEqual(MAX_PUCK_SPEED + 1);
  });

  it('bounces cleanly off top/bottom rails and rounded corners without getting stuck', () => {
    const world = createArenaWorld(null);
    // Keep mallets clear of the corner rally path
    world.mallets[0].y = TABLE_H - 90;
    world.mallets[0].targetY = TABLE_H - 90;
    const p = world.pucks[0];
    p.x = 160;
    p.y = 90;
    p.vx = -520;
    p.vy = -420;

    let railHits = 0;
    for (let i = 0; i < 30; i += 1) {
      const evs = stepAirHockeyPhysics(world, 1 / 60, 'classic');
      railHits += evs.filter((e) => e.type === 'railHit').length;
    }
    expect(railHits).toBeGreaterThanOrEqual(1);
    expect(p.x).toBeGreaterThanOrEqual(p.radius - 1);
    expect(p.y).toBeGreaterThanOrEqual(p.radius - 1);
    expect(p.y).toBeLessThanOrEqual(TABLE_H - p.radius + 1);
  });

  it('detects goals cleanly and lets Goal Shield block the first incoming goal shot', () => {
    // 1. Unshielded shot into right goal -> Player 1 scores!
    const world = createArenaWorld(null);
    world.pucks[0].x = TABLE_W - 60;
    world.pucks[0].y = CENTER_Y;
    world.pucks[0].vx = 950;
    world.pucks[0].vy = 0;

    let scorer: number | null = null;
    for (let i = 0; i < 15; i += 1) {
      const evs = stepAirHockeyPhysics(world, 1 / 60, 'classic');
      const g = evs.find((e) => e.type === 'goal');
      if (g && g.type === 'goal') {
        scorer = g.scorer;
        break;
      }
    }
    expect(scorer).toBe(1);

    // 2. Shielded right goal blocks the shot and consumes 1 shield charge!
    const shielded = createArenaWorld(null);
    shielded.mallets[1].y = 110;
    shielded.mallets[1].targetY = 110;
    shielded.mallets[1].shieldHits = 1;
    shielded.pucks[0].x = TABLE_W - 60;
    shielded.pucks[0].y = CENTER_Y;
    shielded.pucks[0].vx = 950;
    shielded.pucks[0].vy = 0;

    let blocked = false;
    let scored = false;
    for (let i = 0; i < 15; i += 1) {
      const evs = stepAirHockeyPhysics(shielded, 1 / 60, 'arcade');
      if (evs.some((e) => e.type === 'shieldBlock')) blocked = true;
      if (evs.some((e) => e.type === 'goal')) scored = true;
    }
    expect(blocked).toBe(true);
    expect(scored).toBe(false);
    expect(shielded.mallets[1].shieldHits).toBe(0);
    expect(shielded.pucks[0].vx).toBeLessThan(-300);
  });

  it('activates Multi-Puck power-up cleanly and resolves puck-to-puck collisions', () => {
    const world = createArenaWorld(null);
    world.pucks[0].x = CENTER_X - 40;
    world.pucks[0].y = CENTER_Y;
    world.pucks[0].vx = 650;
    world.pucks[0].vy = 0;
    world.pucks[0].lastTouchedBy = 1;
    world.pickups.push({
      id: 99,
      kind: 'multiPuck',
      x: CENTER_X,
      y: CENTER_Y,
      radius: 22,
      life: 8,
      maxLife: 11,
    });

    let pickedUp = false;
    for (let i = 0; i < 12; i += 1) {
      const evs = stepAirHockeyPhysics(world, 1 / 60, 'arcade');
      if (evs.some((e) => e.type === 'powerUp')) pickedUp = true;
    }
    expect(pickedUp).toBe(true);
    expect(world.pucks.length).toBe(2);
  });

  it('moves AI striker defensively and attacks pucks in its half toward Player 1 goal', () => {
    const world = createArenaWorld(2);
    const brain = createAiBrain();
    world.pucks[0].x = CENTER_X + 140;
    world.pucks[0].y = CENTER_Y - 40;
    world.pucks[0].vx = 60;
    world.pucks[0].vy = 0;

    let aiStruck = false;
    for (let i = 0; i < 65; i += 1) {
      updateAiMallet(world, brain, 'pro', 1 / 60);
      const evs = stepAirHockeyPhysics(world, 1 / 60, 'classic');
      if (evs.some((e) => e.type === 'malletHit' && e.side === 2)) {
        aiStruck = true;
        break;
      }
    }
    expect(aiStruck).toBe(true);
    expect(world.pucks[0].vx).toBeLessThan(-200);

    // Easier Rookie tier moves noticeably slower & gentler than Pro on the same threat!
    const rookieWorld = createArenaWorld(2);
    const proWorld = createArenaWorld(2);
    const rookieBrain = createAiBrain();
    const proBrain = createAiBrain();
    rookieWorld.pucks[0].x = CENTER_X + 180;
    rookieWorld.pucks[0].y = 120;
    proWorld.pucks[0].x = CENTER_X + 180;
    proWorld.pucks[0].y = 120;
    for (let i = 0; i < 18; i += 1) {
      updateAiMallet(rookieWorld, rookieBrain, 'rookie', 1 / 60);
      updateAiMallet(proWorld, proBrain, 'pro', 1 / 60);
      stepAirHockeyPhysics(rookieWorld, 1 / 60, 'classic');
      stepAirHockeyPhysics(proWorld, 1 / 60, 'classic');
    }
    const rookieMoved = Math.hypot(rookieWorld.mallets[1].x - (TABLE_W - 150), rookieWorld.mallets[1].y - CENTER_Y);
    const proMoved = Math.hypot(proWorld.mallets[1].x - (TABLE_W - 150), proWorld.mallets[1].y - CENTER_Y);
    expect(rookieMoved).toBeLessThan(proMoved * 0.65);
  });

  it('normalizes online room codes and packs clean sync snapshots', () => {
    expect(normalizeRoomCode(' k7-m9p! ')).toBe('K7M9P');
    const world = createArenaWorld(null);
    resetForFaceOff(world, 1);
    const mockMatch: MatchState = {
      mode: 'online',
      ruleset: 'classic',
      aiDifficulty: 'pro',
      targetScore: 7,
      themeId: 'neonIce',
      playerNames: ['Host', 'Guest'],
      scores: [3, 2],
      phase: 'playing',
      countdownSec: 0,
      goalPauseTimer: 0,
      lastScorer: 1,
      serveTo: 2,
      winner: null,
      rallyHits: 5,
      bestRally: 8,
      lastShotKmh: 124,
      peakShotKmh: 148,
      p1Wins: 1,
      p2Wins: 0,
      bannerText: 'Live!',
      bannerAccent: 'neutral',
    };
    const snap = packSnapshot(world, mockMatch, []);
    expect(snap.scores).toEqual([3, 2]);
    expect(snap.pucks.length).toBe(1);
    expect(snap.mallets.length).toBe(2);
  });
});
