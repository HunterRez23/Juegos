import { describe, expect, it } from 'vitest';
import { computeAiPutt } from './ai';
import { getWorldCourse, WORLD_ORDER } from './courses';
import { normalizeRoomCode } from './online';
import {
  computeGolfAimPreview,
  createBallAtTee,
  CUP_DEPTH,
  isBallRolling,
  sampleDeck,
  stepGolfPhysics,
  strikeGolfBall,
} from './physics';
import { buyOrEquipSkin, defaultProfile, getHoleScoreCallout } from './progression';

describe('FAIRWAY 3D Mini Golf — Courses, Physics, AI, Pro Shop & Online', () => {
  it('validates all 4 worlds × 9 holes (36 holes): tees, cups, portals & pars are valid', () => {
    let totalHoles = 0;
    for (const worldId of WORLD_ORDER) {
      const course = getWorldCourse(worldId);
      expect(course.length).toBe(9);
      for (const hole of course) {
        totalHoles += 1;
        expect(hole.par).toBeGreaterThanOrEqual(2);
        expect(hole.par).toBeLessThanOrEqual(5);

        const teeDeck = sampleDeck(hole, hole.tee.x, hole.tee.z);
        expect(teeDeck.onDeck, `${worldId} #${hole.index + 1} tee off deck`).toBe(true);

        const cupDeck = sampleDeck(hole, hole.cup.x, hole.cup.z);
        expect(cupDeck.onDeck, `${worldId} #${hole.index + 1} cup off deck`).toBe(true);

        for (const p of hole.portals) {
          expect(sampleDeck(hole, p.ax, p.az).onDeck, `${p.id} portal A off deck`).toBe(true);
          expect(sampleDeck(hole, p.bx, p.bz).onDeck, `${p.id} portal B off deck`).toBe(true);
        }
      }
    }
    expect(totalHoles).toBe(36);
  });

  it('captures a clean putt with true 3D cup drop/bounces, lip-outs, and slope gravity', () => {
    const hole1 = getWorldCourse('meadows')[0];
    const ball = createBallAtTee(hole1);
    // Position straight in front of cup on Hole 1
    ball.x = hole1.cup.x;
    ball.z = hole1.cup.z + 1.8;
    strikeGolfBall(ball, -Math.PI / 2, 0.42);

    let sank = false;
    let cupBounces = 0;
    for (let i = 0; i < 240; i += 1) {
      const evs = stepGolfPhysics(hole1, ball, 1 / 60, i / 60);
      if (evs.some((e) => e.type === 'cup')) sank = true;
      if (evs.some((e) => e.type === 'cupBounce')) cupBounces += 1;
      if (!isBallRolling(ball)) break;
    }
    expect(sank).toBe(true);
    expect(ball.inCup).toBe(true);
    expect(cupBounces).toBeGreaterThanOrEqual(1);
    // Ball physically dropped all the way to the recessed cup bottom floor and settled!
    const cupDeck = sampleDeck(hole1, hole1.cup.x, hole1.cup.z);
    expect(ball.y).toBeCloseTo(cupDeck.y - CUP_DEPTH, 2);
    expect(isBallRolling(ball)).toBe(false);

    // Realistic cup: a blazing 100% power rocket skips/hops right past the cup instead of snapping in
    const fastBall = createBallAtTee(hole1);
    fastBall.x = hole1.cup.x;
    fastBall.z = hole1.cup.z + 1.2;
    strikeGolfBall(fastBall, -Math.PI / 2, 1.0);
    for (let i = 0; i < 10; i += 1) {
      stepGolfPhysics(hole1, fastBall, 1 / 60, i / 60);
    }
    expect(fastBall.inCup).toBe(false);
    expect(fastBall.z).toBeLessThan(hole1.cup.z - 0.35);

    // Authentic 3D lip-out: firm off-center putt curves off the rim and kicks out laterally!
    const lipBall = createBallAtTee(hole1);
    lipBall.x = hole1.cup.x + 0.14;
    lipBall.z = hole1.cup.z + 0.45;
    lipBall.vx = 0;
    lipBall.vz = -3.2;
    for (let i = 0; i < 60; i += 1) {
      stepGolfPhysics(hole1, lipBall, 1 / 60, i / 60);
    }
    expect(lipBall.inCup).toBe(false);
    expect(lipBall.x).toBeLessThan(hole1.cup.x); // Curled around the rim across the cup!

    // Near-miss clearly outside the 0.225m cup rim rolls straight past with zero magnetic pull!
    const missBall = createBallAtTee(hole1);
    missBall.x = hole1.cup.x + 0.28;
    missBall.z = hole1.cup.z + 1.2;
    strikeGolfBall(missBall, -Math.PI / 2, 0.35);
    for (let i = 0; i < 90; i += 1) {
      stepGolfPhysics(hole1, missBall, 1 / 60, i / 60);
    }
    expect(missBall.inCup).toBe(false);
    expect(missBall.x).toBeCloseTo(hole1.cup.x + 0.28, 3);

    // Slope gravity test on Meadows Hole 4 (Emerald Ridge uphill ramp!)
    const ridge = getWorldCourse('meadows')[3];
    const slopeBall = createBallAtTee(ridge);
    slopeBall.x = 0;
    slopeBall.z = 1.4; // Middle of uphill ramp rising toward -Z!
    slopeBall.vx = 0;
    slopeBall.vz = 0;
    for (let i = 0; i < 40; i += 1) {
      stepGolfPhysics(ridge, slopeBall, 1 / 60, i / 60);
    }
    // Gravity rolls ball back downhill toward +Z!
    expect(slopeBall.z).toBeGreaterThan(1.7);
  });

  it('warps cleanly through portal pairs with cooldown and resets on water hazards', () => {
    // 1. Portal test on Meadows Hole 8 (Fairy Ring Warp)
    const portalHole = getWorldCourse('meadows')[7];
    const p = portalHole.portals[0];
    const ball = createBallAtTee(portalHole);
    ball.x = p.ax;
    ball.z = p.az + 0.9;
    strikeGolfBall(ball, -Math.PI / 2, 0.45);

    let warped = false;
    for (let i = 0; i < 45; i += 1) {
      const evs = stepGolfPhysics(portalHole, ball, 1 / 60, i / 60);
      if (evs.some((e) => e.type === 'portal')) {
        warped = true;
        break;
      }
    }
    expect(warped).toBe(true);
    expect(ball.z).toBeLessThan(-2.5);
    expect(ball.portalCooldown).toBeGreaterThan(0);

    // 2. Water hazard test on Pirates Hole 1 (open-water bridge edge)
    const pier = getWorldCourse('pirates')[0];
    const wetBall = createBallAtTee(pier);
    wetBall.x = 0.5;
    wetBall.z = 0;
    strikeGolfBall(wetBall, 0, 0.55); // Shoot right off the pier into harbor water!

    let splashed = false;
    for (let i = 0; i < 90; i += 1) {
      const evs = stepGolfPhysics(pier, wetBall, 1 / 60, i / 60);
      if (evs.some((e) => e.type === 'water')) splashed = true;
    }
    expect(splashed).toBe(true);
    // Resets cleanly back to where the shot was struck (0.5, 0)
    expect(wetBall.x).toBeCloseTo(0.5, 1);
    expect(wetBall.z).toBeCloseTo(0, 1);
  });

  it('computes 1-bounce aim previews, smart AI putts, Pro Shop purchases, and room codes', () => {
    const bankHole = getWorldCourse('meadows')[1]; // L-shaped bank corner
    const ball = createBallAtTee(bankHole);
    const preview = computeGolfAimPreview(bankHole, ball, -Math.PI / 2, 0.9);
    expect(preview.length).toBeGreaterThan(3);

    const plan = computeAiPutt(bankHole, ball, 'tour', 0);
    expect(plan.power).toBeGreaterThanOrEqual(0.1);
    expect(plan.power).toBeLessThanOrEqual(1.0);

    const p0 = defaultProfile();
    const p1 = buyOrEquipSkin(p0, 'emeraldStar');
    expect(p1.ownedSkins).toContain('emeraldStar');
    expect(p1.equippedSkin).toBe('emeraldStar');
    expect(p1.coins).toBe(p0.coins - 120);

    expect(getHoleScoreCallout(1, 3).label).toBe('HOLE IN ONE!');
    expect(normalizeRoomCode(' ab-92z ')).toBe('AB92Z');
  });
});
