import { CENTER_X, CENTER_Y, GOAL_HALF_H, PUCK_R, TABLE_H, TABLE_W } from './table';
import { AiDifficulty, ArenaWorld, PuckState, Vec2 } from './types';

interface AiConfig {
  maxSpeed: number;
  attackSpeedScale: number;
  reactionSmoothing: number;
  aggression: number;
  aimErrorPx: number;
  defenseErrorPx: number;
  predictSteps: number;
  predictBanks: boolean;
  snipeOpenCorner: boolean;
  wakeUpX: number;
}

const AI_PROFILES: Record<AiDifficulty, AiConfig> = {
  rookie: {
    maxSpeed: 310,
    attackSpeedScale: 0.72,
    reactionSmoothing: 3.2,
    aggression: 0.34,
    aimErrorPx: 95,
    defenseErrorPx: 46,
    predictSteps: 0.05,
    predictBanks: false,
    snipeOpenCorner: false,
    wakeUpX: CENTER_X - 55,
  },
  club: {
    maxSpeed: 520,
    attackSpeedScale: 0.84,
    reactionSmoothing: 5.6,
    aggression: 0.56,
    aimErrorPx: 54,
    defenseErrorPx: 24,
    predictSteps: 0.12,
    predictBanks: false,
    snipeOpenCorner: false,
    wakeUpX: CENTER_X - 180,
  },
  pro: {
    maxSpeed: 980,
    attackSpeedScale: 0.96,
    reactionSmoothing: 11.5,
    aggression: 0.84,
    aimErrorPx: 16,
    defenseErrorPx: 6,
    predictSteps: 0.32,
    predictBanks: true,
    snipeOpenCorner: true,
    wakeUpX: 0,
  },
  champion: {
    maxSpeed: 1440,
    attackSpeedScale: 1.0,
    reactionSmoothing: 17.5,
    aggression: 0.96,
    aimErrorPx: 6,
    defenseErrorPx: 0,
    predictSteps: 0.44,
    predictBanks: true,
    snipeOpenCorner: true,
    wakeUpX: 0,
  },
};

function predictPuckAtX(
  puck: PuckState,
  targetX: number,
  maxLookaheadSec: number,
  predictBanks: boolean,
): Vec2 {
  if (!predictBanks) {
    // Easier tiers don't calculate wall rebounds — they track raw puck position with tiny lead!
    const tLead = Math.min(maxLookaheadSec, 0.08);
    return {
      x: targetX,
      y: Math.max(PUCK_R, Math.min(TABLE_H - PUCK_R, puck.y + puck.vy * tLead)),
    };
  }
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
  defenseOffset: number;
  biasTimer: number;
}

export function createAiBrain(): AiBrainState {
  return {
    smoothTargetX: TABLE_W - 140,
    smoothTargetY: CENTER_Y,
    aimBiasSign: 1,
    defenseOffset: 0,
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
    brain.biasTimer = 1.2 + Math.random() * 1.5;
    brain.aimBiasSign = Math.random() < 0.5 ? 1 : -1;
    brain.defenseOffset = (Math.random() * 2 - 1) * cfg.defenseErrorPx;
  }

  const defendX = TABLE_W - 108;
  const puckInAiHalf = puck.x > CENTER_X - 14;
  const puckMovingTowardAi = puck.vx > 35 && puck.x >= cfg.wakeUpX;

  let desiredX = defendX;
  let desiredY = CENTER_Y;
  let isAttacking = false;

  if (!puckInAiHalf) {
    // Puck is in player's half: easier tiers react later and leave natural defensive openings
    if (puckMovingTowardAi) {
      const pred = predictPuckAtX(puck, defendX - 35, cfg.predictSteps * 1.6, cfg.predictBanks);
      desiredX = defendX - 16;
      desiredY = Math.max(
        CENTER_Y - GOAL_HALF_H - 18,
        Math.min(CENTER_Y + GOAL_HALF_H + 18, pred.y + brain.defenseOffset),
      );
    } else {
      // Relaxed ready stance with mild off-center drift on easier tiers
      desiredX = TABLE_W - 150;
      const trackRatio = cfg.predictBanks ? 0.46 : 0.25;
      desiredY = CENTER_Y + (puck.y - CENTER_Y) * trackRatio + brain.defenseOffset * 0.6;
    }
  } else {
    // Puck is in AI's half! Decide whether to defend, clear around corner, or strike toward P1 goal
    const puckBehindMallet = puck.x > ai.x + 12;

    if (puckBehindMallet) {
      // Never hit puck into own goal! Loop around above/below the puck to get goal-side first
      desiredX = Math.min(TABLE_W - ai.radius - 10, puck.x + 56);
      const goAbove = puck.y > CENTER_Y;
      desiredY = goAbove
        ? Math.max(ai.radius + 14, puck.y - 72)
        : Math.min(TABLE_H - ai.radius - 14, puck.y + 72);
    } else {
      // Attack! Pro/Champion aim for the open corner; Rookie/Club hit more predictably toward center
      const p1 = world.mallets[0];
      const targetCornerY = cfg.snipeOpenCorner
        ? p1.y < CENTER_Y
          ? CENTER_Y + GOAL_HALF_H * 0.56
          : CENTER_Y - GOAL_HALF_H * 0.56
        : CENTER_Y;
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
        isAttacking = true;
        desiredX = px + ux * 58;
        desiredY = py + uy * 58;
      } else {
        desiredX = px - ux * 44;
        desiredY = py - uy * 44;
      }
    }
  }

  // Smooth & speed-limit the AI's target so easier tiers feel genuinely approachable and human
  const alpha = 1 - Math.exp(-cfg.reactionSmoothing * dt);
  brain.smoothTargetX += (desiredX - brain.smoothTargetX) * alpha;
  brain.smoothTargetY += (desiredY - brain.smoothTargetY) * alpha;

  const dx = brain.smoothTargetX - ai.x;
  const dy = brain.smoothTargetY - ai.y;
  const dist = Math.hypot(dx, dy);
  const baseCap = isAttacking ? cfg.maxSpeed * cfg.attackSpeedScale : cfg.maxSpeed;
  const speedCap = ai.freezeTimer > 0 ? baseCap * 0.42 : baseCap;
  const maxStep = speedCap * dt;

  if (dist > maxStep && dist > 1e-5) {
    ai.targetX = ai.x + (dx / dist) * maxStep;
    ai.targetY = ai.y + (dy / dist) * maxStep;
  } else {
    ai.targetX = brain.smoothTargetX;
    ai.targetY = brain.smoothTargetY;
  }
}
