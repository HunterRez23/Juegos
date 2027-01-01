import {
  isBallRolling,
  sampleDeck,
  stepGolfPhysics,
  strikeGolfBall,
} from './physics';
import { AiDifficulty, BallState, HoleDef } from './types';

export interface AiPuttPlan {
  angle: number;
  power: number;
}

const DIFF_SPREAD: Record<AiDifficulty, { angleRad: number; powerErr: number; samples: number }> = {
  club: { angleRad: 0.11, powerErr: 0.11, samples: 18 },
  pro: { angleRad: 0.045, powerErr: 0.055, samples: 28 },
  tour: { angleRad: 0.016, powerErr: 0.024, samples: 38 },
};

/**
 * Evaluates candidate putt angles & powers via fast forward simulation so the AI naturally
 * discovers bank shots, uphill drives, and portal warps on every single one of the 36 holes!
 */
export function computeAiPutt(
  hole: HoleDef,
  ball: BallState,
  difficulty: AiDifficulty,
  timeSec: number,
): AiPuttPlan {
  const cfg = DIFF_SPREAD[difficulty];
  const cupDeck = sampleDeck(hole, hole.cup.x, hole.cup.z).deckIndex;
  const ballDeck = sampleDeck(hole, ball.x, ball.z).deckIndex;

  // Target cup directly, OR portal entry if cup sits on a disconnected island!
  let primaryTargetX = hole.cup.x;
  let primaryTargetZ = hole.cup.z;
  if (hole.portals.length > 0 && ballDeck !== cupDeck) {
    let bestPortalDist = Infinity;
    for (const p of hole.portals) {
      const pDeckA = sampleDeck(hole, p.ax, p.az).deckIndex;
      if (pDeckA === ballDeck) {
        const d = Math.hypot(p.ax - ball.x, p.az - ball.z);
        if (d < bestPortalDist) {
          bestPortalDist = d;
          primaryTargetX = p.ax;
          primaryTargetZ = p.az;
        }
      }
    }
  }

  const directAngle = Math.atan2(primaryTargetZ - ball.z, primaryTargetX - ball.x);
  const candidateAngles: number[] = [directAngle];

  // Add tight cone around direct aim + wide 360 bank sweep
  for (let i = 1; i <= 5; i += 1) {
    candidateAngles.push(directAngle + i * 0.09);
    candidateAngles.push(directAngle - i * 0.09);
  }
  for (let k = 0; k < cfg.samples; k += 1) {
    candidateAngles.push((k / cfg.samples) * Math.PI * 2);
  }

  // Also explicitly aim at any angled bank wall midpoints!
  for (const w of hole.walls) {
    if (w.isBank) {
      const mx = (w.x1 + w.x2) * 0.5;
      const mz = (w.z1 + w.z2) * 0.5;
      candidateAngles.push(Math.atan2(mz - ball.z, mx - ball.x));
    }
  }

  const powers = [0.28, 0.48, 0.68, 0.88];

  let bestScore = Infinity;
  let bestPlan: AiPuttPlan = { angle: directAngle, power: 0.55 };

  for (const ang of candidateAngles) {
    for (const pwr of powers) {
      const sim: BallState = { ...ball, quat: { ...ball.quat } };
      strikeGolfBall(sim, ang, pwr);

      let waterPenalty = 0;
      let t = timeSec;
      for (let step = 0; step < 95; step += 1) {
        const evs = stepGolfPhysics(hole, sim, 1 / 30, t);
        t += 1 / 30;
        if (evs.some((e) => e.type === 'water')) {
          waterPenalty = 100;
          break;
        }
        if (sim.inCup || !isBallRolling(sim)) break;
      }

      const score = sim.inCup
        ? -10 + pwr
        : Math.hypot(sim.x - hole.cup.x, sim.z - hole.cup.z) + waterPenalty;

      if (score < bestScore) {
        bestScore = score;
        bestPlan = { angle: ang, power: pwr };
        if (sim.inCup && difficulty === 'tour') break;
      }
    }
  }

  // Apply realistic human inaccuracy per difficulty tier
  const jitterAngle = bestPlan.angle + (Math.random() * 2 - 1) * cfg.angleRad;
  const jitterPower = Math.max(
    0.1,
    Math.min(1, bestPlan.power + (Math.random() * 2 - 1) * cfg.powerErr),
  );

  return { angle: jitterAngle, power: jitterPower };
}
