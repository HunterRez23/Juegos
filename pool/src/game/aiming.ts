import {
  BALL_RESTITUTION,
  CIT_MAX_RATIO,
  CIT_SLIP_COEFF,
  DRAW_SPIN_FACTOR,
  FOLLOW_SPIN_FACTOR,
  GEAR_SPIN_TRANSFER_RATIO,
  RAIL_ENGLISH_KICK_COEFF,
  RAIL_MAX_ENGLISH_RATIO,
  RAIL_RESTITUTION,
  RAIL_SIDE_SPIN_RETENTION,
  SIDE_SPIN_DECAY_RATE,
  SIDE_SPIN_STRIKE_SCALE,
  SIT_MAX_RATIO,
  SIT_SPIN_COEFF,
  SLIDE_ACCEL,
} from './physics';
import { BALL_R, PLAY_H, PLAY_W, POCKETS } from './table';
import { AimPrediction, BallState, CueSpin, Vec2 } from './types';

// Representative medium-firm shot speed (~55% power) for live aim-guide spin rollout
const REF_SHOT_SPEED = 860;
const MAX_PATH_POINTS = 14;

interface SimBall {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rollVx: number;
  rollVy: number;
  sideSpin: number;
}

/**
 * Analytic swept-circle raycast against a stationary target circle of combined radius `R`.
 * Returns exact travel distance `t >= 0` to contact, or `null` if no hit.
 */
export function rayCircleDistance(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  cx: number,
  cy: number,
  combinedRadius: number,
): number | null {
  const fx = ox - cx;
  const fy = oy - cy;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - combinedRadius * combinedRadius;
  const disc = b * b - 4 * c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  const t = (-b - sqrtD) * 0.5;
  return t >= 0 ? t : null;
}

function stepClothAndSpin(s: SimBall, dt: number): void {
  const slipX = s.vx - s.rollVx;
  const slipY = s.vy - s.rollVy;
  const slipMag = Math.hypot(slipX, slipY);

  if (slipMag > 1.5) {
    const dvMag = Math.min(SLIDE_ACCEL * dt, slipMag / 3.5);
    const nx = slipX / slipMag;
    const ny = slipY / slipMag;
    s.vx -= nx * dvMag;
    s.vy -= ny * dvMag;
    s.rollVx += nx * dvMag * 2.5;
    s.rollVy += ny * dvMag * 2.5;
  } else {
    s.rollVx = s.vx;
    s.rollVy = s.vy;
    const spd = Math.hypot(s.vx, s.vy);
    if (spd > 0.001) {
      const decel = (44 + spd * 0.165) * dt;
      const newSpd = Math.max(0, spd - decel);
      const scale = newSpd / spd;
      s.vx *= scale;
      s.vy *= scale;
      s.rollVx = s.vx;
      s.rollVy = s.vy;
    }
  }

  s.sideSpin *= Math.exp(-SIDE_SPIN_DECAY_RATE * dt);
  if (Math.abs(s.sideSpin) < 0.08) s.sideSpin = 0;
}

function applyRailBounce(s: SimBall, nx: number, ny: number): boolean {
  const vn = s.vx * nx + s.vy * ny;
  if (vn >= 0) return false;

  const tx = -ny;
  const ty = nx;
  const vt = s.vx * tx + s.vy * ty;
  const impactSpeed = -vn;
  const impactScale = Math.min(1, impactSpeed / 220);

  const rawEnglishKick = -s.sideSpin * RAIL_ENGLISH_KICK_COEFF * impactScale;
  const maxEnglishKick = Math.max(impactSpeed * RAIL_MAX_ENGLISH_RATIO, 130);
  const englishKick = Math.max(-maxEnglishKick, Math.min(maxEnglishKick, rawEnglishKick));

  const incomingRollN = s.rollVx * nx + s.rollVy * ny;
  const excessTopSpin = -(incomingRollN - vn);
  const spinReboundBias = Math.max(
    -0.16,
    Math.min(0.12, (excessTopSpin / Math.max(420, impactSpeed * 2.2)) * 0.14),
  );
  const rollVt = s.rollVx * tx + s.rollVy * ty;
  const maxRollTanKick = impactSpeed * 0.22;
  const rollTanKick = Math.max(
    -maxRollTanKick,
    Math.min(maxRollTanKick, (rollVt - vt) * 0.14),
  );

  const newVn = impactSpeed * (RAIL_RESTITUTION + spinReboundBias);
  const newVt = vt * 0.96 + englishKick + rollTanKick;

  s.vx = nx * newVn + tx * newVt;
  s.vy = ny * newVn + ty * newVt;

  const newRollVn = newVn * 0.88;
  const newRollVt = rollVt * 0.78 + newVt * 0.22;
  s.rollVx = nx * newRollVn + tx * newRollVt;
  s.rollVy = ny * newRollVn + ty * newRollVt;
  s.sideSpin *= RAIL_SIDE_SPIN_RETENTION;
  return true;
}

