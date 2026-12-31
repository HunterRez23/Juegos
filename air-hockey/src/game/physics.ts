import {
  CENTER_X,
  CENTER_Y,
  clampMalletPosition,
  CORNER_R,
  GOAL_BOTTOM,
  GOAL_POSTS,
  GOAL_TOP,
  MALLET_R,
  PUCK_R,
  TABLE_H,
  TABLE_W,
  WIDE_MALLET_R,
} from './table';
import {
  ArenaWorld,
  MalletState,
  PhysicsEvent,
  PlayerSide,
  PowerUpKind,
  PuckState,
  RulesetMode,
} from './types';

const SUBSTEPS = 12; // 720 Hz sub-stepped solver (zero tunneling even on 2200 px/s slapshots!)
export const MAX_PUCK_SPEED = 2150;
export const TURBO_MAX_PUCK_SPEED = 2580;
export const MAX_MALLET_SPEED = 1750;
const RAIL_RESTITUTION = 0.91;
const MALLET_RESTITUTION = 0.95;
const POST_RESTITUTION = 0.89;
const PUCK_PUCK_RESTITUTION = 0.94;
const AIR_DRAG_RATE = 0.24; // Ultra-slick air cushion glide

const ALL_POWERUPS: PowerUpKind[] = [
  'wideMallet',
  'turboPuck',
  'freezeRival',
  'multiPuck',
  'goalShield',
];

export function speedPxToKmh(speedPx: number): number {
  return Math.round(speedPx * 0.088);
}

export function createPuck(id: number, x: number, y: number, vx = 0, vy = 0): PuckState {
  return {
    id,
    x,
    y,
    vx,
    vy,
    radius: PUCK_R,
    spin: 0,
    angle: 0,
    lastTouchedBy: null,
    turboTimer: 0,
    trail: [],
  };
}

export function createMallet(side: PlayerSide): MalletState {
  const startX = side === 1 ? 150 : TABLE_W - 150;
  return {
    side,
    x: startX,
    y: CENTER_Y,
    vx: 0,
    vy: 0,
    targetX: startX,
    targetY: CENTER_Y,
    radius: MALLET_R,
    wideTimer: 0,
    freezeTimer: 0,
    shieldHits: 0,
    hitFlash: 0,
  };
}

export function createArenaWorld(serveTo: PlayerSide | null = null): ArenaWorld {
  const puckX =
    serveTo === 1
      ? CENTER_X - 115
      : serveTo === 2
      ? CENTER_X + 115
      : CENTER_X;
  return {
    pucks: [createPuck(1, puckX, CENTER_Y)],
    mallets: [createMallet(1), createMallet(2)],
    pickups: [],
    powerSpawnTimer: 6.5,
    nextPickupId: 1,
    nextPuckId: 2,
    stallTimer: 0,
  };
}

/**
 * Resets pucks and mallet positions cleanly for a face-off after a goal or new match.
 */
export function resetForFaceOff(world: ArenaWorld, serveTo: PlayerSide | null): void {
  const puckX =
    serveTo === 1
      ? CENTER_X - 125
      : serveTo === 2
      ? CENTER_X + 125
      : CENTER_X;
  world.pucks = [createPuck(1, puckX, CENTER_Y)];
  world.nextPuckId = 2;
  world.stallTimer = 0;

  for (const m of world.mallets) {
    const sx = m.side === 1 ? 150 : TABLE_W - 150;
    m.x = sx;
    m.y = CENTER_Y;
    m.targetX = sx;
    m.targetY = CENTER_Y;
    m.vx = 0;
    m.vy = 0;
    m.hitFlash = 0;
  }
}

function clampSpeed(vx: number, vy: number, maxSpd: number): { vx: number; vy: number } {
  const spd = Math.hypot(vx, vy);
  if (spd > maxSpd && spd > 1e-6) {
    const s = maxSpd / spd;
    return { vx: vx * s, vy: vy * s };
  }
  return { vx, vy };
}

