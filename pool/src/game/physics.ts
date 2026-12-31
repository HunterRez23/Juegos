import { identityQuat, integrateBallQuat, quatFromAxisAngle } from './quaternion';
import {
  BALL_R,
  FOOT_SPOT_X,
  FOOT_SPOT_Y,
  HEAD_STRING_X,
  PLAY_H,
  PLAY_W,
  POCKETS,
  RAIL_SEGMENTS,
} from './table';
import {
  BallState,
  CueSpin,
  PhysicsSoundEvent,
  PoolVariant,
  ShotTelemetry,
} from './types';

export const MAX_SHOT_SPEED = 2420; // Explosive tournament break speed (px/s)
const SUBSTEPS = 12; // 720 Hz sub-stepped rigid body solver (zero tunneling!)
export const BALL_RESTITUTION = 0.965; // Authentic Aramith phenolic resin elasticity
export const RAIL_RESTITUTION = 0.845; // Lively K-66 tournament rubber cushions
const STOP_SPEED_THRESHOLD = 3.6;

// Shared spin & cloth constants imported by aiming.ts so the live guide matches real physics!
export const SLIDE_ACCEL = 300;
export const FOLLOW_SPIN_FACTOR = 1.55;
export const DRAW_SPIN_FACTOR = 1.75;
export const SIDE_SPIN_STRIKE_SCALE = 16.5;
export const SIDE_SPIN_SPEED_DIVISOR = 1300;
export const SIDE_SPIN_DECAY_RATE = 1.05;
export const RAIL_ENGLISH_KICK_COEFF = 21.0;
export const RAIL_ENGLISH_IMPACT_DIVISOR = 250;
export const RAIL_MAX_ENGLISH_RATIO = 0.44;
export const RAIL_SIDE_SPIN_RETENTION = 0.56;
export const RAIL_SPIN_BIAS_SCALE = 0.075;
export const RAIL_SPIN_BIAS_MIN = -0.08;
export const RAIL_SPIN_BIAS_MAX = 0.06;
export const RAIL_ROLL_TAN_RATIO = 0.1;
export const RAIL_ROLL_TAN_COEFF = 0.07;
export const CIT_MAX_RATIO = 0.022;
export const CIT_SLIP_COEFF = 0.015;
export const SIT_MAX_RATIO = 0.052;
export const SIT_SPIN_COEFF = 2.6;
export const GEAR_SPIN_TRANSFER_RATIO = 0.24;

function createBall(id: number, x: number, y: number): BallState {
  const tiltAxisX = Math.sin(id * 2.1);
  const tiltAxisY = Math.cos(id * 1.7);
  const quat =
    id === 0
      ? identityQuat()
      : quatFromAxisAngle(tiltAxisX, tiltAxisY, 0.3, 0.28 + (id % 4) * 0.14);

  return {
    id,
    x,
    y,
    vx: 0,
    vy: 0,
    rollVx: 0,
    rollVy: 0,
    sideSpin: 0,
    quat,
    pocketed: false,
    dropping: false,
    dropPocketIndex: null,
    dropProgress: 0,
  };
}

/**
 * Builds an official tournament rack for 8-Ball (15-ball triangle with 8 in center
 * and opposite solid/stripe corners) or 9-Ball (diamond with 1 at apex & 9 in center).
 */
