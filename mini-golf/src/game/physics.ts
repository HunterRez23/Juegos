import { identityQuat, integrateGolfBallQuat } from './quaternion';
import {
  BallState,
  DeckRect,
  GolfEvent,
  HoleDef,
  MoverDef,
  RectZone,
  Vec2,
} from './types';

export const BALL_R = 0.135;
export const CUP_R = 0.225;
export const MAX_PUTT_SPEED = 11.6; // m/s (crisp tournament drive!)
const SUBSTEPS = 12; // 720 Hz sub-stepped solver (zero wall tunneling!)
const WALL_RESTITUTION = 0.8;
const MOVER_RESTITUTION = 0.88;
const GRASS_FRICTION = 1.45;
const GRASS_LINEAR_DRAG = 0.32;
const SAND_FRICTION = 6.8;
const SAND_LINEAR_DRAG = 2.4;
const SLOPE_GRAVITY = 12.6;
const STOP_SPEED = 0.085;

export interface DeckSample {
  onDeck: boolean;
  y: number;
  slopeAx: number;
  slopeAz: number;
  deckIndex: number;
}

export interface MoverTransform {
  cx: number;
  cz: number;
  angle: number;
  vx: number;
  vz: number;
  angularVel: number;
}

export function getMoverTransform(mover: MoverDef, timeSec: number): MoverTransform {
  const phase = mover.phase ?? 0;
  if (mover.kind === 'slider') {
    const mx = mover.moveX ?? 0;
    const mz = mover.moveZ ?? 0;
    const w = mover.speed;
    const s = Math.sin(timeSec * w + phase);
    const ds = Math.cos(timeSec * w + phase) * w;
    return {
      cx: mover.x + mx * s,
      cz: mover.z + mz * s,
      angle: 0,
      vx: mx * ds,
      vz: mz * ds,
      angularVel: 0,
    };
  }
  if (mover.kind === 'windmill') {
    // Windmill blade sweeps across the doorway sinusoidally on XZ plane (visual tower spins 3D blades in sync!)
    const w = mover.speed;
    const bladeAngle = timeSec * w + phase;
    // Periodically opens and closes the tunnel cleanly like a real spinning 4-blade windmill!
    const sweep = Math.sin(bladeAngle * 2);
    return {
      cx: mover.x + sweep * (mover.halfW * 0.92),
      cz: mover.z,
      angle: 0,
      vx: Math.cos(bladeAngle * 2) * (2 * w) * (mover.halfW * 0.92),
      vz: 0,
      angularVel: 0,
    };
  }
  // 'spinner' rotating bar on XZ plane
  return {
    cx: mover.x,
    cz: mover.z,
    angle: timeSec * mover.speed + phase,
    vx: 0,
    vz: 0,
    angularVel: mover.speed,
  };
}

function evalDeckHeight(deck: DeckRect, x: number, z: number): { y: number; ax: number; az: number } {
  const y0 = deck.yStart ?? 0;
  const y1 = deck.yEnd ?? y0;
  if (!deck.slopeDir || Math.abs(y1 - y0) < 1e-5) {
    return { y: y0, ax: 0, az: 0 };
  }

  let t = 0;
  let gradX = 0;
  let gradZ = 0;

  if (deck.slopeDir === '+x') {
    t = (x - (deck.x - deck.w / 2)) / deck.w;
    gradX = (y1 - y0) / deck.w;
  } else if (deck.slopeDir === '-x') {
    t = ((deck.x + deck.w / 2) - x) / deck.w;
    gradX = -(y1 - y0) / deck.w;
  } else if (deck.slopeDir === '+z') {
    t = (z - (deck.z - deck.d / 2)) / deck.d;
    gradZ = (y1 - y0) / deck.d;
  } else {
    t = ((deck.z + deck.d / 2) - z) / deck.d;
    gradZ = -(y1 - y0) / deck.d;
  }

  const clampedT = Math.max(0, Math.min(1, t));
  return {
    y: y0 + (y1 - y0) * clampedT,
    ax: -gradX * SLOPE_GRAVITY,
    az: -gradZ * SLOPE_GRAVITY,
  };
}