function resolvePuckWallsAndGoals(
  puck: PuckState,
  mallets: [MalletState, MalletState],
  events: PhysicsEvent[],
): { scoredBy: PlayerSide | null } {
  const r = puck.radius;

  // 1. Rounded corner bumpers (4 quadrants) — zero trapped pucks in corners!
  const cornerCenters = [
    { cx: CORNER_R, cy: CORNER_R, qx: -1, qy: -1 },
    { cx: TABLE_W - CORNER_R, cy: CORNER_R, qx: 1, qy: -1 },
    { cx: CORNER_R, cy: TABLE_H - CORNER_R, qx: -1, qy: 1 },
    { cx: TABLE_W - CORNER_R, cy: TABLE_H - CORNER_R, qx: 1, qy: 1 },
  ];
  const maxCornerDist = CORNER_R - r;
  for (const c of cornerCenters) {
    const inQuadX = c.qx < 0 ? puck.x < c.cx : puck.x > c.cx;
    const inQuadY = c.qy < 0 ? puck.y < c.cy : puck.y > c.cy;
    if (inQuadX && inQuadY) {
      const dx = puck.x - c.cx;
      const dy = puck.y - c.cy;
      const d = Math.hypot(dx, dy);
      if (d > maxCornerDist && d > 1e-5) {
        const nx = -dx / d; // inward normal
        const ny = -dy / d;
        puck.x = c.cx + (dx / d) * maxCornerDist;
        puck.y = c.cy + (dy / d) * maxCornerDist;

        const vn = puck.vx * nx + puck.vy * ny;
        if (vn < 0) {
          const tx = -ny;
          const ty = nx;
          const vt = puck.vx * tx + puck.vy * ty;
          const englishKick = -puck.spin * 14 * Math.min(1, -vn / 300);
          const newVn = -vn * RAIL_RESTITUTION;
          const newVt = vt * 0.985 + englishKick;
          puck.vx = nx * newVn + tx * newVt;
          puck.vy = ny * newVn + ty * newVt;
          puck.spin *= 0.65;
          events.push({
            type: 'railHit',
            x: puck.x - nx * r,
            y: puck.y - ny * r,
            intensity: Math.min(1, -vn / 1100),
          });
        }
      }
    }
  }

  // 2. Top & bottom straight rails
  if (puck.y < r) {
    puck.y = r;
    if (puck.vy < 0) {
      const impact = -puck.vy;
      const englishKick = puck.spin * 14 * Math.min(1, impact / 300);
      puck.vy = impact * RAIL_RESTITUTION;
      puck.vx = puck.vx * 0.985 + englishKick;
      puck.spin *= 0.65;
      events.push({
        type: 'railHit',
        x: puck.x,
        y: 0,
        intensity: Math.min(1, impact / 1100),
      });
    }
  } else if (puck.y > TABLE_H - r) {
    puck.y = TABLE_H - r;
    if (puck.vy > 0) {
      const impact = puck.vy;
      const englishKick = -puck.spin * 14 * Math.min(1, impact / 300);
      puck.vy = -impact * RAIL_RESTITUTION;
      puck.vx = puck.vx * 0.985 + englishKick;
      puck.spin *= 0.65;
      events.push({
        type: 'railHit',
        x: puck.x,
        y: TABLE_H,
        intensity: Math.min(1, impact / 1100),
      });
    }
  }

  // 3. Rounded iron goal-post lips (authentic metallic clanks!)
  const postRadius = 7;
  const minPostDist = r + postRadius;
  for (const post of GOAL_POSTS) {
    const dx = puck.x - post.x;
    const dy = puck.y - post.y;
    const d = Math.hypot(dx, dy);
    if (d < minPostDist && d > 1e-5) {
      const nx = dx / d;
      const ny = dy / d;
      puck.x = post.x + nx * minPostDist;
      puck.y = post.y + ny * minPostDist;
      const vn = puck.vx * nx + puck.vy * ny;
      if (vn < 0) {
        puck.vx -= (1 + POST_RESTITUTION) * vn * nx;
        puck.vy -= (1 + POST_RESTITUTION) * vn * ny;
        events.push({
          type: 'postHit',
          x: post.x,
          y: post.y,
          intensity: Math.min(1, -vn / 950),
        });
      }
    }
  }

  // 4. Left & right end walls + goal mouth detection (plus Goal Shield check!)
  const insideGoalY = puck.y > GOAL_TOP + 2 && puck.y < GOAL_BOTTOM - 2;

  if (puck.x < r) {
    if (insideGoalY) {
      // Goal Shield on Player 1's goal blocks 1 shot cleanly!
      if (mallets[0].shieldHits > 0 && puck.vx < 0) {
        mallets[0].shieldHits -= 1;
        puck.x = r + 2;
        puck.vx = Math.max(420, -puck.vx * 0.92);
        events.push({ type: 'shieldBlock', side: 1, x: 4, y: puck.y });
      } else if (puck.x < -r * 0.72) {
        return { scoredBy: 2 };
      }
    } else {
      puck.x = r;
      if (puck.vx < 0) {
        const impact = -puck.vx;
        const englishKick = -puck.spin * 14 * Math.min(1, impact / 300);
        puck.vx = impact * RAIL_RESTITUTION;
        puck.vy = puck.vy * 0.985 + englishKick;
        puck.spin *= 0.65;
        events.push({
          type: 'railHit',
          x: 0,
          y: puck.y,
          intensity: Math.min(1, impact / 1100),
        });
      }
    }
  } else if (puck.x > TABLE_W - r) {
    if (insideGoalY) {
      // Goal Shield on Player 2's goal blocks 1 shot cleanly!
      if (mallets[1].shieldHits > 0 && puck.vx > 0) {
        mallets[1].shieldHits -= 1;
        puck.x = TABLE_W - r - 2;
        puck.vx = -Math.max(420, puck.vx * 0.92);
        events.push({ type: 'shieldBlock', side: 2, x: TABLE_W - 4, y: puck.y });
      } else if (puck.x > TABLE_W + r * 0.72) {
        return { scoredBy: 1 };
      }
    } else {
      puck.x = TABLE_W - r;
      if (puck.vx > 0) {
        const impact = puck.vx;
        const englishKick = puck.spin * 14 * Math.min(1, impact / 300);
        puck.vx = -impact * RAIL_RESTITUTION;
        puck.vy = puck.vy * 0.985 + englishKick;
        puck.spin *= 0.65;
        events.push({
          type: 'railHit',
          x: TABLE_W,
          y: puck.y,
          intensity: Math.min(1, impact / 1100),
        });
      }
    }
  }

  return { scoredBy: null };
}