function advanceStraightToImpact(
  dx: number,
  dy: number,
  dist: number,
  spin: CueSpin,
): SimBall {
  const spinFactor = spin.y >= 0 ? spin.y * FOLLOW_SPIN_FACTOR : spin.y * DRAW_SPIN_FACTOR;
  const s: SimBall = {
    x: 0,
    y: 0,
    vx: dx * REF_SHOT_SPEED,
    vy: dy * REF_SHOT_SPEED,
    rollVx: dx * REF_SHOT_SPEED * spinFactor,
    rollVy: dy * REF_SHOT_SPEED * spinFactor,
    sideSpin: spin.x * Math.min(1.35, REF_SHOT_SPEED / 1200) * SIDE_SPIN_STRIKE_SCALE,
  };

  let traveled = 0;
  const dt = 0.015;
  for (let i = 0; i < 85 && traveled < dist; i += 1) {
    const spd = Math.hypot(s.vx, s.vy);
    if (spd < 40) break;
    const stepD = spd * dt;
    if (traveled + stepD >= dist) {
      const remDt = (dist - traveled) / spd;
      stepClothAndSpin(s, remDt);
      break;
    }
    stepClothAndSpin(s, dt);
    traveled += stepD;
  }
  return s;
}

function downsamplePath(pts: Vec2[], pinnedIndices: Set<number>, maxPts: number): Vec2[] {
  if (pts.length <= maxPts) return pts;
  const out: Vec2[] = [];
  const lastIdx = pts.length - 1;
  const keep = new Set<number>([0, lastIdx, ...pinnedIndices]);
  const slots = Math.max(2, maxPts - keep.size);
  for (let k = 1; k <= slots; k += 1) {
    const idx = Math.round((k / (slots + 1)) * lastIdx);
    keep.add(idx);
  }
  const sorted = Array.from(keep).sort((a, b) => a - b);
  for (const idx of sorted) {
    out.push(pts[idx]);
  }
  return out;
}

/**
 * Traces a single ball's post-contact curved path under the exact cloth friction, follow/draw,
 * and cushion-English equations from `physics.ts`, stopping cleanly at balls, pockets, or rail caps.
 */