/**
 * Samples the exact elevation and slope gravity vector at `(x, z)` across all decks of a hole.
 */
export function sampleDeck(hole: HoleDef, x: number, z: number): DeckSample {
  let best: DeckSample | null = null;
  const eps = 0.04; // tiny seam tolerance so deck transitions never report false void gaps!
  for (let i = 0; i < hole.decks.length; i += 1) {
    const d = hole.decks[i];
    if (
      x >= d.x - d.w / 2 - eps &&
      x <= d.x + d.w / 2 + eps &&
      z >= d.z - d.d / 2 - eps &&
      z <= d.z + d.d / 2 + eps
    ) {
      const ev = evalDeckHeight(d, x, z);
      if (!best || ev.y >= best.y) {
        best = {
          onDeck: true,
          y: ev.y,
          slopeAx: ev.ax,
          slopeAz: ev.az,
          deckIndex: i,
        };
      }
    }
  }
  return best ?? { onDeck: false, y: -0.6, slopeAx: 0, slopeAz: 0, deckIndex: -1 };
}

function insideRect(zone: RectZone, x: number, z: number, pad = 0): boolean {
  return (
    x >= zone.x - zone.w / 2 - pad &&
    x <= zone.x + zone.w / 2 + pad &&
    z >= zone.z - zone.d / 2 - pad &&
    z <= zone.z + zone.d / 2 + pad
  );
}

export function createBallAtTee(hole: HoleDef): BallState {
  const sample = sampleDeck(hole, hole.tee.x, hole.tee.z);
  return {
    x: hole.tee.x,
    y: sample.onDeck ? sample.y : 0,
    z: hole.tee.z,
    vx: 0,
    vz: 0,
    quat: identityQuat(),
    inCup: false,
    cupDropProgress: 0,
    lastSafeX: hole.tee.x,
    lastSafeZ: hole.tee.z,
    portalCooldown: 0,
    outOfBoundsTimer: 0,
  };
}

export function strikeGolfBall(
  ball: BallState,
  angle: number,
  power01: number,
): GolfEvent {
  const clamped = Math.max(0.05, Math.min(1, power01));
  // Progressive curve: silky short-putt touch at 10-45%, strong uphill/bank drive at 70-100%
  const speed = 0.7 + Math.pow(clamped, 1.55) * (MAX_PUTT_SPEED - 0.7);
  ball.lastSafeX = ball.x;
  ball.lastSafeZ = ball.z;
  ball.vx = Math.cos(angle) * speed;
  ball.vz = Math.sin(angle) * speed;
  return {
    type: 'putt',
    power: clamped,
    x: ball.x,
    y: ball.y,
    z: ball.z,
  };
}

export function isBallRolling(ball: BallState): boolean {
  if (ball.inCup) return ball.cupDropProgress < 1;
  if (ball.outOfBoundsTimer > 0) return true;
  return Math.hypot(ball.vx, ball.vz) > 0.01;
}

function resolveSegmentCollision(
  ball: BallState,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  restitution: number,
  surfVx = 0,
  surfVz = 0,
): { hit: boolean; intensity: number; cx: number; cz: number } {
  const segDx = x2 - x1;
  const segDz = z2 - z1;
  const segLenSq = segDx * segDx + segDz * segDz;
  if (segLenSq < 1e-8) return { hit: false, intensity: 0, cx: x1, cz: z1 };

  const rawT = ((ball.x - x1) * segDx + (ball.z - z1) * segDz) / segLenSq;
  const t = Math.max(0, Math.min(1, rawT));
  const cx = x1 + segDx * t;
  const cz = z1 + segDz * t;

  const dx = ball.x - cx;
  const dz = ball.z - cz;
  const dist = Math.hypot(dx, dz);
  const wallHalfThick = 0.075;
  const minDist = BALL_R + wallHalfThick;

  if (dist < minDist && dist > 1e-6) {
    const nx = dx / dist;
    const nz = dz / dist;
    const pen = minDist - dist;
    ball.x += nx * pen;
    ball.z += nz * pen;

    const rvx = ball.vx - surfVx;
    const rvz = ball.vz - surfVz;
    const vn = rvx * nx + rvz * nz;
    if (vn < 0) {
      ball.vx -= (1 + restitution) * vn * nx;
      ball.vz -= (1 + restitution) * vn * nz;
      return { hit: true, intensity: Math.min(1, -vn / 7.5), cx, cz };
    }
  }
  return { hit: false, intensity: 0, cx, cz };
}

