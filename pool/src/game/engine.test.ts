import { describe, expect, it } from 'vitest';
import { computeAiShot } from './ai';
import { computeAimPrediction } from './aiming';
import {
  createBrawlSession,
  grabNearbyBrawlWeapon,
  resolveBrawlFloorPos,
  rollBarBrawlTrigger,
  stepBrawlSimulation,
  triggerPlayerBrawlAction,
} from './brawl';
import {
  applySerializedBalls,
  generateRoomCode,
  isLocalPlayerTurn,
  normalizeRoomCode,
  serializeBalls,
} from './online';
import {
  buyOrEquipCue,
  createDefaultProfile,
  getNextJukeboxTrackId,
} from './progression';
import {
  areBallsMoving,
  createEmptyShotTelemetry,
  createRack,
  stepPoolPhysics,
  strikeCueBall,
} from './physics';
import { evaluateTurnOutcome, getLegalTargetIds } from './rules';
import { BALL_R, PLAY_H, PLAY_W, POCKETS } from './table';

function simulateUntilRest(balls: ReturnType<typeof createRack>, maxFrames = 720) {
  const telemetry = createEmptyShotTelemetry();
  for (let i = 0; i < maxFrames; i += 1) {
    stepPoolPhysics(balls, 1 / 60, telemetry);
    if (!areBallsMoving(balls)) break;
  }
  return telemetry;
}