function traceSimulatedPath(params: {
  init: SimBall;
  balls: BallState[];
  excludeBallId: number | null;
  maxDist: number;
  maxBounces: number;
}): Vec2[] {
  const { balls, excludeBallId, maxDist, maxBounces } = params;
  const s: SimBall = { ...params.init };
  const pts: Vec2[] = [{ x: s.x, y: s.y }];
  const pinned = new Set<number>();

  const dt = 0.012;
  const hitRadius = BALL_R * 2;
  let traveled = 0;
  let bounces = 0;

  for (let step = 0; step < 120 && traveled < maxDist; step += 1) {
    const prevX = s.x;
    const prevY = s.y;

    stepClothAndSpin(s, dt);

    const spd = Math.hypot(s.vx, s.vy);
    const rollSpd = Math.hypot(s.rollVx, s.rollVy);
    if (spd < 4 && rollSpd < 12) break;

    let stepDx = s.vx * dt;
    let stepDy = s.vy * dt;
    const stepLen = Math.hypot(stepDx, stepDy);
    if (stepLen < 1e-4) continue;

    // Trim last step to exact maxDist
    let hitMaxDist = false;
    if (traveled + stepLen > maxDist) {
      const ratio = (maxDist - traveled) / stepLen;
      stepDx *= ratio;
      stepDy *= ratio;
      hitMaxDist = true;
    }

    const dirX = stepDx / Math.max(1e-6, Math.hypot(stepDx, stepDy));
    const dirY = stepDy / Math.max(1e-6, Math.hypot(stepDx, stepDy));
    const actualLen = Math.hypot(stepDx, stepDy);

    // Check pocket drop along step
    let hitPocket = false;
    for (const p of POCKETS) {
      if (Math.hypot(prevX + stepDx - p.x, prevY + stepDy - p.y) < p.dropRadius * 0.92) {
        pts.push({ x: p.x, y: p.y });
        hitPocket = true;
        break;
      }
    }
    if (hitPocket) break;

    // Check collision against other balls along this step
    let ballHitT: number | null = null;
    for (const other of balls) {
      if (
        other.id === 0 ||
        other.id === excludeBallId ||
        other.pocketed ||
        other.dropping
      ) {
        continue;
      }
      const t = rayCircleDistance(prevX, prevY, dirX, dirY, other.x, other.y, hitRadius);
      if (t !== null && t <= actualLen && (ballHitT === null || t < ballHitT)) {
        ballHitT = t;
      }
    }

    // Check collision against table cushions along this step
    let wallT = actualLen + 1;
    let wallNx = 0;
    let wallNy = 0;
    if (prevX + stepDx < BALL_R && dirX < -1e-6) {
      const t = Math.max(0, (BALL_R - prevX) / dirX);
      if (t < wallT) {
        wallT = t;
        wallNx = 1;
        wallNy = 0;
      }
    } else if (prevX + stepDx > PLAY_W - BALL_R && dirX > 1e-6) {
      const t = Math.max(0, (PLAY_W - BALL_R - prevX) / dirX);
      if (t < wallT) {
        wallT = t;
        wallNx = -1;
        wallNy = 0;
      }
    }
    if (prevY + stepDy < BALL_R && dirY < -1e-6) {
      const t = Math.max(0, (BALL_R - prevY) / dirY);
      if (t < wallT - 0.1) {
        wallT = t;
        wallNx = 0;
        wallNy = 1;
      } else if (Math.abs(t - wallT) <= 0.1) {
        wallNy = 1;
      }
    } else if (prevY + stepDy > PLAY_H - BALL_R && dirY > 1e-6) {
      const t = Math.max(0, (PLAY_H - BALL_R - prevY) / dirY);
      if (t < wallT - 0.1) {
        wallT = t;
        wallNx = 0;
        wallNy = -1;
      } else if (Math.abs(t - wallT) <= 0.1) {
        wallNy = -1;
      }
    }

    if (ballHitT !== null && ballHitT <= wallT) {
      s.x = prevX + dirX * ballHitT;
      s.y = prevY + dirY * ballHitT;
      pts.push({ x: s.x, y: s.y });
      break;
    }

    if (wallT <= actualLen && (wallNx !== 0 || wallNy !== 0)) {
      const wLen = Math.hypot(wallNx, wallNy);
      const nx = wallNx / wLen;
      const ny = wallNy / wLen;
      s.x = Math.max(BALL_R, Math.min(PLAY_W - BALL_R, prevX + dirX * wallT));
      s.y = Math.max(BALL_R, Math.min(PLAY_H - BALL_R, prevY + dirY * wallT));
      pts.push({ x: s.x, y: s.y });
      pinned.add(pts.length - 1);
      traveled += wallT;

      if (bounces >= maxBounces) break;
      bounces += 1;
      if (!applyRailBounce(s, nx, ny)) break;
      // Step slightly inward from the cushion face to avoid re-triggering on next tick
      s.x += nx * 0.25;
      s.y += ny * 0.25;
      continue;
    }

    s.x = prevX + stepDx;
    s.y = prevY + stepDy;
    traveled += actualLen;

    const lastPt = pts[pts.length - 1];
    if (Math.hypot(s.x - lastPt.x, s.y - lastPt.y) >= 8 || hitMaxDist) {
      pts.push({ x: s.x, y: s.y });
    }
    if (hitMaxDist) break;
  }

  // Ensure final point is included if meaningfully separated
  const last = pts[pts.length - 1];
  if (Math.hypot(s.x - last.x, s.y - last.y) > 1.5) {
    pts.push({ x: s.x, y: s.y });
  }

  return downsamplePath(pts, pinned, MAX_PATH_POINTS);
}

/**
 * Computes exact swept-circle Ghost-Ball aiming prediction from the cue ball along `angle`,
 * using the exact physics spin equations for:
 * - Cushion English & Follow/Draw rebound trajectories
 * - Ball-to-ball Spin-Induced Throw (SIT) + Cut-Induced Throw (CIT)
 * - Gear-Effect object-ball bank bounce off rails
 * - Curved post-impact cue-ball Follow, Draw, Stun & English deflection paths
 */