function resolveMoverCollision(
  ball: BallState,
  mover: MoverDef,
  timeSec: number,
): { hit: boolean; intensity: number; cx: number; cz: number } {
  const tf = getMoverTransform(mover, timeSec);
  const cosA = Math.cos(-tf.angle);
  const sinA = Math.sin(-tf.angle);

  // Transform ball center into mover's local aligned frame
  const relX = ball.x - tf.cx;
  const relZ = ball.z - tf.cz;
  const lx = relX * cosA - relZ * sinA;
  const lz = relX * sinA + relZ * cosA;

  // Closest point on OBB
  const hw = mover.kind === 'windmill' ? mover.halfW * 0.44 : mover.halfW;
  const hd = mover.halfD;
  const clampedX = Math.max(-hw, Math.min(hw, lx));
  const clampedZ = Math.max(-hd, Math.min(hd, lz));
  const dxL = lx - clampedX;
  const dzL = lz - clampedZ;
  const dist = Math.hypot(dxL, dzL);

  if (dist >= BALL_R) return { hit: false, intensity: 0, cx: tf.cx, cz: tf.cz };

  let nxL = 0;
  let nzL = 0;
  let pen = 0;
  if (dist > 1e-6) {
    nxL = dxL / dist;
    nzL = dzL / dist;
    pen = BALL_R - dist;
  } else {
    // Deep inside box fallback: push out along shallowest axis
    const ox = hw - Math.abs(lx);
    const oz = hd - Math.abs(lz);
    if (ox < oz) {
      nxL = lx >= 0 ? 1 : -1;
      pen = ox + BALL_R;
    } else {
      nzL = lz >= 0 ? 1 : -1;
      pen = oz + BALL_R;
    }
  }

  // Rotate normal & contact point back to world space
  const cosW = Math.cos(tf.angle);
  const sinW = Math.sin(tf.angle);
  const nx = nxL * cosW - nzL * sinW;
  const nz = nxL * sinW + nzL * cosW;
  const wx = tf.cx + clampedX * cosW - clampedZ * sinW;
  const wz = tf.cz + clampedX * sinW + clampedZ * cosW;

  ball.x += nx * (pen + 0.002);
  ball.z += nz * (pen + 0.002);

  // Surface velocity at contact point (linear + rotational omega x r)
  const rx = wx - tf.cx;
  const rz = wz - tf.cz;
  const surfVx = tf.vx - tf.angularVel * rz;
  const surfVz = tf.vz + tf.angularVel * rx;

  const rvx = ball.vx - surfVx;
  const rvz = ball.vz - surfVz;
  const vn = rvx * nx + rvz * nz;
  if (vn < 0) {
    ball.vx -= (1 + MOVER_RESTITUTION) * vn * nx;
    ball.vz -= (1 + MOVER_RESTITUTION) * vn * nz;
    return { hit: true, intensity: Math.min(1, -vn / 7.0), cx: wx, cz: wz };
  }
  return { hit: false, intensity: 0, cx: wx, cz: wz };
}

/**
 * Steps a single golf ball through the 3D hole using 12 high-precision substeps (720 Hz).
 */