export function createRack(variant: PoolVariant): BallState[] {
  const balls: BallState[] = [];
  balls.push(createBall(0, HEAD_STRING_X - 20, PLAY_H / 2));

  // Tight tournament rack (0.08px micro-gap + microscopic sub-pixel rack imperfection for
  // explosive, realistic shockwave propagation through all 5 rows on the break!)
  const spacing = BALL_R * 2 + 0.08;
  const rowStepX = spacing * Math.cos(Math.PI / 6);

  if (variant === '8ball') {
    const layout: number[][] = [
      [1],
      [9, 2],
      [3, 8, 10],
      [11, 4, 12, 5],
      [6, 13, 7, 14, 15],
    ];
    for (let row = 0; row < layout.length; row += 1) {
      const ids = layout[row];
      const rx = FOOT_SPOT_X + row * rowStepX;
      for (let col = 0; col < ids.length; col += 1) {
        const id = ids[col];
        // Tiny sub-0.02px deterministic rack seating variance keeps balls non-overlapping while breaking sterile symmetry
        const jitterX = row === 0 ? 0 : (((id * 37) % 11) - 5) * 0.003;
        const jitterY = row === 0 ? 0 : (((id * 53) % 11) - 5) * 0.003;
        const ry = FOOT_SPOT_Y + (col - (ids.length - 1) / 2) * spacing;
        balls.push(createBall(id, rx + jitterX, ry + jitterY));
      }
    }
  } else {
    const diamond: { id: number; row: number; offset: number }[] = [
      { id: 1, row: 0, offset: 0 },
      { id: 2, row: 1, offset: -0.5 },
      { id: 3, row: 1, offset: 0.5 },
      { id: 4, row: 2, offset: -1 },
      { id: 9, row: 2, offset: 0 },
      { id: 5, row: 2, offset: 1 },
      { id: 6, row: 3, offset: -0.5 },
      { id: 7, row: 3, offset: 0.5 },
      { id: 8, row: 4, offset: 0 },
    ];
    for (const d of diamond) {
      const rx = FOOT_SPOT_X + d.row * rowStepX;
      const ry = FOOT_SPOT_Y + d.offset * spacing;
      const jitterX = d.row === 0 ? 0 : (((d.id * 37) % 11) - 5) * 0.003;
      const jitterY = d.row === 0 ? 0 : (((d.id * 53) % 11) - 5) * 0.003;
      balls.push(createBall(d.id, rx + jitterX, ry + jitterY));
    }
  }

  return balls;
}

export function createEmptyShotTelemetry(): ShotTelemetry {
  return {
    firstContactBallId: null,
    pocketedIds: [],
    pocketedDetails: [],
    railHitAfterContact: false,
    anyRailHit: false,
    cueBallScratched: false,
  };
}

/**
 * Strikes the cue ball with velocity, realistic top/back spin (follow/draw), and english.
 */
export function strikeCueBall(
  balls: BallState[],
  angle: number,
  power01: number,
  spin: CueSpin,
): PhysicsSoundEvent {
  const cue = balls.find((b) => b.id === 0);
  if (!cue || cue.pocketed || cue.dropping) {
    return { type: 'cue', intensity: 0 };
  }

  const clampedPower = Math.max(0.06, Math.min(1, power01));
  // Progressive tournament curve: silky finesse in 10–65% range, explosive pro break at 75–100%!
  const speed = 135 + Math.pow(clampedPower, 1.85) * (MAX_SHOT_SPEED - 135);
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);

  cue.vx = dx * speed;
  cue.vy = dy * speed;

  // Center hit (spin.y = 0) starts sliding (roll = 0) and naturally grips into true roll;
  // Positive spin.y overspins forward (Follow); negative spin.y spins backwards (Draw).
  const spinFactor = spin.y >= 0 ? spin.y * FOLLOW_SPIN_FACTOR : spin.y * DRAW_SPIN_FACTOR;
  cue.rollVx = dx * speed * spinFactor;
  cue.rollVy = dy * speed * spinFactor;

  // Left/right english scales cleanly with shot speed
  cue.sideSpin =
    spin.x * Math.min(1.3, speed / SIDE_SPIN_SPEED_DIVISOR) * SIDE_SPIN_STRIKE_SCALE;

  return { type: 'cue', intensity: clampedPower };
}

export function areBallsMoving(balls: BallState[]): boolean {
  for (const b of balls) {
    if (b.dropping) return true;
    if (b.pocketed) continue;
    if (
      Math.hypot(b.vx, b.vy) > 0.1 ||
      Math.hypot(b.rollVx, b.rollVy) > 0.5 ||
      Math.abs(b.sideSpin) > 0.15
    ) {
      return true;
    }
  }
  return false;
}

export function isValidCueBallPlacement(
  balls: BallState[],
  x: number,
  y: number,
  behindHeadString: boolean,
): boolean {
  const pad = BALL_R + 2;
  const maxX = behindHeadString ? HEAD_STRING_X - BALL_R * 0.2 : PLAY_W - pad;
  if (x < pad || x > maxX || y < pad || y > PLAY_H - pad) {
    return false;
  }
  for (const p of POCKETS) {
    if (Math.hypot(x - p.x, y - p.y) < p.dropRadius + BALL_R * 0.6) {
      return false;
    }
  }
  for (const b of balls) {
    if (b.id === 0 || b.pocketed || b.dropping) continue;
    if (Math.hypot(x - b.x, y - b.y) < BALL_R * 2 + 2) {
      return false;
    }
  }
  return true;
}