export function computeAimPrediction(params: {
  balls: BallState[];
  angle: number;
  spin: CueSpin;
  legalTargetIds: number[];
  guideLength: number;
}): AimPrediction {
  const { balls, angle, spin, legalTargetIds, guideLength } = params;
  const cue = balls.find((b) => b.id === 0);
  const hasSpinEffect = Math.hypot(spin.x, spin.y) > 0.08;

  if (!cue || cue.pocketed || cue.dropping) {
    return {
      hitType: 'none',
      impactX: 0,
      impactY: 0,
      targetBallId: null,
      objectStartX: null,
      objectStartY: null,
      objectEndX: null,
      objectEndY: null,
      objectBounceEndX: null,
      objectBounceEndY: null,
      cuePath: [],
      cueDeflectX: null,
      cueDeflectY: null,
      hasSpinEffect,
      isIllegalTarget: false,
      aimedPocketId: null,
    };
  }

  const dx = Math.cos(angle);
  const dy = Math.sin(angle);

  // 1. Find closest wall boundary distance (inset by BALL_R)
  let bestT = 2000;
  let hitType: AimPrediction['hitType'] = 'rail';
  let hitBall: BallState | null = null;

  if (dx < -1e-6) bestT = Math.min(bestT, (BALL_R - cue.x) / dx);
  else if (dx > 1e-6) bestT = Math.min(bestT, (PLAY_W - BALL_R - cue.x) / dx);
  if (dy < -1e-6) bestT = Math.min(bestT, (BALL_R - cue.y) / dy);
  else if (dy > 1e-6) bestT = Math.min(bestT, (PLAY_H - BALL_R - cue.y) / dy);

  // 2. Find closest ball swept-circle hit (combined radius = 2 * BALL_R)
  const hitRadius = BALL_R * 2;
  for (const b of balls) {
    if (b.id === 0 || b.pocketed || b.dropping) continue;
    const t = rayCircleDistance(cue.x, cue.y, dx, dy, b.x, b.y, hitRadius);
    if (t !== null && t < bestT) {
      bestT = t;
      hitBall = b;
      hitType = 'ball';
    }
  }

  const impactX = cue.x + dx * bestT;
  const impactY = cue.y + dy * bestT;

  // Simulate exact pre-impact cue velocity, follow/draw roll, and side-spin decay along `bestT`
  const cueSim = advanceStraightToImpact(dx, dy, bestT, spin);
  cueSim.x = impactX;
  cueSim.y = impactY;

  if (hitType === 'ball' && hitBall) {
    const nxRaw = hitBall.x - impactX;
    const nyRaw = hitBall.y - impactY;
    const nLen = Math.max(1e-6, Math.hypot(nxRaw, nyRaw));
    const nx = nxRaw / nLen;
    const ny = nyRaw / nLen;
    const tx = -ny;
    const ty = nx;

    // Exact ball-to-ball normal + CIT + SIT + Gear-Effect transfer matching physics.ts!
    const rvx = -cueSim.vx;
    const rvy = -cueSim.vy;
    const velAlongNormal = rvx * nx + rvy * ny;

    let ux = nx;
    let uy = ny;
    let objSpd = 0;
    let objSideSpin = 0;

    if (velAlongNormal < 0) {
      const jImp = (-(1 + BALL_RESTITUTION) * velAlongNormal) * 0.5;
      const relLinearTan = rvx * tx + rvy * ty;

      const maxCitImp = jImp * CIT_MAX_RATIO;
      const citImp = Math.max(-maxCitImp, Math.min(maxCitImp, relLinearTan * CIT_SLIP_COEFF));

      const maxSitImp = jImp * SIT_MAX_RATIO;
      const sitImp = Math.max(
        -maxSitImp,
        Math.min(maxSitImp, cueSim.sideSpin * SIT_SPIN_COEFF * Math.min(1, jImp / 320)),
      );

      const totalTanImp = citImp + sitImp;

      // Object ball departure vector (includes exact SIT + CIT throw!)
      const objVx = jImp * nx - totalTanImp * tx;
      const objVy = jImp * ny - totalTanImp * ty;
      objSpd = Math.hypot(objVx, objVy);
      if (objSpd > 1e-4) {
        ux = objVx / objSpd;
        uy = objVy / objSpd;
      }

      // Gear-Effect opposite English transferred to struck object ball
      let spinTransfer = 0;
      if (Math.abs(cueSim.sideSpin) > 0.25 && jImp > 45) {
        const gearStrength = Math.min(1, jImp / 480);
        spinTransfer = cueSim.sideSpin * GEAR_SPIN_TRANSFER_RATIO * gearStrength;
        objSideSpin = -spinTransfer;
      }

      // Update cue ball post-impact linear velocity & remaining English (rollVx/rollVy preserved!)
      cueSim.vx = cueSim.vx - jImp * nx + totalTanImp * tx;
      cueSim.vy = cueSim.vy - jImp * ny + totalTanImp * ty;
      cueSim.sideSpin -= spinTransfer * 0.72;
    }

    // Trace object ball departure line from true object-ball center up to `guideLength`
    let objDist = guideLength;
    let objStoppedAt: 'length' | 'rail' | 'ball' | 'pocket' = 'length';
    let objRailNx = 0;
    let objRailNy = 0;
    let aimedPocketId: number | null = null;

    if (ux < -1e-6) {
      const t = (BALL_R - hitBall.x) / ux;
      if (t < objDist) {
        objDist = t;
        objStoppedAt = 'rail';
        objRailNx = 1;
        objRailNy = 0;
      }
    } else if (ux > 1e-6) {
      const t = (PLAY_W - BALL_R - hitBall.x) / ux;
      if (t < objDist) {
        objDist = t;
        objStoppedAt = 'rail';
        objRailNx = -1;
        objRailNy = 0;
      }
    }
    if (uy < -1e-6) {
      const t = (BALL_R - hitBall.y) / uy;
      if (t < objDist - 0.5) {
        objDist = t;
        objStoppedAt = 'rail';
        objRailNx = 0;
        objRailNy = 1;
      } else if (objStoppedAt === 'rail' && Math.abs(t - objDist) <= 0.5) {
        objRailNy = 1;
      }
    } else if (uy > 1e-6) {
      const t = (PLAY_H - BALL_R - hitBall.y) / uy;
      if (t < objDist - 0.5) {
        objDist = t;
        objStoppedAt = 'rail';
        objRailNx = 0;
        objRailNy = -1;
      } else if (objStoppedAt === 'rail' && Math.abs(t - objDist) <= 0.5) {
        objRailNy = -1;
      }
    }

    for (const other of balls) {
      if (other.id === 0 || other.id === hitBall.id || other.pocketed || other.dropping) continue;
      const t = rayCircleDistance(hitBall.x, hitBall.y, ux, uy, other.x, other.y, hitRadius);
      if (t !== null && t < objDist) {
        objDist = t;
        objStoppedAt = 'ball';
      }
    }

    // Detect if thrown object ball trajectory heads cleanly into any of the 6 pockets
    for (const p of POCKETS) {
      const mouthX = p.isCorner ? (p.x < 100 ? 6 : PLAY_W - 6) : p.x;
      const mouthY = p.isCorner ? (p.y < 100 ? 6 : PLAY_H - 6) : p.y < 0 ? 0 : PLAY_H;
      const tP = rayCircleDistance(hitBall.x, hitBall.y, ux, uy, mouthX, mouthY, 21);
      if (tP !== null && tP <= objDist + 28) {
        aimedPocketId = p.id;
        objDist = Math.min(objDist, tP);
        objStoppedAt = 'pocket';
        break;
      }
    }

    const clampedObjDist = Math.max(18, objDist);
    const objectEndX = hitBall.x + ux * clampedObjDist;
    const objectEndY = hitBall.y + uy * clampedObjDist;

    // Optional object-ball bank bounce off a cushion (shows Gear-Effect spin transfer live!)
    let objectBounceEndX: number | null = null;
    let objectBounceEndY: number | null = null;
    if (
      objStoppedAt === 'rail' &&
      aimedPocketId === null &&
      guideLength > 200 &&
      objSpd > 80 &&
      (objRailNx !== 0 || objRailNy !== 0)
    ) {
      const rLen = Math.hypot(objRailNx, objRailNy);
      const rnx = objRailNx / rLen;
      const rny = objRailNy / rLen;
      const objTravelT = objDist / Math.max(180, objSpd);
      const bankSim: SimBall = {
        x: objectEndX,
        y: objectEndY,
        vx: ux * objSpd,
        vy: uy * objSpd,
        rollVx: ux * objSpd * 0.72,
        rollVy: uy * objSpd * 0.72,
        sideSpin: objSideSpin * Math.exp(-SIDE_SPIN_DECAY_RATE * objTravelT),
      };
      if (applyRailBounce(bankSim, rnx, rny)) {
        const bSpd = Math.hypot(bankSim.vx, bankSim.vy);
        if (bSpd > 20) {
          const bdx = bankSim.vx / bSpd;
          const bdy = bankSim.vy / bSpd;
          let bankDist = Math.min(230, guideLength * 0.44);
          if (bdx < -1e-6) bankDist = Math.min(bankDist, (BALL_R - objectEndX) / bdx);
          else if (bdx > 1e-6) bankDist = Math.min(bankDist, (PLAY_W - BALL_R - objectEndX) / bdx);
          if (bdy < -1e-6) bankDist = Math.min(bankDist, (BALL_R - objectEndY) / bdy);
          else if (bdy > 1e-6) bankDist = Math.min(bankDist, (PLAY_H - BALL_R - objectEndY) / bdy);
          for (const other of balls) {
            if (other.id === 0 || other.id === hitBall.id || other.pocketed || other.dropping) {
              continue;
            }
            const t = rayCircleDistance(objectEndX, objectEndY, bdx, bdy, other.x, other.y, hitRadius);
            if (t !== null && t < bankDist) bankDist = t;
          }
          if (bankDist > 16) {
            objectBounceEndX = objectEndX + bdx * bankDist;
            objectBounceEndY = objectEndY + bdy * bankDist;
          }
        }
      }
    }

    // Trace exact post-impact cue-ball curve (Follow / Draw / Stun / English + rail rebound!)
    const cueMaxDist = Math.min(hasSpinEffect ? 275 : 205, guideLength * 0.55);
    const rawCuePath = traceSimulatedPath({
      init: cueSim,
      balls,
      excludeBallId: hitBall.id,
      maxDist: cueMaxDist,
      maxBounces: 1,
    });
    const pathLen =
      rawCuePath.length >= 2
        ? Math.hypot(
            rawCuePath[rawCuePath.length - 1].x - rawCuePath[0].x,
            rawCuePath[rawCuePath.length - 1].y - rawCuePath[0].y,
          )
        : 0;
    const cuePath = pathLen > 8 ? rawCuePath : [];
    const lastCuePt = cuePath.length >= 2 ? cuePath[cuePath.length - 1] : null;

    const isIllegalTarget =
      legalTargetIds.length > 0 && !legalTargetIds.includes(hitBall.id);

    return {
      hitType: 'ball',
      impactX,
      impactY,
      targetBallId: hitBall.id,
      objectStartX: hitBall.x,
      objectStartY: hitBall.y,
      objectEndX,
      objectEndY,
      objectBounceEndX,
      objectBounceEndY,
      cuePath,
      cueDeflectX: lastCuePt ? lastCuePt.x : null,
      cueDeflectY: lastCuePt ? lastCuePt.y : null,
      hasSpinEffect,
      isIllegalTarget,
      aimedPocketId,
    };
  }

  // Cushion reflection preview — exact physics English + Follow/Draw rebound traced across the table!
  let wallNx = 0;
  let wallNy = 0;
  if (impactX <= BALL_R + 1.2) wallNx = 1;
  else if (impactX >= PLAY_W - BALL_R - 1.2) wallNx = -1;
  if (impactY <= BALL_R + 1.2) wallNy = 1;
  else if (impactY >= PLAY_H - BALL_R - 1.2) wallNy = -1;

  const wLen = Math.hypot(wallNx, wallNy);
  let cuePath: Vec2[] = [];
  if (wLen > 0.5) {
    const nx = wallNx / wLen;
    const ny = wallNy / wLen;
    applyRailBounce(cueSim, nx, ny);
    // Offset fractionally inward so first trace step doesn't immediately re-trigger the same cushion
    cueSim.x = impactX + nx * 0.35;
    cueSim.y = impactY + ny * 0.35;

    const railMaxDist = Math.min(480, guideLength * 0.92);
    cuePath = traceSimulatedPath({
      init: cueSim,
      balls,
      excludeBallId: null,
      maxDist: railMaxDist,
      maxBounces: 0,
    });
    if (cuePath.length > 0) {
      cuePath[0] = { x: impactX, y: impactY };
    }
  }
  const lastCuePt = cuePath.length >= 2 ? cuePath[cuePath.length - 1] : null;

  return {
    hitType: 'rail',
    impactX,
    impactY,
    targetBallId: null,
    objectStartX: null,
    objectStartY: null,
    objectEndX: null,
    objectEndY: null,
    objectBounceEndX: null,
    objectBounceEndY: null,
    cuePath,
    cueDeflectX: lastCuePt ? lastCuePt.x : null,
    cueDeflectY: lastCuePt ? lastCuePt.y : null,
    hasSpinEffect,
    isIllegalTarget: false,
    aimedPocketId: null,
  };
}