export function stepGolfPhysics(
  hole: HoleDef,
  ball: BallState,
  dt: number,
  timeSec: number,
): GolfEvent[] {
  const events: GolfEvent[] = [];

  if (ball.portalCooldown > 0) {
    ball.portalCooldown = Math.max(0, ball.portalCooldown - dt);
  }

  // Out-of-bounds / water splash recovery animation
  if (ball.outOfBoundsTimer > 0) {
    ball.outOfBoundsTimer = Math.max(0, ball.outOfBoundsTimer - dt);
    ball.y -= dt * 2.2;
    if (ball.outOfBoundsTimer <= 0) {
      const safe = sampleDeck(hole, ball.lastSafeX, ball.lastSafeZ);
      ball.x = ball.lastSafeX;
      ball.z = ball.lastSafeZ;
      ball.y = safe.onDeck ? safe.y : 0;
      ball.vx = 0;
      ball.vz = 0;
    }
    return events;
  }

  // Cup sink animation (drops ball smoothly down into the deep hollow white cup floor!)
  if (ball.inCup) {
    if (ball.cupDropProgress < 1) {
      ball.cupDropProgress = Math.min(1, ball.cupDropProgress + dt * 3.4);
      ball.x += (hole.cup.x - ball.x) * Math.min(1, dt * 14);
      ball.z += (hole.cup.z - ball.z) * Math.min(1, dt * 14);
      const cupDeck = sampleDeck(hole, hole.cup.x, hole.cup.z);
      const easeDrop = ball.cupDropProgress * ball.cupDropProgress;
      ball.y = (cupDeck.onDeck ? cupDeck.y : 0) - easeDrop * 0.31;
    }
    return events;
  }

  const subDt = dt / SUBSTEPS;
  let maxWallHit = 0;
  let wallPos: Vec2 = { x: ball.x, z: ball.z };
  let playedSand = false;
  let playedBoost = false;

  for (let step = 0; step < SUBSTEPS; step += 1) {
    const subTime = timeSec + step * subDt;

    // 1. Sample current deck elevation & slope gravity
    const deck = sampleDeck(hole, ball.x, ball.z);
    if (!deck.onDeck) {
      // Rolled off an open bridge/island into the water!
      ball.outOfBoundsTimer = 0.72;
      ball.vx *= 0.25;
      ball.vz *= 0.25;
      events.push({ type: 'water', x: ball.x, y: ball.y, z: ball.z });
      return events;
    }

    // Explicit water pool check
    for (const wz of hole.waterZones) {
      if (insideRect(wz, ball.x, ball.z, -0.05)) {
        ball.outOfBoundsTimer = 0.72;
        ball.vx *= 0.2;
        ball.vz *= 0.2;
        events.push({ type: 'water', x: ball.x, y: deck.y, z: ball.z });
        return events;
      }
    }

    ball.y = deck.y;

    // Apply downhill slope gravity
    ball.vx += deck.slopeAx * subDt;
    ball.vz += deck.slopeAz * subDt;

    // Boost strips
    for (const bz of hole.boostZones) {
      if (insideRect(bz, ball.x, ball.z, 0)) {
        ball.vx += bz.dirX * bz.strength * subDt;
        ball.vz += bz.dirZ * bz.strength * subDt;
        if (!playedBoost) {
          playedBoost = true;
          events.push({ type: 'boost', x: ball.x, y: ball.y, z: ball.z });
        }
      }
    }

    // Surface friction (grass vs deep sand bunker!)
    let inSand = false;
    for (const sz of hole.sandZones) {
      if (insideRect(sz, ball.x, ball.z, 0)) {
        inSand = true;
        break;
      }
    }
    const spd = Math.hypot(ball.vx, ball.vz);
    if (spd > 1e-4) {
      const linDrag = inSand ? SAND_LINEAR_DRAG : GRASS_LINEAR_DRAG;
      const dryFric = inSand ? SAND_FRICTION : GRASS_FRICTION;
      const decel = (dryFric + spd * linDrag) * subDt;
      const newSpd = Math.max(0, spd - decel);
      const scale = newSpd / spd;
      ball.vx *= scale;
      ball.vz *= scale;
      if (inSand && spd > 0.8 && !playedSand) {
        playedSand = true;
        events.push({ type: 'sand', x: ball.x, y: ball.y, z: ball.z });
      }
    }

    // Advance position
    ball.x += ball.vx * subDt;
    ball.z += ball.vz * subDt;

    // Integrate realistic 3D rolling quaternion
    ball.quat = integrateGolfBallQuat(ball.quat, ball.vx, ball.vz, BALL_R, subDt);

    // 2. Wall segment collisions
    for (const w of hole.walls) {
      const res = resolveSegmentCollision(ball, w.x1, w.z1, w.x2, w.z2, WALL_RESTITUTION);
      if (res.hit && res.intensity > maxWallHit) {
        maxWallHit = res.intensity;
        wallPos = { x: res.cx, z: res.cz };
      }
    }

    // 3. Round pinball / cannon bumpers
    for (const b of hole.bumpers) {
      const dx = ball.x - b.x;
      const dz = ball.z - b.z;
      const minDist = BALL_R + b.r;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDist * minDist && dSq > 1e-8) {
        const d = Math.sqrt(dSq);
        const nx = dx / d;
        const nz = dz / d;
        ball.x = b.x + nx * (minDist + 0.002);
        ball.z = b.z + nz * (minDist + 0.002);
        const vn = ball.vx * nx + ball.vz * nz;
        if (vn < 0) {
          const bounce = b.bounce ?? 1.28;
          const kick = Math.max(2.6, -(1 + bounce) * vn);
          ball.vx += nx * kick;
          ball.vz += nz * kick;
          // Cap bumper blasts safely
          const postSpd = Math.hypot(ball.vx, ball.vz);
          if (postSpd > MAX_PUTT_SPEED * 1.15) {
            const s = (MAX_PUTT_SPEED * 1.15) / postSpd;
            ball.vx *= s;
            ball.vz *= s;
          }
          events.push({
            type: 'bumper',
            intensity: Math.min(1, kick / 7),
            x: b.x + nx * b.r,
            y: ball.y,
            z: b.z + nz * b.r,
            color: b.color ?? '#f59e0b',
          });
        }
      }
    }

    // 4. Moving obstacles (sliders, windmills, spinners)
    for (const m of hole.movers) {
      const res = resolveMoverCollision(ball, m, subTime);
      if (res.hit && res.intensity > maxWallHit) {
        maxWallHit = res.intensity;
        wallPos = { x: res.cx, z: res.cz };
      }
    }

    // 5. Quantum / Cave Portals (bidirectional warp with cooldown!)
    if (ball.portalCooldown <= 0) {
      for (const p of hole.portals) {
        const dA = Math.hypot(ball.x - p.ax, ball.z - p.az);
        const dB = Math.hypot(ball.x - p.bx, ball.z - p.bz);
        if (dA < p.r * 0.85) {
          const destDeck = sampleDeck(hole, p.bx, p.bz);
          events.push({
            type: 'portal',
            x: p.ax,
            y: ball.y,
            z: p.az,
            destX: p.bx,
            destZ: p.bz,
            color: p.color,
          });
          ball.x = p.bx;
          ball.z = p.bz;
          ball.y = destDeck.onDeck ? destDeck.y : ball.y;
          ball.portalCooldown = 0.7;
          break;
        } else if (dB < p.r * 0.85) {
          const destDeck = sampleDeck(hole, p.ax, p.az);
          events.push({
            type: 'portal',
            x: p.bx,
            y: ball.y,
            z: p.bz,
            destX: p.ax,
            destZ: p.az,
            color: p.color,
          });
          ball.x = p.ax;
          ball.z = p.az;
          ball.y = destDeck.onDeck ? destDeck.y : ball.y;
          ball.portalCooldown = 0.7;
          break;
        }
      }
    }

    // 6. Realistic Golf Cup Capture, Edge Tip-In & Lip-Out Physics (ZERO "black hole" suction!)
    const dxC = hole.cup.x - ball.x;
    const dzC = hole.cup.z - ball.z;
    const distCup = Math.hypot(dxC, dzC);
    const curSpd = Math.hypot(ball.vx, ball.vz);

    if (distCup < CUP_R * 0.96) {
      // How centered the ball is over the hole (1 = dead center, 0 = grazing the rim)
      const centerFactor = Math.max(0, 1 - distCup / CUP_R);
      // Dead-center putts drop cleanly up to ~3.7 m/s; edge hits require softer speed or they lip out!
      const maxDropSpeed = 1.25 + centerFactor * 2.55;

      if (curSpd <= maxDropSpeed) {
        ball.inCup = true;
        ball.cupDropProgress = 0;
        ball.vx = 0;
        ball.vz = 0;
        events.push({ type: 'cup', x: hole.cup.x, y: ball.y, z: hole.cup.z });
        return events;
      } else if (distCup > CUP_R * 0.32 && distCup > 1e-4) {
        // Authentic golf LIP-OUT: fast off-center putt dips slightly on the rim, curves, and kicks out!
        const rnx = dxC / distCup;
        const rnz = dzC / distCup;
        const tx = -rnz;
        const tz = rnx;
        const vt = ball.vx * tx + ball.vz * tz;
        // Subtle inward tug + rim drag slows the ball and bends its exit angle realistically
        const lipPull = 3.2 * subDt;
        ball.vx += rnx * lipPull - tx * Math.sign(vt || 1) * 0.8 * subDt;
        ball.vz += rnz * lipPull - tz * Math.sign(vt || 1) * 0.8 * subDt;
        const damp = Math.exp(-1.1 * subDt);
        ball.vx *= damp;
        ball.vz *= damp;
      }
    } else if (distCup < CUP_R * 1.04 && distCup > 1e-4 && curSpd < 1.85) {
      // Only when a slow ball is literally overhanging the cut turf lip does gravity tip it in
      const tipPull = 2.6 * subDt;
      ball.vx += (dxC / distCup) * tipPull;
      ball.vz += (dzC / distCup) * tipPull;
    }

    // 7. Clean settle stop when on flat surface (never prematurely stops on steep slopes!)
    const onSlope = Math.hypot(deck.slopeAx, deck.slopeAz) > 0.35;
    if (!onSlope && Math.hypot(ball.vx, ball.vz) < STOP_SPEED) {
      ball.vx = 0;
      ball.vz = 0;
    }
  }

  if (maxWallHit > 0.03) {
    events.push({
      type: 'wall',
      intensity: maxWallHit,
      x: wallPos.x,
      y: ball.y,
      z: wallPos.z,
    });
  }

  return events;
}