function resolveMalletPuckCollision(
  mallet: MalletState,
  puck: PuckState,
  events: PhysicsEvent[],
): void {
  const dx = puck.x - mallet.x;
  const dy = puck.y - mallet.y;
  const minDist = mallet.radius + puck.radius;
  const distSq = dx * dx + dy * dy;
  if (distSq >= minDist * minDist) return;

  let dist = Math.sqrt(distSq);
  let nx: number;
  let ny: number;
  if (dist < 1e-4) {
    nx = mallet.side === 1 ? 1 : -1;
    ny = 0;
    dist = 1;
  } else {
    nx = dx / dist;
    ny = dy / dist;
  }

  // Separate puck cleanly out of mallet overlap (push puck outward so mallet stays glued to player hand)
  const overlap = minDist - dist;
  puck.x += nx * (overlap + 0.35);
  puck.y += ny * (overlap + 0.35);

  const rvx = puck.vx - mallet.vx;
  const rvy = puck.vy - mallet.vy;
  const velAlongNormal = rvx * nx + rvy * ny;

  // Compute mallet strike velocity transfer & glancing English slice spin!
  if (velAlongNormal < 0) {
    const malletSpeed = Math.hypot(mallet.vx, mallet.vy);
    const impulse = -(1 + MALLET_RESTITUTION) * velAlongNormal;
    // Slight extra pop when actively striking forward into the puck
    const strikeBoost = malletSpeed > 180 ? Math.min(1.16, 1 + malletSpeed / 4200) : 1.0;

    puck.vx += nx * impulse * strikeBoost;
    puck.vy += ny * impulse * strikeBoost;

    // Tangential slice imparts authentic English spin (curves rail rebounds slightly!)
    const tx = -ny;
    const ty = nx;
    const relTan = rvx * tx + rvy * ty;
    puck.vx -= tx * relTan * 0.14;
    puck.vy -= ty * relTan * 0.14;
    puck.spin = Math.max(-12, Math.min(12, puck.spin * 0.4 - relTan * 0.011));

    // Turbo Puck power-up supercharges outgoing shot!
    if (puck.turboTimer > 0) {
      puck.vx *= 1.18;
      puck.vy *= 1.18;
    }

    const cap = puck.turboTimer > 0 ? TURBO_MAX_PUCK_SPEED : MAX_PUCK_SPEED;
    const clamped = clampSpeed(puck.vx, puck.vy, cap);
    puck.vx = clamped.vx;
    puck.vy = clamped.vy;
    puck.lastTouchedBy = mallet.side;
    mallet.hitFlash = 1;

    const outSpeed = Math.hypot(puck.vx, puck.vy);
    const impactMag = Math.max(-velAlongNormal, malletSpeed * 0.65);
    events.push({
      type: 'malletHit',
      side: mallet.side,
      x: mallet.x + nx * mallet.radius,
      y: mallet.y + ny * mallet.radius,
      intensity: Math.min(1, impactMag / 1150),
      speedKmh: speedPxToKmh(outSpeed),
    });
  } else if (overlap > 1.2) {
    // Anti-pinch nudge if puck is squeezed gently against a wall by a slow mallet
    const push = Math.max(140, Math.hypot(mallet.vx, mallet.vy) * 0.5);
    puck.vx += nx * push * 0.45;
    puck.vy += ny * push * 0.45;
  }
}

