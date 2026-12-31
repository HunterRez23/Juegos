import { CENTER_X, CENTER_Y, GOAL_HALF_H, PUCK_R, TABLE_H, TABLE_W } from './table';
import { AiDifficulty, ArenaWorld, PuckState, Vec2 } from './types';

interface AiConfig {
  maxSpeed: number;
  reactionSmoothing: number;
  aggression: number;
  aimErrorPx: number;
  predictSteps: number;
}

const AI_PROFILES: Record<AiDifficulty, AiConfig> = {
  rookie: {
    maxSpeed: 540,
    reactionSmoothing: 6.2,
    aggression: 0.45,
    aimErrorPx: 54,
    predictSteps: 0.14,
  },
  club: {
    maxSpeed: 840,
    reactionSmoothing: 9.5,
    aggression: 0.68,
    aimErrorPx: 28,
    predictSteps: 0.24,
  },
  pro: {
    maxSpeed: 1180,
    reactionSmoothing: 13.5,
    aggression: 0.86,
    aimErrorPx: 14,
    predictSteps: 0.34,
  },
  champion: {
    maxSpeed: 1480,
    reactionSmoothing: 18.0,
    aggression: 0.96,
    aimErrorPx: 6,
    predictSteps: 0.44,
  },
};

function predictPuckAtX(puck: PuckState, targetX: number, maxLookaheadSec: number): Vec2 {
  if (Math.abs(puck.vx) < 25) return { x: puck.x, y: puck.y };
  const t = (targetX - puck.x) / puck.vx;
  if (t <= 0 || t > maxLookaheadSec) {
    return {
      x: puck.x + puck.vx * Math.min(maxLookaheadSec, 0.16),
      y: puck.y + puck.vy * Math.min(maxLookaheadSec, 0.16),
    };
  }
  // Fold Y cleanly across top/bottom rails (models 1-rail bank prediction!)
  let py = puck.y + puck.vy * t;
  const minY = PUCK_R;
  const maxY = TABLE_H - PUCK_R;
  const span = maxY - minY;
  let shifted = py - minY;
  const period = span * 2;
  shifted = ((shifted % period) + period) % period;
  if (shifted > span) shifted = period - shifted;
  py = minY + shifted;
  return { x: targetX, y: py };
}