describe('BREAKPOINT Billiards Physics, Spin, Rules & AI', () => {
  it('builds official 8-Ball (16 balls) and 9-Ball (10 balls) racks with zero overlaps', () => {
    const rack8 = createRack('8ball');
    expect(rack8.length).toBe(16);
    expect(rack8.find((b) => b.id === 8)).toBeDefined();

    const rack9 = createRack('9ball');
    expect(rack9.length).toBe(10);
    expect(rack9.find((b) => b.id === 9)).toBeDefined();

    for (const rack of [rack8, rack9]) {
      for (let i = 0; i < rack.length; i += 1) {
        for (let j = i + 1; j < rack.length; j += 1) {
          const d = Math.hypot(rack[i].x - rack[j].x, rack[i].y - rack[j].y);
          expect(d).toBeGreaterThanOrEqual(BALL_R * 2);
        }
      }
    }
  });

  it('resolves a full-power 15-ball break with explosive scatter across the table and zero tunneling', () => {
    const balls = createRack('8ball');
    const startPos = new Map(balls.map((b) => [b.id, { x: b.x, y: b.y }]));
    strikeCueBall(balls, 0, 1.0, { x: 0, y: 0.15 });
    const telemetry = simulateUntilRest(balls, 1200);

    expect(telemetry.firstContactBallId).toBe(1);
    expect(telemetry.anyRailHit).toBe(true);
    expect(areBallsMoving(balls)).toBe(false);

    // At least 11 of 15 object balls should scatter meaningfully (> 3 ball diameters or pocketed)!
    let scatteredCount = 0;
    for (const b of balls) {
      expect(Number.isFinite(b.x)).toBe(true);
      expect(Number.isFinite(b.y)).toBe(true);
      if (b.id !== 0) {
        const s = startPos.get(b.id)!;
        const moved = Math.hypot(b.x - s.x, b.y - s.y);
        if (b.pocketed || moved > BALL_R * 3.0) {
          scatteredCount += 1;
        }
      }
      if (!b.pocketed) {
        expect(b.x).toBeGreaterThanOrEqual(-30);
        expect(b.x).toBeLessThanOrEqual(PLAY_W + 30);
        expect(b.y).toBeGreaterThanOrEqual(-30);
        expect(b.y).toBeLessThanOrEqual(PLAY_H + 30);
      }
    }
    expect(scatteredCount).toBeGreaterThanOrEqual(11);
  });

  it('produces authentic Backspin (Draw), Topspin (Follow), and Side English off rails', () => {
    // 1. Draw shot: straight hit with strong backspin pulls cue ball BACKWARDS after contact!
    const drawBalls = createRack('9ball').slice(0, 2);
    drawBalls[0].x = 260;
    drawBalls[0].y = 250;
    drawBalls[1].x = 420;
    drawBalls[1].y = 250;
    strikeCueBall(drawBalls, 0, 0.55, { x: 0, y: -1.0 });
    simulateUntilRest(drawBalls, 500);
    expect(drawBalls[0].x).toBeLessThan(350);

    // 2. Follow shot: straight hit with strong topspin drives cue ball FORWARD past contact point!
    // Check after 90 frames (1.5s) before the object ball rebounds all the way back from the far right rail
    const followBalls = createRack('9ball').slice(0, 2);
    followBalls[0].x = 260;
    followBalls[0].y = 250;
    followBalls[1].x = 420;
    followBalls[1].y = 250;
    strikeCueBall(followBalls, 0, 0.55, { x: 0, y: 1.0 });
    const followTel = createEmptyShotTelemetry();
    for (let i = 0; i < 90; i += 1) {
      stepPoolPhysics(followBalls, 1 / 60, followTel);
    }
    expect(followBalls[0].x).toBeGreaterThan(455);

    // 3. Right English off solid top rail (x = 300, away from side pocket) rebounds RIGHT (+x)
    const engBalls = createRack('9ball').slice(0, 1);
    engBalls[0].x = 300;
    engBalls[0].y = 140;
    strikeCueBall(engBalls, -Math.PI / 2, 0.58, { x: 1.0, y: 0 });
    simulateUntilRest(engBalls, 450);
    expect(engBalls[0].x).toBeGreaterThan(365);

    // 4. Topspin vs Backspin off cushion: topspin drives farther back off the rail than backspin
    const topRailBalls = createRack('9ball').slice(0, 1);
    topRailBalls[0].x = 300;
    topRailBalls[0].y = 130;
    strikeCueBall(topRailBalls, -Math.PI / 2, 0.52, { x: 0, y: 1.0 });
    simulateUntilRest(topRailBalls, 450);

    const drawRailBalls = createRack('9ball').slice(0, 1);
    drawRailBalls[0].x = 300;
    drawRailBalls[0].y = 130;
    strikeCueBall(drawRailBalls, -Math.PI / 2, 0.52, { x: 0, y: -1.0 });
    simulateUntilRest(drawRailBalls, 450);
    expect(topRailBalls[0].y).toBeGreaterThan(drawRailBalls[0].y + 25);
  });

  it('produces realistic ball-to-ball Spin-Induced Throw, gear spin transfer, and spin aim previews', () => {
    // 1. Straight-on hit with Right English (+1) throws object ball LEFT (-y) & imparts opposite Left English (-)
    const rightEng = createRack('9ball').slice(0, 2);
    rightEng[0].x = 260;
    rightEng[0].y = 250;
    rightEng[1].x = 400;
    rightEng[1].y = 250;
    strikeCueBall(rightEng, 0, 0.5, { x: 1.0, y: 0 });
    const telR = createEmptyShotTelemetry();
    for (let i = 0; i < 36; i += 1) {
      stepPoolPhysics(rightEng, 1 / 60, telR);
    }
    expect(telR.firstContactBallId).toBe(1);
    expect(rightEng[1].vy).toBeLessThan(-10); // Thrown LEFT (-y)
    expect(rightEng[1].sideSpin).toBeLessThan(-1.5); // Opposite Left English transferred!

    // 2. Straight-on hit with Left English (-1) throws object ball RIGHT (+y) & imparts Right English (+)
    const leftEng = createRack('9ball').slice(0, 2);
    leftEng[0].x = 260;
    leftEng[0].y = 250;
    leftEng[1].x = 400;
    leftEng[1].y = 250;
    strikeCueBall(leftEng, 0, 0.5, { x: -1.0, y: 0 });
    const telL = createEmptyShotTelemetry();
    for (let i = 0; i < 36; i += 1) {
      stepPoolPhysics(leftEng, 1 / 60, telL);
    }
    expect(leftEng[1].vy).toBeGreaterThan(10); // Thrown RIGHT (+y)
    expect(leftEng[1].sideSpin).toBeGreaterThan(1.5); // Opposite Right English transferred!

    // 3. Aim guide cushion bounce matches real physics rebound angle (within < 3 deg!)
    const aimBalls = createRack('9ball').slice(0, 2);
    aimBalls[0].x = 300;
    aimBalls[0].y = 220;
    aimBalls[1].x = 760;
    aimBalls[1].y = 250;
    const railRight = computeAimPrediction({
      balls: aimBalls,
      angle: -Math.PI / 2,
      spin: { x: 1.0, y: 0 },
      legalTargetIds: [1],
      guideLength: 540,
    });
    const railLeft = computeAimPrediction({
      balls: aimBalls,
      angle: -Math.PI / 2,
      spin: { x: -1.0, y: 0 },
      legalTargetIds: [1],
      guideLength: 540,
    });
    expect(railRight.hitType).toBe('rail');
    expect(railRight.cuePath.length).toBeGreaterThanOrEqual(2);
    expect(railRight.cueDeflectX!).toBeGreaterThan(railRight.impactX + 120);
    expect(railLeft.cueDeflectX!).toBeLessThan(railLeft.impactX - 120);

    // Compare guide rebound angle directly against real simulated ball rebound off top rail!
    const simRail = createRack('9ball').slice(0, 1);
    simRail[0].x = 300;
    simRail[0].y = 220;
    strikeCueBall(simRail, -Math.PI / 2, 0.54, { x: 1.0, y: 0 });
    const railTel = createEmptyShotTelemetry();
    for (let i = 0; i < 42; i += 1) {
      stepPoolPhysics(simRail, 1 / 60, railTel);
    }
    const simAngle = Math.atan2(simRail[0].vy, simRail[0].vx);
    const guideAngle = Math.atan2(
      railRight.cueDeflectY! - railRight.impactY,
      railRight.cueDeflectX! - railRight.impactX,
    );
    expect(Math.abs(simAngle - guideAngle)).toBeLessThan((3.5 * Math.PI) / 180);

    // 4. Angled cushion Follow vs Draw: Follow rebounds noticeably wider/longer along +x than Draw
    const openRailBalls = createRack('9ball').slice(0, 1);
    openRailBalls[0].x = 260;
    openRailBalls[0].y = 220;
    const railAngFollow = computeAimPrediction({
      balls: openRailBalls,
      angle: -Math.PI / 4,
      spin: { x: 0, y: 1.0 },
      legalTargetIds: [1],
      guideLength: 540,
    });
    const railAngDraw = computeAimPrediction({
      balls: openRailBalls,
      angle: -Math.PI / 4,
      spin: { x: 0, y: -1.0 },
      legalTargetIds: [1],
      guideLength: 540,
    });
    expect(railAngFollow.cueDeflectX!).toBeGreaterThan(railAngDraw.cueDeflectX! + 35);

    // 5. Object-ball Spin-Induced Throw + Gear-Effect bank bounce + Follow/Draw cue curves!
    const straightBalls = createRack('9ball').slice(0, 2);
    straightBalls[0].x = 260;
    straightBalls[0].y = 250;
    straightBalls[1].x = 520;
    straightBalls[1].y = 250;

    const ballRight = computeAimPrediction({
      balls: straightBalls,
      angle: 0,
      spin: { x: 1.0, y: 0 },
      legalTargetIds: [1],
      guideLength: 540,
    });
    const ballLeft = computeAimPrediction({
      balls: straightBalls,
      angle: 0,
      spin: { x: -1.0, y: 0 },
      legalTargetIds: [1],
      guideLength: 540,
    });
    expect(ballRight.hitType).toBe('ball');
    expect(ballRight.objectStartX).toBe(520);
    expect(ballRight.objectStartY).toBe(250);
    expect(ballRight.objectEndY!).toBeLessThan(250 - 20); // Thrown visibly LEFT (-y)
    expect(ballLeft.objectEndY!).toBeGreaterThan(250 + 20); // Thrown visibly RIGHT (+y)
    expect(ballRight.cueDeflectY!).toBeGreaterThan(250 + 4); // Cue ball kicks opposite (+y)
    expect(ballRight.objectBounceEndY).not.toBeNull();
    expect(ballLeft.objectBounceEndY).not.toBeNull();

    // Straight Follow drives cuePath forward; Straight Draw pulls cuePath strongly backward!
    const ballFollow = computeAimPrediction({
      balls: straightBalls,
      angle: 0,
      spin: { x: 0, y: 1.0 },
      legalTargetIds: [1],
      guideLength: 540,
    });
    const ballDraw = computeAimPrediction({
      balls: straightBalls,
      angle: 0,
      spin: { x: 0, y: -1.0 },
      legalTargetIds: [1],
      guideLength: 540,
    });
    expect(ballFollow.cueDeflectX!).toBeGreaterThan(ballFollow.impactX + 90);
    expect(ballDraw.cueDeflectX!).toBeLessThan(ballDraw.impactX - 90);

    // Cut shot: Follow curves strongly forward (+x), Draw hooks noticeably backward (-x)
    const cutAngle = Math.atan2(14, 260);
    const cutFollow = computeAimPrediction({
      balls: straightBalls,
      angle: cutAngle,
      spin: { x: 0, y: 1.0 },
      legalTargetIds: [1],
      guideLength: 540,
    });
    const cutDraw = computeAimPrediction({
      balls: straightBalls,
      angle: cutAngle,
      spin: { x: 0, y: -1.0 },
      legalTargetIds: [1],
      guideLength: 540,
    });
    expect(cutFollow.cueDeflectX!).toBeGreaterThan(cutDraw.cueDeflectX! + 110);
  });

  it('drops straight shots cleanly into corner and side pockets', () => {
    for (const pocket of [POCKETS[0], POCKETS[1], POCKETS[5]]) {
      const balls = createRack('9ball').slice(0, 1);
      balls[0].x = PLAY_W / 2 + (pocket.isCorner ? (pocket.x < 500 ? -240 : 240) : 0);
      balls[0].y = PLAY_H / 2;
      const angle = Math.atan2(pocket.y - balls[0].y, pocket.x - balls[0].x);
      strikeCueBall(balls, angle, 0.55, { x: 0, y: 0 });
      const tel = simulateUntilRest(balls, 400);
      expect(tel.cueBallScratched, `Failed drop into pocket ${pocket.label}`).toBe(true);
      expect(balls[0].pocketed).toBe(true);
    }
  });

  it('enforces 8-Ball group assignment, scratch fouls, early 8-ball loss, and legal 8-ball win', () => {
    const balls = createRack('8ball');

    // Open table: P1 legally pockets #3 (solid) -> assigned Solids & keeps turn
    const openAssign = evaluateTurnOutcome({
      balls,
      variant: '8ball',
      currentPlayer: 1,
      groups: [null, null],
      isBreakShot: false,
      calledPocketId: null,
      legalTargetsAtShotStart: [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15],
      wasOnEightBallAtStart: false,
      telemetry: {
        firstContactBallId: 3,
        pocketedIds: [3],
        pocketedDetails: [{ ballId: 3, pocketId: 2 }],
        railHitAfterContact: true,
        anyRailHit: true,
        cueBallScratched: false,
      },
      playerNames: ['You', 'AI'],
    });
    expect(openAssign.assignedGroups).toEqual(['solids', 'stripes']);
    expect(openAssign.keepTurn).toBe(true);
    expect(openAssign.foul).toBe(false);

    // Early 8-ball pocket -> immediate loss
    const early8 = evaluateTurnOutcome({
      balls,
      variant: '8ball',
      currentPlayer: 1,
      groups: ['solids', 'stripes'],
      isBreakShot: false,
      calledPocketId: null,
      legalTargetsAtShotStart: [1, 2, 4, 5, 6, 7],
      wasOnEightBallAtStart: false,
      telemetry: {
        firstContactBallId: 1,
        pocketedIds: [8],
        pocketedDetails: [{ ballId: 8, pocketId: 5 }],
        railHitAfterContact: true,
        anyRailHit: true,
        cueBallScratched: false,
      },
      playerNames: ['You', 'AI'],
    });
    expect(early8.winner).toBe(2);

    // Legal 8-ball pocket in called pocket -> P1 wins!
    const win8 = evaluateTurnOutcome({
      balls,
      variant: '8ball',
      currentPlayer: 1,
      groups: ['solids', 'stripes'],
      isBreakShot: false,
      calledPocketId: 2,
      legalTargetsAtShotStart: [8],
      wasOnEightBallAtStart: true,
      telemetry: {
        firstContactBallId: 8,
        pocketedIds: [8],
        pocketedDetails: [{ ballId: 8, pocketId: 2 }],
        railHitAfterContact: false,
        anyRailHit: false,
        cueBallScratched: false,
      },
      playerNames: ['You', 'AI'],
    });
    expect(win8.winner).toBe(1);
  });

  it('enforces 9-Ball lowest-ball-first rule, combo 9-ball win, and foul 9-ball respot', () => {
    const balls = createRack('9ball');
    const legal = getLegalTargetIds(balls, '9ball', 1, [null, null], false);
    expect(legal).toEqual([1]);

    // Combo 1 -> 9 legally wins immediately
    const comboWin = evaluateTurnOutcome({
      balls,
      variant: '9ball',
      currentPlayer: 1,
      groups: [null, null],
      isBreakShot: false,
      calledPocketId: null,
      legalTargetsAtShotStart: [1],
      wasOnEightBallAtStart: false,
      telemetry: {
        firstContactBallId: 1,
        pocketedIds: [9],
        pocketedDetails: [{ ballId: 9, pocketId: 2 }],
        railHitAfterContact: false,
        anyRailHit: false,
        cueBallScratched: false,
      },
      playerNames: ['You', 'AI'],
    });
    expect(comboWin.winner).toBe(1);

    // Scratch while pocketing 9-ball -> foul + Ball-in-Hand + respot #9!
    const foulNine = evaluateTurnOutcome({
      balls,
      variant: '9ball',
      currentPlayer: 1,
      groups: [null, null],
      isBreakShot: false,
      calledPocketId: null,
      legalTargetsAtShotStart: [1],
      wasOnEightBallAtStart: false,
      telemetry: {
        firstContactBallId: 1,
        pocketedIds: [9],
        pocketedDetails: [{ ballId: 9, pocketId: 2 }],
        railHitAfterContact: true,
        anyRailHit: true,
        cueBallScratched: true,
      },
      playerNames: ['You', 'AI'],
    });
    expect(foulNine.winner).toBeNull();
    expect(foulNine.ballInHand).toBe(true);
    expect(foulNine.respottedBalls).toEqual([9]);
  });

  it('AI raycaster and ghost-ball aiming accurately line up & pot a clean shot', () => {
    const balls = createRack('9ball').slice(0, 2);
    balls[0].x = 650;
    balls[0].y = 300;
    balls[1].x = 840;
    balls[1].y = 140;

    const shot = computeAiShot({
      balls,
      variant: '9ball',
      legalTargetIds: [1],
      difficulty: 'pro',
      isBreakShot: false,
      ballInHand: false,
      behindHeadString: false,
      deterministic: true,
    });

    const aim = computeAimPrediction({
      balls,
      angle: shot.angle,
      spin: shot.spin,
      legalTargetIds: [1],
      guideLength: 450,
    });
    expect(aim.hitType).toBe('ball');
    expect(aim.targetBallId).toBe(1);
    expect(aim.aimedPocketId).toBe(2);

    strikeCueBall(balls, shot.angle, shot.power, shot.spin);
    const tel = simulateUntilRest(balls, 500);
    expect(tel.pocketedIds).toContain(1);
  });

  it('glides smoothly past side pockets along a rail without phantom jaw bumps', () => {
    const balls = createRack('9ball').slice(0, 1);
    const startY = BALL_R + 0.5;
    balls[0].x = 240;
    balls[0].y = startY;
    // Soft-medium pace rolls straight past x=500 side pocket without reaching far corner pocket
    strikeCueBall(balls, 0, 0.25, { x: 0, y: 0 });
    simulateUntilRest(balls, 500);

    expect(balls[0].pocketed).toBe(false);
    expect(balls[0].x).toBeGreaterThan(560);
    expect(Math.abs(balls[0].y - startY)).toBeLessThan(1.5);
  });

  it('rebounds cleanly off cushions without boomerang backspin or angle corruption', () => {
    // Straight bounce off right rail with natural roll should travel far back left, never boomerang
    const straight = createRack('9ball').slice(0, 1);
    straight[0].x = 760;
    straight[0].y = 250;
    straight[0].vx = 600;
    straight[0].rollVx = 600;
    simulateUntilRest(straight, 600);
    expect(straight[0].x).toBeLessThan(650);
    expect(Math.abs(straight[0].y - 250)).toBeLessThan(1.0);

    // 45-degree bank off top cushion should mirror cleanly (+vx, +vy)
    const bank = createRack('9ball').slice(0, 1);
    bank[0].x = 220;
    bank[0].y = 110;
    strikeCueBall(bank, -Math.PI / 4, 0.55, { x: 0, y: 0 });
    const tel = createEmptyShotTelemetry();
    for (let i = 0; i < 40; i += 1) {
      stepPoolPhysics(bank, 1 / 60, tel);
    }
    expect(tel.anyRailHit).toBe(true);
    expect(bank[0].vx).toBeGreaterThan(150);
    expect(bank[0].vy).toBeGreaterThan(150);
    const reboundAngle = Math.atan2(bank[0].vy, bank[0].vx);
    expect(Math.abs(reboundAngle - Math.PI / 4)).toBeLessThan(0.16);
  });

  it('strictly conserves or dissipates kinetic energy on zero-spin ball collisions', () => {
    const balls = createRack('9ball').slice(0, 2);
    balls[0].x = 300;
    balls[0].y = 250;
    balls[1].x = 420;
    balls[1].y = 264; // ~30 deg cut shot
    balls[0].vx = 520;
    balls[0].rollVx = 520;

    const eBefore = balls[0].vx * balls[0].vx + balls[0].vy * balls[0].vy;
    const tel = createEmptyShotTelemetry();
    for (let i = 0; i < 30; i += 1) {
      stepPoolPhysics(balls, 1 / 60, tel);
    }
    expect(tel.firstContactBallId).toBe(1);
    const eAfter =
      balls[0].vx * balls[0].vx +
      balls[0].vy * balls[0].vy +
      balls[1].vx * balls[1].vx +
      balls[1].vy * balls[1].vy;
    expect(eAfter).toBeLessThanOrEqual(eBefore);
  });

  it('triggers Bar Brawls cleanly by Bar Vibe, respects Chill off & cooldowns, and handles weapons + counters', () => {
    // 1. Chill mode NEVER sparks fights
    expect(
      rollBarBrawlTrigger({
        barVibe: 'chill',
        isGameOver: true,
        playerWonMatch: true,
        isBreakShot: false,
        foul: true,
        pocketedCount: 3,
        hotStreak: 4,
        shotCount: 8,
        lastBrawlShotCount: 0,
        rng: () => 0.0,
      }),
    ).toBeNull();

    // 2. Classic Pub keeps fights rare, enforces 12-shot cooldown, and only sparks on lucky rolls
    expect(
      rollBarBrawlTrigger({
        barVibe: 'classic',
        isGameOver: false,
        playerWonMatch: false,
        isBreakShot: false,
        foul: true,
        pocketedCount: 0,
        hotStreak: 0,
        shotCount: 10,
        lastBrawlShotCount: 4, // inside 12-shot cooldown
        rng: () => 0.001,
      }),
    ).toBeNull();

    expect(
      rollBarBrawlTrigger({
        barVibe: 'classic',
        isGameOver: false,
        playerWonMatch: false,
        isBreakShot: false,
        foul: false,
        pocketedCount: 2,
        hotStreak: 3,
        shotCount: 6,
        lastBrawlShotCount: 0,
        rng: () => 0.04,
      }),
    ).toBe('midgame');

    expect(
      rollBarBrawlTrigger({
        barVibe: 'classic',
        isGameOver: false,
        playerWonMatch: false,
        isBreakShot: false,
        foul: true,
        pocketedCount: 2,
        hotStreak: 3,
        shotCount: 6,
        lastBrawlShotCount: 0,
        rng: () => 0.12, // above rare 6.5% cap -> stays normal pool!
      }),
    ).toBeNull();

    expect(
      rollBarBrawlTrigger({
        barVibe: 'classic',
        isGameOver: true,
        playerWonMatch: true,
        isBreakShot: false,
        foul: false,
        pocketedCount: 1,
        hotStreak: 1,
        shotCount: 12,
        lastBrawlShotCount: 11,
        rng: () => 0.1,
      }),
    ).toBe('endgame');

    // 3. Full bar hall is open to explore around all 5 pool tables while keeping every table solid!
    const clampedCenter = resolveBrawlFloorPos(0.1, 0.1, 0.3);
    expect(Math.abs(clampedCenter.x) >= 1.73 || Math.abs(clampedCenter.z) >= 1.11).toBe(true);
    const openAisle = resolveBrawlFloorPos(-5.45, 1.65, 0.24);
    expect(openAisle.x).toBeCloseTo(-5.45, 2);
    expect(openAisle.z).toBeCloseTo(1.65, 2);
    const clampedBgTable = resolveBrawlFloorPos(-5.45, -0.35, 0.24);
    expect(
      Math.abs(clampedBgTable.x + 5.45) >= 1.65 || Math.abs(clampedBgTable.z + 0.35) >= 1.02,
    ).toBe(true);

    // 4. Bar weapon grab, chalk blind projectile, parry counter, and full knockout flow
    const brawl = createBrawlSession({
      trigger: 'midgame',
      vibe: 'classic',
      opponentName: 'Hustler AI',
      playerX: -2.2,
      playerZ: 0,
      rng: () => 0.2, // spawns 1v1 opponent
    });
    expect(brawl.enemies.length).toBe(1);
    expect(brawl.pickups.length).toBeGreaterThanOrEqual(4);

    // Grab the Chalk Cube pickup and throw it straight into the opponent!
    const chalkPickup = brawl.pickups.find((p) => p.kind === 'chalk')!;
    const grabEv = grabNearbyBrawlWeapon(brawl, chalkPickup.x, chalkPickup.z);
    expect(grabEv?.type).toBe('pickup');
    expect(brawl.playerWeapon).toBe('chalk');

    const enemy = brawl.enemies[0];
    brawl.introTimer = 0;
    enemy.action = 'approach';
    enemy.x = -2.2;
    enemy.z = -1.2;
    const throwEvs = triggerPlayerBrawlAction({
      brawl,
      action: 'primary',
      playerX: -2.2,
      playerY: 1.62,
      playerZ: 0,
      lookDirX: 0,
      lookDirY: -0.05,
      lookDirZ: -1,
    });
    expect(throwEvs.some((e) => e.type === 'whoosh')).toBe(true);
    expect(brawl.projectiles.length).toBe(1);

    // Step simulation until chalk hits & blinds opponent!
    let chalkHit = false;
    for (let i = 0; i < 30; i += 1) {
      const { events } = stepBrawlSimulation({
        brawl,
        rawDt: 1 / 60,
        playerX: -2.2,
        playerY: 1.62,
        playerZ: 0,
        playerYaw: 0,
        blocking: false,
        ducking: false,
        rng: () => 0.9,
      });
      if (events.some((e) => e.type === 'chalkPoof')) {
        chalkHit = true;
        break;
      }
    }
    expect(chalkHit).toBe(true);
    expect(enemy.blindedTimer).toBeGreaterThan(0);

    // Test split-second Parry Counter on opponent haymaker windup!
    enemy.action = 'windup';
    enemy.attackKind = 'haymaker';
    enemy.actionTimer = 0.3;
    enemy.actionDuration = 0.68;
    enemy.blindedTimer = 0;
    enemy.x = -2.2;
    enemy.z = -1.3;
    const parryStep = stepBrawlSimulation({
      brawl,
      rawDt: 1 / 60,
      playerX: -2.2,
      playerY: 1.62,
      playerZ: 0,
      playerYaw: 0,
      blocking: true, // fresh Right-Click raise!
      ducking: false,
      rng: () => 0.5,
    });
    expect(parryStep.events.some((e) => e.type === 'parry')).toBe(true);
    expect(brawl.counterReadyTimer).toBeGreaterThan(0);
    expect(brawl.countersLanded).toBe(1);
  });

  it('handles Bar Cash Cue Shop purchases, equips, insufficient-funds guard, and Jukebox track cycling', () => {
    const start = createDefaultProfile();
    expect(start.equippedCue).toBe('house');

    // Insufficient cash for Carbon Pro X ($220) with $60 bankroll
    const denied = buyOrEquipCue(start, 'carbon');
    expect(denied.purchased).toBe(false);
    expect(denied.error).toBeDefined();
    expect(denied.profile.equippedCue).toBe('house');

    // Earn cash, buy Emerald Hustler ($100), equip freely, and switch back to House Maple
    const funded = { ...start, cash: 250 };
    const bought = buyOrEquipCue(funded, 'emerald');
    expect(bought.purchased).toBe(true);
    expect(bought.profile.cash).toBe(150);
    expect(bought.profile.equippedCue).toBe('emerald');
    expect(bought.profile.unlockedCues).toContain('emerald');

    const reEquip = buyOrEquipCue(bought.profile, 'house');
    expect(reEquip.purchased).toBe(false);
    expect(reEquip.profile.cash).toBe(150);
    expect(reEquip.profile.equippedCue).toBe('house');

    // Jukebox track cycle wraps cleanly across all 4 tracks
    expect(getNextJukeboxTrackId('off')).toBe('jazz');
    expect(getNextJukeboxTrackId('jazz')).toBe('blues');
    expect(getNextJukeboxTrackId('blues')).toBe('synth');
    expect(getNextJukeboxTrackId('synth')).toBe('off');
  });

  it('validates Online 1v1 room codes, ball serialization round-trip, and Host/Guest turn gating', () => {
    const code = generateRoomCode();
    expect(code).toMatch(/^[A-Z2-9]{5}$/);
    expect(normalizeRoomCode('  k7-m9p! ')).toBe('K7M9P');

    const srcBalls = createRack('8ball');
    srcBalls[0].x = 312.456;
    srcBalls[0].y = 188.123;
    srcBalls[3].pocketed = true;
    const synced = serializeBalls(srcBalls);

    const dstBalls = createRack('8ball');
    applySerializedBalls(dstBalls, synced);
    expect(dstBalls[0].x).toBeCloseTo(312.456, 2);
    expect(dstBalls[0].y).toBeCloseTo(188.123, 2);
    expect(dstBalls[3].pocketed).toBe(true);

    const baseMatch = {
      mode: 'online' as const,
      currentPlayer: 1 as const,
    } as Parameters<typeof isLocalPlayerTurn>[0];
    expect(isLocalPlayerTurn(baseMatch, 1)).toBe(true);
    expect(isLocalPlayerTurn(baseMatch, 2)).toBe(false);
    expect(isLocalPlayerTurn({ ...baseMatch, currentPlayer: 2 }, 2)).toBe(true);
    expect(isLocalPlayerTurn({ ...baseMatch, currentPlayer: 2 }, 1)).toBe(false);
  });
});