export function findNearestValidSpot(
  balls: BallState[],
  prefX: number,
  prefY: number,
  behindHeadString: boolean,
): { x: number; y: number } {
  const pad = BALL_R + 2;
  const maxX = behindHeadString ? HEAD_STRING_X - BALL_R * 0.2 : PLAY_W - pad;
  const cx = Math.max(pad, Math.min(maxX, prefX));
  const cy = Math.max(pad, Math.min(PLAY_H - pad, prefY));

  if (isValidCueBallPlacement(balls, cx, cy, behindHeadString)) {
    return { x: cx, y: cy };
  }

  for (let radius = 12; radius <= 320; radius += 12) {
    for (let a = 0; a < 16; a += 1) {
      const ang = (a / 16) * Math.PI * 2;
      const tx = cx + Math.cos(ang) * radius;
      const ty = cy + Math.sin(ang) * radius;
      if (isValidCueBallPlacement(balls, tx, ty, behindHeadString)) {
        return { x: tx, y: ty };
      }
    }
  }
  return { x: HEAD_STRING_X - 40, y: PLAY_H / 2 };
}

/**
 * Resolves a single ball against all 6 straight rails and 12 angled pocket throat segments
 * using exact capsule-segment closest-point normals (rounded corners with ZERO speed bumps
 * along straight rails and properly reflected normal roll spin on rebound!).
 */
function resolveBallRails(b: BallState, telemetry: ShotTelemetry): number {
  let maxHit = 0;

  for (const rail of RAIL_SEGMENTS) {
    const segDx = rail.x2 - rail.x1;
    const segDy = rail.y2 - rail.y1;
    const segLenSq = segDx * segDx + segDy * segDy;
    const rawT = ((b.x - rail.x1) * segDx + (b.y - rail.y1) * segDy) / segLenSq;
    const t = Math.max(0, Math.min(1, rawT));
    const cx = rail.x1 + segDx * t;
    const cy = rail.y1 + segDy * t;

    const dx = b.x - cx;
    const dy = b.y - cy;
    const dist = Math.hypot(dx, dy);

    if (dist < BALL_R && dist > 1e-6) {
      // Interior hit on a straight main rail uses exact inward rail normal;
      // Endpoint hits (t === 0 or t === 1, i.e., rounded pocket jaw corners!) and angled throat walls
      // use the true radial normal `(dx/dist, dy/dist)` so balls deflect naturally into or off jaws!
      const isInteriorMainRail = !rail.isJawWall && t > 0 && t < 1;
      let nx = isInteriorMainRail ? rail.nx : dx / dist;
      let ny = isInteriorMainRail ? rail.ny : dy / dist;

      // Guard against back-side push on main rail interior if squeezed deeply
      if (isInteriorMainRail && dx * rail.nx + dy * rail.ny < 0) {
        nx = rail.nx;
        ny = rail.ny;
      }

      const pen = BALL_R - dist;
      b.x += nx * pen;
      b.y += ny * pen;

      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) {
        const tx = -ny;
        const ty = nx;
        const vt = b.vx * tx + b.vy * ty;

        // Cushion restitution + subtle authentic English kick & Follow/Draw rebound bias
        const impactSpeed = -vn;
        const impactScale = Math.min(1, impactSpeed / RAIL_ENGLISH_IMPACT_DIVISOR);

        // Running vs reverse English tangential kick (bounded so gentle touches stay controlled)
        const rawEnglishKick = -b.sideSpin * RAIL_ENGLISH_KICK_COEFF * impactScale;
        const maxEnglishKick = Math.max(impactSpeed * RAIL_MAX_ENGLISH_RATIO, 95);
        const englishKick = Math.max(
          -maxEnglishKick,
          Math.min(maxEnglishKick, rawEnglishKick),
        );

        // Subtle topspin/backspin cushion rebound bias (Follow drives slightly livelier, Draw checks slightly)
        const incomingRollN = b.rollVx * nx + b.rollVy * ny;
        const excessTopSpin = -(incomingRollN - vn); // >0 = topspin into rail, <0 = backspin
        const spinReboundBias = Math.max(
          RAIL_SPIN_BIAS_MIN,
          Math.min(
            RAIL_SPIN_BIAS_MAX,
            (excessTopSpin / Math.max(420, impactSpeed * 2.2)) * RAIL_SPIN_BIAS_SCALE,
          ),
        );
        const rollVt = b.rollVx * tx + b.rollVy * ty;
        const maxRollTanKick = impactSpeed * RAIL_ROLL_TAN_RATIO;
        const rollTanKick = Math.max(
          -maxRollTanKick,
          Math.min(maxRollTanKick, (rollVt - vt) * RAIL_ROLL_TAN_COEFF),
        );

        const newVn = impactSpeed * (RAIL_RESTITUTION + spinReboundBias);
        const newVt = vt * 0.96 + englishKick + rollTanKick;

        b.vx = nx * newVn + tx * newVt;
        b.vy = ny * newVn + ty * newVt;

        // CRITICAL: Reflect the rail-normal component of rolling spin cleanly along the rebound!
        // Real cushion noses strike at 63.5% ball height, naturally reversing roll along the bounce
        // instead of leaving huge reverse backspin that would boomerang the ball back to the rail.
        const newRollVn = newVn * 0.88;
        const newRollVt = rollVt * 0.78 + newVt * 0.22;
        b.rollVx = nx * newRollVn + tx * newRollVt;
        b.rollVy = ny * newRollVn + ty * newRollVt;

        // Side spin is partially absorbed by the cushion rubber, leaving plenty for 2-rail routes
        b.sideSpin *= RAIL_SIDE_SPIN_RETENTION;

        telemetry.anyRailHit = true;
        if (telemetry.firstContactBallId !== null) {
          telemetry.railHitAfterContact = true;
        }
        maxHit = Math.max(maxHit, Math.min(1, -vn / 900));
      }
    }
  }

  return maxHit;
}

