import { rayCircleDistance } from './aiming';
import { isValidCueBallPlacement } from './physics';
import { BALL_R, HEAD_STRING_X, PLAY_H, PLAY_W, POCKETS } from './table';
import { AiDifficulty, BallState, CueSpin, PoolVariant, Vec2 } from './types';

export interface AiShotPlan {
  angle: number;
  power: number;
  spin: CueSpin;
  calledPocketId: number | null;
  cueBallPlacement?: Vec2;
}

const AI_ERROR_RAD: Record<AiDifficulty, number> = {
  club: 0.052, // ~3.0 deg human variance
  hustler: 0.022, // ~1.25 deg crisp shooter
  pro: 0.0065, // ~0.37 deg tournament laser
};

function isPathClear(
  balls: BallState[],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  ignoreIds: number[],
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-4) return true;
  const ux = dx / dist;
  const uy = dy / dist;
  const clearR = BALL_R * 2 - 1.2;

  for (const b of balls) {
    if (b.pocketed || b.dropping || ignoreIds.includes(b.id)) continue;
    const t = rayCircleDistance(x1, y1, ux, uy, b.x, b.y, clearR);
    if (t !== null && t < dist - 1) {
      return false;
    }
  }
  return true;
}

/**
 * Evaluates all legal target balls × 6 pockets using swept-circle raycasting to choose
 * the highest-percentage pot (or smart safety / break shot), plus optimal Ball-in-Hand placement!
 */