function applyPowerUpEffect(
  world: ArenaWorld,
  kind: PowerUpKind,
  side: PlayerSide,
  triggerPuck: PuckState,
): void {
  const ownMallet = world.mallets[side - 1];
  const rivalMallet = world.mallets[side === 1 ? 1 : 0];

  if (kind === 'wideMallet') {
    ownMallet.wideTimer = 9.0;
  } else if (kind === 'turboPuck') {
    triggerPuck.turboTimer = 6.5;
    const spd = Math.hypot(triggerPuck.vx, triggerPuck.vy);
    if (spd > 60) {
      const boost = Math.min(TURBO_MAX_PUCK_SPEED, spd * 1.32) / spd;
      triggerPuck.vx *= boost;
      triggerPuck.vy *= boost;
    }
  } else if (kind === 'freezeRival') {
    rivalMallet.freezeTimer = 4.5;
  } else if (kind === 'goalShield') {
    ownMallet.shieldHits = Math.min(2, ownMallet.shieldHits + 1);
  } else if (kind === 'multiPuck' && world.pucks.length < 3) {
    const baseAngle = Math.atan2(triggerPuck.vy, triggerPuck.vx);
    const baseSpd = Math.max(540, Math.hypot(triggerPuck.vx, triggerPuck.vy) * 0.92);
    const splitAngle = baseAngle + (Math.random() < 0.5 ? 0.52 : -0.52);
    const nx = Math.cos(splitAngle);
    const ny = Math.sin(splitAngle);
    const clone = createPuck(
      world.nextPuckId++,
      Math.max(PUCK_R + 8, Math.min(TABLE_W - PUCK_R - 8, triggerPuck.x + nx * 16)),
      Math.max(PUCK_R + 8, Math.min(TABLE_H - PUCK_R - 8, triggerPuck.y + ny * 16)),
      nx * baseSpd,
      ny * baseSpd,
    );
    clone.lastTouchedBy = side;
    world.pucks.push(clone);
  }
}

/**
 * Advances the entire Air Hockey arena by `dt` using 12 high-precision sub-steps (720 Hz),
 * handling smooth mallet tracking, elastic collisions, rounded corners, goal shields,
 * optional arcade power-ups, and clean goal detection.
 */