/**
 * Computes a clean, single-bounce aim guide preview along `angle` scaled by `power01`
 * (stops cleanly after 1 wall bounce so bank shots read clearly without giving away multi-bounce chains!).
 */
export function computeGolfAimPreview(
  hole: HoleDef,
  ball: BallState,
  angle: number,
  power01: number,
): Vec2[] {
  const maxDist = 1.6 + Math.max(0.12, power01) * 4.8;
  const pts: Vec2[] = [{ x: ball.x, z: ball.z }];

  let ox = ball.x;
  let oz = ball.z;
  let dx = Math.cos(angle);
  let dz = Math.sin(angle);
  let remaining = maxDist;
  let bounces = 0;

  for (let seg = 0; seg < 2 && remaining > 0.15; seg += 1) {
    const stepSize = 0.08;
    const steps = Math.ceil(remaining / stepSize);
    let hitWall = false;

    for (let i = 1; i <= steps; i += 1) {
      const nx = ox + dx * stepSize;
      const nz = oz + dz * stepSize;
      const sim: BallState = {
        ...ball,
        x: nx,
        z: nz,
        vx: dx * 5,
        vz: dz * 5,
      };

      // Check walls for crisp 1-bounce bank reflection
      let collided = false;
      for (const w of hole.walls) {
        const res = resolveSegmentCollision(sim, w.x1, w.z1, w.x2, w.z2, 1.0);
        if (res.hit) {
          collided = true;
          break;
        }
      }

      if (collided) {
        pts.push({ x: sim.x, z: sim.z });
        ox = sim.x;
        oz = sim.z;
        const rLen = Math.hypot(sim.vx, sim.vz);
        if (rLen > 1e-4) {
          dx = sim.vx / rLen;
          dz = sim.vz / rLen;
        }
        remaining -= i * stepSize;
        bounces += 1;
        hitWall = true;
        break;
      }

      // Stop cleanly if aim goes over open water or reaches the cup
      if (!sampleDeck(hole, nx, nz).onDeck || Math.hypot(nx - hole.cup.x, nz - hole.cup.z) < CUP_R) {
        pts.push({ x: nx, z: nz });
        return pts;
      }

      ox = nx;
      oz = nz;
      if (i % 4 === 0) {
        pts.push({ x: ox, z: oz });
      }
    }

    if (!hitWall || bounces >= 1) {
      pts.push({ x: ox, z: oz });
      break;
    }
  }

  return pts;
}