function choosePrimaryPuck(world: ArenaWorld): PuckState | null {
  if (world.pucks.length === 0) return null;
  if (world.pucks.length === 1) return world.pucks[0];

  // Prioritize the puck most threatening to AI's right-side goal!
  let best = world.pucks[0];
  let bestScore = -Infinity;
  for (const p of world.pucks) {
    const score = p.x * 1.15 + Math.max(0, p.vx) * 0.45;
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best;
}

export interface AiBrainState {
  smoothTargetX: number;
  smoothTargetY: number;
  aimBiasSign: number;
  biasTimer: number;
}

export function createAiBrain(): AiBrainState {
  return {
    smoothTargetX: TABLE_W - 140,
    smoothTargetY: CENTER_Y,
    aimBiasSign: 1,
    biasTimer: 1.5,
  };
}

/**
 * Computes responsive, human-like Air Hockey AI striker movement for Player 2 (Right Half).
 */
export function updateAiMallet(
  world: ArenaWorld,
  brain: AiBrainState,
  difficulty: AiDifficulty,
  dt: number,
): void {
  const ai = world.mallets[1];
  const puck = choosePrimaryPuck(world);
  if (!puck) return;

  const cfg = AI_PROFILES[difficulty];
  brain.biasTimer -= dt;
  if (brain.biasTimer <= 0) {
    brain.biasTimer = 1.1 + Math.random() * 1.4;
    brain.aimBiasSign = Math.random() < 0.5 ? 1 : -1;
  }

  const defendX = TABLE_W - 108;
  const puckInAiHalf = puck.x > CENTER_X - 18;
  const puckMovingTowardAi = puck.vx > 35;

  let desiredX = defendX;
  let desiredY = CENTER_Y;

  if (!puckInAiHalf) {
    // Puck is in player's half: guard the goal crease intelligently based on incoming trajectory
    if (puckMovingTowardAi) {
      const pred = predictPuckAtX(puck, defendX - 35, cfg.predictSteps * 1.6);
      desiredX = defendX - 16;
      desiredY = Math.max(
        CENTER_Y - GOAL_HALF_H - 22,
        Math.min(CENTER_Y + GOAL_HALF_H + 22, pred.y),
      );
    } else {
      // Relax slightly forward toward ready stance tracking puck Y gently
      desiredX = TABLE_W - 155;
      desiredY = CENTER_Y + (puck.y - CENTER_Y) * 0.48;
    }
  } else {
    // Puck is in AI's half! Decide whether to defend, clear around corner, or strike cleanly toward P1 goal!
    const puckBehindMallet = puck.x > ai.x + 12;

    if (puckBehindMallet) {
      // Never hit puck into own goal! Loop quickly around above/below the puck to get goal-side first!
      desiredX = Math.min(TABLE_W - ai.radius - 10, puck.x + 56);
      const goAbove = puck.y > CENTER_Y;
      desiredY = goAbove
        ? Math.max(ai.radius + 14, puck.y - 72)
        : Math.min(TABLE_H - ai.radius - 14, puck.y + 72);
    } else {
      // Attack! Line up slightly behind puck along line toward an open corner of Player 1's goal
      const p1 = world.mallets[0];
      const targetCornerY =
        p1.y < CENTER_Y
          ? CENTER_Y + GOAL_HALF_H * 0.56
          : CENTER_Y - GOAL_HALF_H * 0.56;
      const aimY = targetCornerY + brain.aimBiasSign * cfg.aimErrorPx;

      const leadT = Math.min(0.11, cfg.predictSteps * 0.35);
      const px = Math.max(CENTER_X + 24, Math.min(TABLE_W - 44, puck.x + puck.vx * leadT));
      const py = Math.max(40, Math.min(TABLE_H - 40, puck.y + puck.vy * leadT));

      const toGoalX = 0 - px;
      const toGoalY = aimY - py;
      const toGoalLen = Math.max(1, Math.hypot(toGoalX, toGoalY));
      const ux = toGoalX / toGoalLen;
      const uy = toGoalY / toGoalLen;

      const distToPuck = Math.hypot(px - ai.x, py - ai.y);
      const alignedBehind = ai.x > px + 6 && Math.abs(ai.y - py) < 76;

      if (alignedBehind && distToPuck < 165 * cfg.aggression + 65) {
        // Punch forward cleanly THROUGH the puck toward Player 1's goal!
        desiredX = px + ux * 58;
        desiredY = py + uy * 58;
      } else {
        // Approach strike pocket slightly behind the puck
        desiredX = px - ux * 44;
        desiredY = py - uy * 44;
      }
    }
  }

  // Smooth & speed-limit the AI's target so it feels physical and fair (no teleporting!)
  const alpha = 1 - Math.exp(-cfg.reactionSmoothing * dt);
  brain.smoothTargetX += (desiredX - brain.smoothTargetX) * alpha;
  brain.smoothTargetY += (desiredY - brain.smoothTargetY) * alpha;

  const dx = brain.smoothTargetX - ai.x;
  const dy = brain.smoothTargetY - ai.y;
  const dist = Math.hypot(dx, dy);
  const speedCap = ai.freezeTimer > 0 ? cfg.maxSpeed * 0.42 : cfg.maxSpeed;
  const maxStep = speedCap * dt;

  if (dist > maxStep && dist > 1e-5) {
    ai.targetX = ai.x + (dx / dist) * maxStep;
    ai.targetY = ai.y + (dy / dist) * maxStep;
  } else {
    ai.targetX = brain.smoothTargetX;
    ai.targetY = brain.smoothTargetY;
  }
}