export function stepAirHockeyPhysics(
  world: ArenaWorld,
  dt: number,
  ruleset: RulesetMode,
): PhysicsEvent[] {
  const events: PhysicsEvent[] = [];
  const subDt = dt / SUBSTEPS;

  // Update power-up timers & mallet radii smoothly
  for (const m of world.mallets) {
    if (m.wideTimer > 0) m.wideTimer = Math.max(0, m.wideTimer - dt);
    if (m.freezeTimer > 0) m.freezeTimer = Math.max(0, m.freezeTimer - dt);
    if (m.hitFlash > 0) m.hitFlash = Math.max(0, m.hitFlash - dt * 5.2);
    const goalRadius = m.wideTimer > 0 ? WIDE_MALLET_R : MALLET_R;
    m.radius += (goalRadius - m.radius) * Math.min(1, dt * 14);
  }

  for (const p of world.pucks) {
    if (p.turboTimer > 0) p.turboTimer = Math.max(0, p.turboTimer - dt);
  }

  // Spawn & decay Arcade Power-Ups cleanly in the center neutral band
  if (ruleset === 'arcade') {
    world.powerSpawnTimer -= dt;
    if (world.powerSpawnTimer <= 0 && world.pickups.length < 2) {
      world.powerSpawnTimer = 7.5 + Math.random() * 4.5;
      const kind = ALL_POWERUPS[Math.floor(Math.random() * ALL_POWERUPS.length)];
      const px = CENTER_X + (Math.random() - 0.5) * 280;
      const py = 95 + Math.random() * (TABLE_H - 190);
      world.pickups.push({
        id: world.nextPickupId++,
        kind,
        x: px,
        y: py,
        radius: 22,
        life: 11,
        maxLife: 11,
      });
    }
    for (let i = world.pickups.length - 1; i >= 0; i -= 1) {
      world.pickups[i].life -= dt;
      if (world.pickups[i].life <= 0) {
        world.pickups.splice(i, 1);
      }
    }
  } else if (world.pickups.length > 0) {
    world.pickups = [];
  }

  // Track frame-level mallet start positions so we interpolate cleanly across all 12 substeps!
  const malletStart: [{ x: number; y: number }, { x: number; y: number }] = [
    { x: world.mallets[0].x, y: world.mallets[0].y },
    { x: world.mallets[1].x, y: world.mallets[1].y },
  ];
  const malletEnd: [{ x: number; y: number }, { x: number; y: number }] = [
    { x: world.mallets[0].x, y: world.mallets[0].y },
    { x: world.mallets[1].x, y: world.mallets[1].y },
  ];

  for (let i = 0; i < 2; i += 1) {
    const m = world.mallets[i];
    const clampedTarget = clampMalletPosition(m.side, m.targetX, m.targetY, m.radius);
    const maxStepSpeed = m.freezeTimer > 0 ? MAX_MALLET_SPEED * 0.42 : MAX_MALLET_SPEED;
    const maxMove = maxStepSpeed * dt;
    const dx = clampedTarget.x - m.x;
    const dy = clampedTarget.y - m.y;
    const dist = Math.hypot(dx, dy);

    let nextX = clampedTarget.x;
    let nextY = clampedTarget.y;
    if (dist > maxMove && dist > 1e-5) {
      nextX = m.x + (dx / dist) * maxMove;
      nextY = m.y + (dy / dist) * maxMove;
    }
    const safeNext = clampMalletPosition(m.side, nextX, nextY, m.radius);
    malletEnd[i] = safeNext;

    // Smooth instantaneous mallet velocity so strikes feel punchy & consistent across frame rates
    const rawVx = (safeNext.x - m.x) / Math.max(1e-4, dt);
    const rawVy = (safeNext.y - m.y) / Math.max(1e-4, dt);
    m.vx = m.vx * 0.25 + rawVx * 0.75;
    m.vy = m.vy * 0.25 + rawVy * 0.75;
  }

  let goalTriggered = false;

  for (let step = 0; step < SUBSTEPS && !goalTriggered; step += 1) {
    const frac = (step + 1) / SUBSTEPS;

    // Interpolate mallets smoothly through the substep so fast swings never tunnel past the puck!
    for (let i = 0; i < 2; i += 1) {
      const m = world.mallets[i];
      m.x = malletStart[i].x + (malletEnd[i].x - malletStart[i].x) * frac;
      m.y = malletStart[i].y + (malletEnd[i].y - malletStart[i].y) * frac;
    }

    // Advance pucks with air-cushion glide & spin
    for (let pi = world.pucks.length - 1; pi >= 0; pi -= 1) {
      const p = world.pucks[pi];
      p.x += p.vx * subDt;
      p.y += p.vy * subDt;
      p.angle += p.spin * subDt * 2.2;

      const drag = Math.exp(-AIR_DRAG_RATE * subDt);
      p.vx *= drag;
      p.vy *= drag;
      p.spin *= Math.exp(-0.85 * subDt);
      if (Math.hypot(p.vx, p.vy) < 4) {
        p.vx = 0;
        p.vy = 0;
      }

      // Resolve mallet hits first, then rails/posts/goals
      resolveMalletPuckCollision(world.mallets[0], p, events);
      resolveMalletPuckCollision(world.mallets[1], p, events);

      const wallRes = resolvePuckWallsAndGoals(p, world.mallets, events);
      if (wallRes.scoredBy !== null) {
        const scoreSpeed = speedPxToKmh(Math.hypot(p.vx, p.vy));
        events.push({
          type: 'goal',
          scorer: wallRes.scoredBy,
          speedKmh: scoreSpeed,
          x: wallRes.scoredBy === 1 ? TABLE_W : 0,
          y: Math.max(GOAL_TOP + 12, Math.min(GOAL_BOTTOM - 12, p.y)),
        });
        world.pucks.splice(pi, 1);
        // If that was the last puck (or classic 1-puck mode), pause cleanly for the goal celebration!
        if (world.pucks.length === 0) {
          goalTriggered = true;
          break;
        }
      }
    }

    if (goalTriggered) break;

    // Puck-to-puck elastic collisions (when Multi-Puck is active)
    for (let i = 0; i < world.pucks.length; i += 1) {
      for (let j = i + 1; j < world.pucks.length; j += 1) {
        const a = world.pucks[i];
        const b = world.pucks[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minD = a.radius + b.radius;
        const dSq = dx * dx + dy * dy;
        if (dSq < minD * minD && dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          const nx = dx / d;
          const ny = dy / d;
          const pen = (minD - d) * 0.5;
          a.x -= nx * pen;
          a.y -= ny * pen;
          b.x += nx * pen;
          b.y += ny * pen;

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const vn = rvx * nx + rvy * ny;
          if (vn < 0) {
            const jImp = (-(1 + PUCK_PUCK_RESTITUTION) * vn) * 0.5;
            a.vx -= jImp * nx;
            a.vy -= jImp * ny;
            b.vx += jImp * nx;
            b.vy += jImp * ny;
            events.push({
              type: 'puckHit',
              x: (a.x + b.x) * 0.5,
              y: (a.y + b.y) * 0.5,
              intensity: Math.min(1, -vn / 950),
            });
          }
        }
      }
    }
  }

  // Record puck motion trails & check Arcade Power-Up pickups once per frame
  for (const p of world.pucks) {
    const spd = Math.hypot(p.vx, p.vy);
    if (spd > 280) {
      p.trail.unshift({ x: p.x, y: p.y });
      const maxTrail = p.turboTimer > 0 ? 15 : 10;
      if (p.trail.length > maxTrail) p.trail.length = maxTrail;
    } else if (p.trail.length > 0) {
      p.trail.pop();
    }

    // Power-up collision
    for (let i = world.pickups.length - 1; i >= 0; i -= 1) {
      const pu = world.pickups[i];
      if (Math.hypot(p.x - pu.x, p.y - pu.y) <= p.radius + pu.radius) {
        const owner: PlayerSide = p.lastTouchedBy ?? (p.vx >= 0 ? 1 : 2);
        applyPowerUpEffect(world, pu.kind, owner, p);
        events.push({
          type: 'powerUp',
          kind: pu.kind,
          side: owner,
          x: pu.x,
          y: pu.y,
        });
        world.pickups.splice(i, 1);
      }
    }
  }

  // Gentle anti-stall air jet if a puck somehow dies completely on the center line unreachable
  if (world.pucks.length === 1) {
    const p = world.pucks[0];
    const nearCenterLine = Math.abs(p.x - CENTER_X) < 16;
    if (Math.hypot(p.vx, p.vy) < 18 && nearCenterLine) {
      world.stallTimer += dt;
      if (world.stallTimer > 1.8) {
        p.vx = (Math.random() < 0.5 ? -1 : 1) * 190;
        p.vy = (Math.random() - 0.5) * 110;
        world.stallTimer = 0;
      }
    } else {
      world.stallTimer = 0;
    }
  }

  return events;
}