export function computeAiShot(params: {
  balls: BallState[];
  variant: PoolVariant;
  legalTargetIds: number[];
  difficulty: AiDifficulty;
  isBreakShot: boolean;
  ballInHand: boolean;
  behindHeadString: boolean;
  deterministic?: boolean;
}): AiShotPlan {
  const {
    balls,
    legalTargetIds,
    difficulty,
    isBreakShot,
    ballInHand,
    behindHeadString,
    deterministic = false,
  } = params;

  const cue = balls.find((b) => b.id === 0)!;
  const jitter = (scale = 1) =>
    deterministic ? 0 : (Math.random() - 0.5) * 2 * AI_ERROR_RAD[difficulty] * scale;

  // 1. Opening Break Shot: blast cleanly into the apex rack ball with slight top-spin!
  if (isBreakShot) {
    const apex = balls.find((b) => b.id === 1 && !b.pocketed) ?? balls[1];
    const breakPos: Vec2 = ballInHand
      ? { x: HEAD_STRING_X - 24, y: PLAY_H / 2 + (deterministic ? 0 : (Math.random() - 0.5) * 40) }
      : { x: cue.x, y: cue.y };
    const angle = Math.atan2(apex.y - breakPos.y, apex.x - breakPos.x) + jitter(0.35);
    return {
      angle,
      power: 0.96,
      spin: { x: 0, y: 0.25 },
      calledPocketId: null,
      cueBallPlacement: ballInHand ? breakPos : undefined,
    };
  }

  // Helper to evaluate best shot from a candidate cue ball position
  const findBestFrom = (cx: number, cy: number) => {
    let bestScore = -Infinity;
    let bestShot: {
      angle: number;
      power: number;
      spin: CueSpin;
      pocketId: number;
      targetId: number;
    } | null = null;

    for (const targetId of legalTargetIds) {
      const target = balls.find((b) => b.id === targetId && !b.pocketed && !b.dropping);
      if (!target) continue;

      for (const pocket of POCKETS) {
        // Aim slightly inside the pocket mouth for higher percentage pots
        const aimPx = pocket.x + (pocket.x < 100 ? 6 : pocket.x > PLAY_W - 100 ? -6 : 0);
        const aimPy = pocket.y + (pocket.y < 100 ? 6 : pocket.y > PLAY_H - 100 ? -6 : 0);

        const toPocketX = aimPx - target.x;
        const toPocketY = aimPy - target.y;
        const objDist = Math.hypot(toPocketX, toPocketY);
        if (objDist < 5) continue;

        const ux = toPocketX / objDist;
        const uy = toPocketY / objDist;

        // Ghost ball contact point behind target ball
        const ghostX = target.x - ux * (BALL_R * 2);
        const ghostY = target.y - uy * (BALL_R * 2);

        if (
          ghostX < BALL_R + 1 ||
          ghostX > PLAY_W - BALL_R - 1 ||
          ghostY < BALL_R + 1 ||
          ghostY > PLAY_H - BALL_R - 1
        ) {
          continue;
        }

        const cueToGhostX = ghostX - cx;
        const cueToGhostY = ghostY - cy;
        const cueDist = Math.hypot(cueToGhostX, cueToGhostY);
        if (cueDist < 8) continue;

        const cux = cueToGhostX / cueDist;
        const cuy = cueToGhostY / cueDist;

        // Cut angle cosine: 1.0 = dead straight, 0.25 = thin ~75 deg cut
        const cutCos = cux * ux + cuy * uy;
        if (cutCos < 0.28) continue;

        // Verify both legs are completely unobstructed
        if (!isPathClear(balls, cx, cy, ghostX, ghostY, [0, target.id])) continue;
        if (!isPathClear(balls, target.x, target.y, aimPx, aimPy, [0, target.id])) continue;

        // Score shot quality: favor straight cuts, shorter travel, corner pockets
        const cornerBonus = pocket.isCorner ? 16 : 0;
        const score = cutCos * 145 - (cueDist + objDist) * 0.085 + cornerBonus;

        if (score > bestScore) {
          bestScore = score;
          // Power scales organically with shot length & thinness of cut
          const neededPower = Math.max(
            0.34,
            Math.min(0.86, 0.26 + (cueDist + objDist) / 1450 + (1 - cutCos) * 0.22),
          );
          const spin: CueSpin =
            difficulty === 'pro' && cutCos > 0.75 ? { x: 0, y: 0.22 } : { x: 0, y: 0.05 };
          bestShot = {
            angle: Math.atan2(cueToGhostY, cueToGhostX),
            power: neededPower,
            spin,
            pocketId: pocket.id,
            targetId: target.id,
          };
        }
      }
    }

    return { bestScore, bestShot };
  };

  // 2. If AI has Ball-in-Hand, sample ideal straight-in spots behind legal target balls!
  if (ballInHand) {
    let bestOverallScore = -Infinity;
    let bestPlan: AiShotPlan | null = null;

    for (const targetId of legalTargetIds) {
      const target = balls.find((b) => b.id === targetId && !b.pocketed && !b.dropping);
      if (!target) continue;

      for (const pocket of POCKETS) {
        const dx = pocket.x - target.x;
        const dy = pocket.y - target.y;
        const len = Math.hypot(dx, dy);
        if (len < 10) continue;
        const ux = dx / len;
        const uy = dy / len;

        for (const standOff of [110, 175, 240]) {
          const px = target.x - ux * standOff;
          const py = target.y - uy * standOff;
          if (!isValidCueBallPlacement(balls, px, py, behindHeadString)) continue;
          const res = findBestFrom(px, py);
          if (res.bestShot && res.bestScore > bestOverallScore) {
            bestOverallScore = res.bestScore;
            bestPlan = {
              angle: res.bestShot.angle + jitter(),
              power: res.bestShot.power,
              spin: res.bestShot.spin,
              calledPocketId: res.bestShot.pocketId,
              cueBallPlacement: { x: px, y: py },
            };
          }
        }
      }
    }

    if (bestPlan) return bestPlan;
  }

  // 3. Normal table position: evaluate best clean potting shot
  const direct = findBestFrom(cue.x, cue.y);
  if (direct.bestShot) {
    return {
      angle: direct.bestShot.angle + jitter(),
      power: direct.bestShot.power,
      spin: direct.bestShot.spin,
      calledPocketId: direct.bestShot.pocketId,
    };
  }

  // 4. Fallback: clean legal contact / safety shot toward nearest reachable legal target
  const legalBalls = balls.filter(
    (b) => legalTargetIds.includes(b.id) && !b.pocketed && !b.dropping,
  );
  legalBalls.sort(
    (a, b) => Math.hypot(a.x - cue.x, a.y - cue.y) - Math.hypot(b.x - cue.x, b.y - cue.y),
  );

  for (const target of legalBalls) {
    if (isPathClear(balls, cue.x, cue.y, target.x, target.y, [0, target.id])) {
      return {
        angle: Math.atan2(target.y - cue.y, target.x - cue.x) + jitter(0.6),
        power: 0.52,
        spin: { x: 0, y: 0 },
        calledPocketId: POCKETS[0].id,
      };
    }
  }

  // Last resort: bank/kick toward first legal ball
  const fallbackTarget = legalBalls[0] ?? balls.find((b) => b.id !== 0 && !b.pocketed);
  const angle = fallbackTarget
    ? Math.atan2(fallbackTarget.y - cue.y, fallbackTarget.x - cue.x)
    : 0;

  return {
    angle: angle + jitter(0.8),
    power: 0.62,
    spin: { x: 0, y: 0 },
    calledPocketId: POCKETS[0].id,
  };
}
