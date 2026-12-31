import { BALL_R, PLAY_H, PLAY_W, POCKETS } from './table';
import { AimPrediction, BallState, CueSpin } from './types';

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

/**
 * Computes exact swept-circle Ghost-Ball aiming prediction from the cue ball along `angle`,
 * including object-ball predicted path, spin-biased cue deflection vector, pocket detection,
 * and illegal-ball foul indicator.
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
  if (!cue || cue.pocketed || cue.dropping) {
    return {
      hitType: 'none',
      impactX: 0,
      impactY: 0,
      targetBallId: null,
      objectEndX: null,
      objectEndY: null,
      cueDeflectX: null,
      cueDeflectY: null,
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

  if (hitType === 'ball' && hitBall) {
    // Line of centers from ghost-ball impact to object ball = base object ball departure vector,
    // biased accurately by Spin-Induced Throw (Right English throws object ball slightly LEFT!)
    const nx = hitBall.x - impactX;
    const ny = hitBall.y - impactY;
    const nLen = Math.max(1e-6, Math.hypot(nx, ny));
    const baseUx = nx / nLen;
    const baseUy = ny / nLen;

    const throwRad = -spin.x * 0.078; // ~4.5 deg max throw matching physics SIT
    const cosT = Math.cos(throwRad);
    const sinT = Math.sin(throwRad);
    const ux = baseUx * cosT - baseUy * sinT;
    const uy = baseUx * sinT + baseUy * cosT;

    // Trace object ball departure line up to `guideLength`, stopping at rails, pockets, or another ball
    let objDist = guideLength;
    let aimedPocketId: number | null = null;

    if (ux < -1e-6) objDist = Math.min(objDist, (BALL_R - hitBall.x) / ux);
    else if (ux > 1e-6) objDist = Math.min(objDist, (PLAY_W - BALL_R - hitBall.x) / ux);
    if (uy < -1e-6) objDist = Math.min(objDist, (BALL_R - hitBall.y) / uy);
    else if (uy > 1e-6) objDist = Math.min(objDist, (PLAY_H - BALL_R - hitBall.y) / uy);

    for (const other of balls) {
      if (other.id === 0 || other.id === hitBall.id || other.pocketed || other.dropping) continue;
      const t = rayCircleDistance(hitBall.x, hitBall.y, ux, uy, other.x, other.y, hitRadius);
      if (t !== null && t < objDist) {
        objDist = t;
      }
    }

    // Detect if object ball trajectory heads cleanly into any of the 6 pockets
    for (const p of POCKETS) {
      // Aim slightly inside the pocket mouth entrance so aiming guide accurately shows green pots
      const mouthX = p.isCorner ? (p.x < 100 ? 6 : PLAY_W - 6) : p.x;
      const mouthY = p.isCorner ? (p.y < 100 ? 6 : PLAY_H - 6) : p.y < 0 ? 0 : PLAY_H;
      const tP = rayCircleDistance(hitBall.x, hitBall.y, ux, uy, mouthX, mouthY, 21);
      if (tP !== null && tP <= objDist + 28) {
        aimedPocketId = p.id;
        objDist = Math.min(objDist, tP);
        break;
      }
    }

    const objectEndX = hitBall.x + ux * Math.max(18, objDist);
    const objectEndY = hitBall.y + uy * Math.max(18, objDist);

    // Cue ball tangent deflection (90 deg to line-of-centers), subtly biased by Follow/Draw spin!
    const dot = dx * baseUx + dy * baseUy;
    let tx = dx - dot * baseUx;
    let ty = dy - dot * baseUy;
    // Add visual hint of Follow (topspin pushes along original aim) or Draw (backspin pulls backward!)
    tx += dx * spin.y * 0.52;
    ty += dy * spin.y * 0.52;
    const tLen = Math.hypot(tx, ty);
    const deflectLen = Math.min(115, guideLength * 0.42) * Math.min(1, tLen + 0.15);

    const cueDeflectX = tLen > 0.05 ? impactX + (tx / tLen) * deflectLen : null;
    const cueDeflectY = tLen > 0.05 ? impactY + (ty / tLen) * deflectLen : null;

    const isIllegalTarget =
      legalTargetIds.length > 0 && !legalTargetIds.includes(hitBall.id);

    return {
      hitType: 'ball',
      impactX,
      impactY,
      targetBallId: hitBall.id,
      objectEndX,
      objectEndY,
      cueDeflectX,
      cueDeflectY,
      isIllegalTarget,
      aimedPocketId,
    };
  }

  // Cushion reflection preview — now bends live with Left/Right English & Follow/Draw spin!
  let wallNx = 0;
  let wallNy = 0;
  if (impactX <= BALL_R + 1.2) wallNx = 1;
  else if (impactX >= PLAY_W - BALL_R - 1.2) wallNx = -1;
  if (impactY <= BALL_R + 1.2) wallNy = 1;
  else if (impactY >= PLAY_H - BALL_R - 1.2) wallNy = -1;

  const wLen = Math.hypot(wallNx, wallNy);
  let rdx = dx;
  let rdy = dy;
  if (wLen > 0.5) {
    const nx = wallNx / wLen;
    const ny = wallNy / wLen;
    const tx = -ny;
    const ty = nx;
    const vn = dx * nx + dy * ny;
    const vt = dx * tx + dy * ty;
    const newVn = -vn * (1 + spin.y * 0.14);
    const newVt = vt + -spin.x * 0.54;
    const rLen = Math.max(1e-6, Math.hypot(newVn, newVt));
    rdx = (nx * newVn + tx * newVt) / rLen;
    rdy = (ny * newVn + ty * newVt) / rLen;
  }
  const bounceLen = Math.min(110, guideLength * 0.42) * (1 + spin.y * 0.18);

  return {
    hitType: 'rail',
    impactX,
    impactY,
    targetBallId: null,
    objectEndX: null,
    objectEndY: null,
    cueDeflectX: impactX + rdx * bounceLen,
    cueDeflectY: impactY + rdy * bounceLen,
    isIllegalTarget: false,
    aimedPocketId: null,
  };
}