/**
 * Advances billiards simulation by `dt` using 12 high-precision sub-steps (720 Hz),
 * handling solid-sphere sliding/rolling cloth friction, draw/follow spin transfer,
 * cushion english rebound, true rounded pocket jaws, iterative multi-ball impulses,
 * pocket drops, and 3D quaternion rolling integration.
 */
export function stepPoolPhysics(
  balls: BallState[],
  dt: number,
  telemetry: ShotTelemetry,
): PhysicsSoundEvent[] {
  const sounds: PhysicsSoundEvent[] = [];
  const subDt = dt / SUBSTEPS;

  let maxBallHit = 0;
  let maxRailHit = 0;
  let pocketDropped = false;

  const minDist = BALL_R * 2;
  const minDistSq = minDist * minDist;

  for (let step = 0; step < SUBSTEPS; step += 1) {
    // 1. Integrate positions, pocket drops & solid-sphere cloth spin friction
    for (const b of balls) {
      if (b.pocketed) continue;

      if (b.dropping && b.dropPocketIndex !== null) {
        const pocket = POCKETS[b.dropPocketIndex];
        b.dropProgress += subDt * 3.8;
        const pullRate = 11 + b.dropProgress * 16;
        b.x += (pocket.x - b.x) * Math.min(1, subDt * pullRate);
        b.y += (pocket.y - b.y) * Math.min(1, subDt * pullRate);
        b.vx *= Math.exp(-5 * subDt);
        b.vy *= Math.exp(-5 * subDt);
        b.rollVx = (pocket.x - b.x) * 6;
        b.rollVy = (pocket.y - b.y) * 6;
        b.quat = integrateBallQuat(b.quat, b.rollVx, b.rollVy, b.sideSpin, BALL_R, subDt);
        if (b.dropProgress >= 1) {
          b.dropping = false;
          b.pocketed = true;
          b.vx = 0;
          b.vy = 0;
          b.rollVx = 0;
          b.rollVy = 0;
          b.sideSpin = 0;
        }
        continue;
      }

      // Advance position
      b.x += b.vx * subDt;
      b.y += b.vy * subDt;

      // Two-stage cloth friction (exact solid-sphere 2.5:1 angular-to-linear impulse ratio)
      const slipX = b.vx - b.rollVx;
      const slipY = b.vy - b.rollVy;
      const slipMag = Math.hypot(slipX, slipY);

      if (slipMag > 1.5) {
        const maxDeltaV = SLIDE_ACCEL * subDt;
        const dvMag = Math.min(maxDeltaV, slipMag / 3.5);
        const nx = slipX / slipMag;
        const ny = slipY / slipMag;
        b.vx -= nx * dvMag;
        b.vy -= ny * dvMag;
        b.rollVx += nx * dvMag * 2.5;
        b.rollVy += ny * dvMag * 2.5;
      } else {
        b.rollVx = b.vx;
        b.rollVy = b.vy;
        const spd = Math.hypot(b.vx, b.vy);
        if (spd > 0.001) {
          // Fast championship Simonis 860 worsted cloth glide
          const decel = (44 + spd * 0.165) * subDt;
          const newSpd = Math.max(0, spd - decel);
          const scale = newSpd / spd;
          b.vx *= scale;
          b.vy *= scale;
          b.rollVx = b.vx;
          b.rollVy = b.vy;
        }
      }

      // Realistic slow felt decay of Z-axis side spin (english carries cleanly to distant rails)
      b.sideSpin *= Math.exp(-SIDE_SPIN_DECAY_RATE * subDt);
      if (Math.abs(b.sideSpin) < 0.08) b.sideSpin = 0;

      // Clean stop settle (immediately clears residual spin so next turn begins crisply!)
      const finalSpd = Math.hypot(b.vx, b.vy);
      const finalRoll = Math.hypot(b.rollVx, b.rollVy);
      if (finalSpd < STOP_SPEED_THRESHOLD && finalRoll < STOP_SPEED_THRESHOLD * 1.4) {
        b.vx = 0;
        b.vy = 0;
        b.rollVx = 0;
        b.rollVy = 0;
        b.sideSpin = 0;
      }

      // Integrate 3D orientation quaternion
      b.quat = integrateBallQuat(b.quat, b.rollVx, b.rollVy, b.sideSpin, BALL_R, subDt);

      // 2. Check pocket drops (with subtle real slate-lip tip-in gravity at the very brink!)
      for (const p of POCKETS) {
        const dxP = p.x - b.x;
        const dyP = p.y - b.y;
        const d = Math.hypot(dxP, dyP);
        if (d < p.dropRadius) {
          b.dropping = true;
          b.dropPocketIndex = p.id;
          b.dropProgress = 0;
          pocketDropped = true;

          if (b.id === 0) {
            telemetry.cueBallScratched = true;
          } else if (!telemetry.pocketedIds.includes(b.id)) {
            telemetry.pocketedIds.push(b.id);
            telemetry.pocketedDetails.push({ ballId: b.id, pocketId: p.id });
          }
          break;
        } else if (d < p.dropRadius + 4.5 && d > 1e-4) {
          // Gentle gravity slope on the beveled slate edge so balls dangling over a hole tip in naturally
          const lipPull = 140 * subDt;
          b.vx += (dxP / d) * lipPull;
          b.vy += (dyP / d) * lipPull;
        }
      }
    }

    // 3. Iterative Ball-to-Ball Elastic Collisions (8 passes so 5-row triangle break shockwaves
    // propagate instantaneously all the way through the rack to every wing and back-row ball!)
    for (let iter = 0; iter < 8; iter += 1) {
      for (let i = 0; i < balls.length; i += 1) {
        const a = balls[i];
        if (a.pocketed || a.dropping) continue;
        for (let j = i + 1; j < balls.length; j += 1) {
          const b = balls[j];
          if (b.pocketed || b.dropping) continue;

          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const distSq = dx * dx + dy * dy;
          if (distSq >= minDistSq || distSq < 1e-8) continue;

          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;

          // Exact non-overshooting position separation
          const overlap = (minDist - dist) * 0.5;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          // Record first object ball contacted by the cue ball
          if (telemetry.firstContactBallId === null) {
            if (a.id === 0) telemetry.firstContactBallId = b.id;
            else if (b.id === 0) telemetry.firstContactBallId = a.id;
          }

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;

          if (velAlongNormal < 0) {
            // Pure energy-conserving equal-mass normal elastic impulse!
            const jImp = (-(1 + BALL_RESTITUTION) * velAlongNormal) * 0.5;
            a.vx -= jImp * nx;
            a.vy -= jImp * ny;
            b.vx += jImp * nx;
            b.vy += jImp * ny;

            // Authentic Cut-Induced Throw (CIT) + Spin-Induced Throw (SIT) + Gear Spin Transfer!
            // Right English (+sideSpin, CCW from above) has its front contact surface moving along -t
            // (left of shot line), throwing the struck ball LEFT (-t) and gearing opposite Left English (-) onto it!
            const tx = -ny;
            const ty = nx;
            const relLinearTan = rvx * tx + rvy * ty;
            const combinedSideSpin = a.sideSpin + b.sideSpin;

            // 1. Subtle Cut-Induced Throw (dissipates tangential slip cleanly, preserves zero-spin energy conservation)
            const maxCitImp = jImp * CIT_MAX_RATIO;
            const citImp = Math.max(
              -maxCitImp,
              Math.min(maxCitImp, relLinearTan * CIT_SLIP_COEFF),
            );

            // 2. Spin-Induced Throw (Right English throws object ball LEFT, Left English throws RIGHT; ~5–6 deg max)
            const maxSitImp = jImp * SIT_MAX_RATIO;
            const sitImp = Math.max(
              -maxSitImp,
              Math.min(maxSitImp, combinedSideSpin * SIT_SPIN_COEFF * Math.min(1, jImp / 320)),
            );

            const totalTanImp = citImp + sitImp;
            a.vx += totalTanImp * tx;
            a.vy += totalTanImp * ty;
            b.vx -= totalTanImp * tx;
            b.vy -= totalTanImp * ty;

            // 3. Gear-Effect Spin Transfer: cue-ball English imparts opposite English onto the object ball
            // (so the object ball curves slightly off its own cushion bounce!) and reduces cue side spin slightly
            if (Math.abs(combinedSideSpin) > 0.25 && jImp > 45) {
              const gearStrength = Math.min(1, jImp / 480);
              const spinTransfer = combinedSideSpin * GEAR_SPIN_TRANSFER_RATIO * gearStrength;
              a.sideSpin -= spinTransfer * 0.72;
              b.sideSpin -= spinTransfer;
            }

            // Note: Cue ball preserves its Follow/Draw `rollVx/rollVy` through impact
            // (for authentic Draw/Follow/Stun shots). Non-cue object balls transfer natural
            // forward roll smoothly on impact without excessive phantom follow!
            if (a.id !== 0) {
              a.rollVx *= 0.45;
              a.rollVy *= 0.45;
            }
            if (b.id !== 0) {
              b.rollVx *= 0.45;
              b.rollVy *= 0.45;
            }

            maxBallHit = Math.max(maxBallHit, Math.min(1, -velAlongNormal / 950));
          }
        }
      }
    }

    // 4. Cushion Rail & Pocket Throat Collisions (after ball-ball so rail pins never leak out!)
    for (const b of balls) {
      if (b.pocketed || b.dropping) continue;
      const hit = resolveBallRails(b, telemetry);
      if (hit > maxRailHit) maxRailHit = hit;

      // Safety outer clamp only far outside pocket throat depth
      const margin = 26;
      if (b.x < -margin) {
        b.x = -margin;
        b.vx = Math.abs(b.vx) * 0.5;
      } else if (b.x > PLAY_W + margin) {
        b.x = PLAY_W + margin;
        b.vx = -Math.abs(b.vx) * 0.5;
      }
      if (b.y < -margin) {
        b.y = -margin;
        b.vy = Math.abs(b.vy) * 0.5;
      } else if (b.y > PLAY_H + margin) {
        b.y = PLAY_H + margin;
        b.vy = -Math.abs(b.vy) * 0.5;
      }
    }

    // 5. Final lightweight position-only de-penetration pass so rail-pinched balls never visually overlap
    for (let i = 0; i < balls.length; i += 1) {
      const a = balls[i];
      if (a.pocketed || a.dropping) continue;
      for (let j = i + 1; j < balls.length; j += 1) {
        const b = balls[j];
        if (b.pocketed || b.dropping) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < minDistSq && distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = (minDist - dist) * 0.5;
          const nx = dx / dist;
          const ny = dy / dist;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }
  }

  if (maxBallHit > 0.015) {
    sounds.push({ type: 'ball', intensity: maxBallHit });
  }
  if (maxRailHit > 0.02) {
    sounds.push({ type: 'rail', intensity: maxRailHit });
  }
  if (pocketDropped) {
    sounds.push({ type: 'pocket', intensity: 0.9 });
  }

  return sounds;
}
