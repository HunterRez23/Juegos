import { findShortestPath, generateMazeLayout } from './mazeGenerator';
import { MAZE_SIZES, MAZE_THEMES } from './themes';
import {
  CellPos,
  HudSnapshot,
  InputVector,
  MazeCell,
  MazeGameState,
  MazeMode,
  MazeSizeId,
  MazeSoundEvent,
  MazeThemeId,
  WALL_E,
  WALL_N,
  WALL_S,
  WALL_W,
} from './types';

export const PLAYER_RADIUS = 0.26;
export const WALL_HALF_THICK = 0.082;
export const PLAYER_BASE_SPEED = 4.35; // cells per second
export const PLAYER_DASH_SPEED = 10.2;
export const DASH_DURATION = 0.21;
export const DASH_COOLDOWN = 1.65;
export const SONAR_DURATION = 3.8;
export const SONAR_COOLDOWN = 5.5;

/**
 * Checks whether a straight segment between two world-cell points is unobstructed by maze walls.
 * Uses clean exact step sampling across cell wall crossings (used for Torchlight LOS & Sentinel vision).
 */
export function hasLineOfSight(
  grid: MazeCell[][],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): boolean {
  const rows = grid.length;
  const cols = grid[0].length;
  const dist = Math.hypot(x1 - x0, y1 - y0);
  if (dist < 0.05) return true;

  const steps = Math.max(4, Math.ceil(dist * 10));
  let prevC = Math.max(0, Math.min(cols - 1, Math.floor(x0)));
  let prevR = Math.max(0, Math.min(rows - 1, Math.floor(y0)));

  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t;
    const c = Math.max(0, Math.min(cols - 1, Math.floor(x)));
    const r = Math.max(0, Math.min(rows - 1, Math.floor(y)));

    if (c === prevC && r === prevR) continue;

    const dc = c - prevC;
    const dr = r - prevR;

    // Step across horizontal boundary
    if (dc !== 0) {
      const bit = dc > 0 ? WALL_E : WALL_W;
      if ((grid[prevR][prevC].walls & bit) !== 0) return false;
    }
    // Step across vertical boundary
    if (dr !== 0) {
      const bit = dr > 0 ? WALL_S : WALL_N;
      if ((grid[prevR][prevC].walls & bit) !== 0) return false;
    }
    // Diagonal corner pinch check: both intermediate passages must not be sealed
    if (dc !== 0 && dr !== 0) {
      const hBit = dc > 0 ? WALL_W : WALL_E;
      const vBit = dr > 0 ? WALL_N : WALL_S;
      if ((grid[r][c].walls & hBit) !== 0 && (grid[r][c].walls & vBit) !== 0) {
        return false;
      }
    }

    prevC = c;
    prevR = r;
  }

  return true;
}

/**
 * Resolves smooth circle-vs-maze-wall collisions including rounded corner pillars,
 * so the player glides crisply down hallways without snagging or clipping through walls.
 */
export function resolvePlayerWallCollisions(
  grid: MazeCell[][],
  x: number,
  y: number,
  radius = PLAYER_RADIUS,
): { x: number; y: number } {
  const rows = grid.length;
  const cols = grid[0].length;
  let px = Math.max(radius + WALL_HALF_THICK, Math.min(cols - radius - WALL_HALF_THICK, x));
  let py = Math.max(radius + WALL_HALF_THICK, Math.min(rows - radius - WALL_HALF_THICK, y));

  const minClear = radius + WALL_HALF_THICK;

  // Run 2 relaxation iterations so corner intersections resolve cleanly
  for (let iter = 0; iter < 2; iter += 1) {
    const c = Math.max(0, Math.min(cols - 1, Math.floor(px)));
    const r = Math.max(0, Math.min(rows - 1, Math.floor(py)));
    const cell = grid[r][c];

    // 1. Direct walls of the current cell
    if ((cell.walls & WALL_W) !== 0) {
      const minX = c + minClear;
      if (px < minX) px = minX;
    }
    if ((cell.walls & WALL_E) !== 0) {
      const maxX = c + 1 - minClear;
      if (px > maxX) px = maxX;
    }
    if ((cell.walls & WALL_N) !== 0) {
      const minY = r + minClear;
      if (py < minY) py = minY;
    }
    if ((cell.walls & WALL_S) !== 0) {
      const maxY = r + 1 - minClear;
      if (py > maxY) py = maxY;
    }

    // 2. Corner pillar circle checks at all 4 vertices of the current cell
    //    (prevents clipping around L-bends or T-junction wall ends!)
    const corners: [number, number][] = [
      [c, r],
      [c + 1, r],
      [c, r + 1],
      [c + 1, r + 1],
    ];
    for (const [vx, vy] of corners) {
      const dx = px - vx;
      const dy = py - vy;
      const d = Math.hypot(dx, dy);
      if (d > 0.0001 && d < minClear) {
        const push = minClear - d;
        px += (dx / d) * push;
        py += (dy / d) * push;
      }
    }
  }

  return {
    x: Math.max(minClear, Math.min(cols - minClear, px)),
    y: Math.max(minClear, Math.min(rows - minClear, py)),
  };
}

export function createMazeGameState(opts: {
  sizeId: MazeSizeId;
  mode: MazeMode;
  themeId: MazeThemeId;
  floor?: number;
  totalScore?: number;
  seed?: number;
}): MazeGameState {
  const floor = opts.floor ?? 1;
  const layout = generateMazeLayout({
    sizeId: opts.sizeId,
    mode: opts.mode,
    themeId: opts.themeId,
    floor,
    seed: opts.seed,
  });

  const keysTotal = layout.collectibles.filter((i) => i.kind === 'key').length;
  const gemsTotal = layout.collectibles.filter((i) => i.kind === 'gem').length;
  const startX = layout.start.c + 0.5;
  const startY = layout.start.r + 0.5;

  const state: MazeGameState = {
    cols: layout.cols,
    rows: layout.rows,
    grid: layout.grid,
    start: layout.start,
    exit: layout.exit,
    player: {
      x: startX,
      y: startY,
      vx: 0,
      vy: 0,
      facingAngle: 0,
      dashTimer: 0,
      dashCooldown: 0,
      dashDirX: 1,
      dashDirY: 0,
      invulnTimer: 0,
      warpCooldown: 0,
      safeX: startX,
      safeY: startY,
      afterimages: [],
    },
    collectibles: layout.collectibles,
    warps: layout.warps,
    sentinels: layout.sentinels,
    particles: [],
    callouts: [],

    mode: opts.mode,
    sizeId: opts.sizeId,
    themeId: opts.themeId,
    floor,
    status: 'playing',

    keysCollected: 0,
    keysTotal,
    gemsCollected: 0,
    gemsTotal,
    exitUnlocked: keysTotal === 0,

    shields: 3,
    maxShields: 3,
    elapsedSec: 0,
    timeLeftSec: layout.rushTimeSec,
    parTimeSec: layout.parTimeSec,
    floorScore: 0,
    totalScore: opts.totalScore ?? 0,
    starsEarned: 0,
    discoveredCount: 0,

    sonarPath: [],
    sonarTimer: 0,
    sonarCooldown: 0,
    sonarWaveRadius: 0,
    sonarOriginX: startX,
    sonarOriginY: startY,

    shakeTimer: 0,
    shakeMag: 0,
    timeSec: 0,
  };

  revealAroundPlayer(state, 1);
  return state;
}

function spawnParticles(
  state: MazeGameState,
  x: number,
  y: number,
  color: string,
  count: number,
  speed = 2.6,
): void {
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.45;
    const spd = speed * (0.45 + Math.random() * 0.75);
    const maxLife = 0.35 + Math.random() * 0.32;
    state.particles.push({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      radius: 0.045 + Math.random() * 0.055,
      color,
      life: maxLife,
      maxLife,
    });
  }
}

function addCallout(state: MazeGameState, x: number, y: number, text: string, color: string): void {
  state.callouts.push({
    x,
    y: y - 0.25,
    text,
    color,
    life: 1.05,
    maxLife: 1.05,
  });
}

function revealAroundPlayer(state: MazeGameState, dt: number): void {
  const cfg = MAZE_SIZES[state.sizeId];
  const bonusRadius = state.sonarTimer > 0 ? 1.8 : 0;
  const radius = cfg.torchRadius + bonusRadius;
  const px = state.player.x;
  const py = state.player.y;

  const minR = Math.max(0, Math.floor(py - radius - 1));
  const maxR = Math.min(state.rows - 1, Math.ceil(py + radius + 1));
  const minC = Math.max(0, Math.floor(px - radius - 1));
  const maxC = Math.min(state.cols - 1, Math.ceil(px + radius + 1));

  for (let r = minR; r <= maxR; r += 1) {
    for (let c = minC; c <= maxC; c += 1) {
      const cell = state.grid[r][c];
      const cx = c + 0.5;
      const cy = r + 0.5;
      const dist = Math.hypot(cx - px, cy - py);
      if (dist <= radius && hasLineOfSight(state.grid, px, py, cx, cy)) {
        if (!cell.discovered) {
          cell.discovered = true;
          state.discoveredCount += 1;
        }
        cell.revealAlpha = Math.min(1, cell.revealAlpha + dt * 6);
      }
    }
  }
}

export function triggerSonarPulse(state: MazeGameState): boolean {
  if (state.status !== 'playing' || state.sonarCooldown > 0) return false;
  const curCell: CellPos = {
    r: Math.max(0, Math.min(state.rows - 1, Math.floor(state.player.y))),
    c: Math.max(0, Math.min(state.cols - 1, Math.floor(state.player.x))),
  };

  // Guide toward the nearest uncollected Key if locked, otherwise straight to the Exit Portal!
  let target: CellPos = state.exit;
  const remainingKeys = state.collectibles.filter((i) => i.kind === 'key' && !i.collected);
  if (remainingKeys.length > 0) {
    let bestPath: CellPos[] = [];
    for (const k of remainingKeys) {
      const p = findShortestPath(state.grid, curCell, { r: k.r, c: k.c }, state.warps);
      if (p.length > 0 && (bestPath.length === 0 || p.length < bestPath.length)) {
        bestPath = p;
        target = { r: k.r, c: k.c };
      }
    }
    state.sonarPath = bestPath.slice(0, 11);
  } else {
    state.sonarPath = findShortestPath(state.grid, curCell, target, state.warps).slice(0, 12);
  }

  state.sonarTimer = SONAR_DURATION;
  state.sonarCooldown = SONAR_COOLDOWN;
  state.sonarWaveRadius = 0.25;
  state.sonarOriginX = state.player.x;
  state.sonarOriginY = state.player.y;
  return true;
}

export function stepMazeSimulation(
  state: MazeGameState,
  input: InputVector,
  rawDt: number,
): MazeSoundEvent[] {
  const dt = Math.min(0.05, Math.max(0, rawDt));
  const events: MazeSoundEvent[] = [];
  const theme = MAZE_THEMES[state.themeId];
  state.timeSec += dt;

  // Update visual particles & floating callouts even right after win/loss
  for (let i = state.particles.length - 1; i >= 0; i -= 1) {
    const pt = state.particles[i];
    pt.life -= dt;
    if (pt.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vx *= Math.exp(-4.5 * dt);
    pt.vy *= Math.exp(-4.5 * dt);
  }

  for (let i = state.callouts.length - 1; i >= 0; i -= 1) {
    const cl = state.callouts[i];
    cl.life -= dt;
    if (cl.life <= 0) {
      state.callouts.splice(i, 1);
      continue;
    }
    cl.y -= 0.72 * dt;
  }

  if (state.shakeTimer > 0) {
    state.shakeTimer = Math.max(0, state.shakeTimer - dt);
  }

  if (state.status !== 'playing') {
    return events;
  }

  state.elapsedSec += dt;
  if (state.mode === 'rush') {
    state.timeLeftSec = Math.max(0, state.timeLeftSec - dt);
    if (state.timeLeftSec <= 0) {
      state.status = 'lost';
      events.push({ type: 'lose' });
      return events;
    }
  }

  const p = state.player;
  p.dashCooldown = Math.max(0, p.dashCooldown - dt);
  p.invulnTimer = Math.max(0, p.invulnTimer - dt);
  p.warpCooldown = Math.max(0, p.warpCooldown - dt);
  state.sonarCooldown = Math.max(0, state.sonarCooldown - dt);

  if (state.sonarTimer > 0) {
    state.sonarTimer = Math.max(0, state.sonarTimer - dt);
    state.sonarWaveRadius += dt * 7.8;
  }

  // Trigger Sonar Pulse
  if (input.sonarPressed && triggerSonarPulse(state)) {
    events.push({ type: 'sonar' });
  }

  // Normalize movement vector
  let ix = input.x;
  let iy = input.y;
  const mag = Math.hypot(ix, iy);
  if (mag > 1) {
    ix /= mag;
    iy /= mag;
  }
  if (mag > 0.08) {
    p.facingAngle = Math.atan2(iy, ix);
  }

  // Trigger Phase Dash!
  if (input.dashPressed && p.dashCooldown <= 0 && p.dashTimer <= 0) {
    const dirX = mag > 0.08 ? ix : Math.cos(p.facingAngle);
    const dirY = mag > 0.08 ? iy : Math.sin(p.facingAngle);
    const dLen = Math.hypot(dirX, dirY) || 1;
    p.dashDirX = dirX / dLen;
    p.dashDirY = dirY / dLen;
    p.dashTimer = DASH_DURATION;
    p.dashCooldown = DASH_COOLDOWN;
    spawnParticles(state, p.x, p.y, theme.playerRing, 12, 3.2);
    events.push({ type: 'dash' });
  }

  // Compute desired velocity + smooth corridor corner-assist!
  let moveX = ix;
  let moveY = iy;
  let speed = PLAYER_BASE_SPEED;

  if (p.dashTimer > 0) {
    p.dashTimer = Math.max(0, p.dashTimer - dt);
    moveX = p.dashDirX;
    moveY = p.dashDirY;
    speed = PLAYER_DASH_SPEED;
    p.afterimages.push({ x: p.x, y: p.y, alpha: 0.72 });
  }

  // Fade dash afterimages
  for (let i = p.afterimages.length - 1; i >= 0; i -= 1) {
    p.afterimages[i].alpha -= dt * 3.8;
    if (p.afterimages[i].alpha <= 0) {
      p.afterimages.splice(i, 1);
    }
  }

  // Smart Corner-Assist: when pressing mainly along 1 axis into an open doorway slightly off-center,
  // gently center along the perpendicular axis so hallways feel ultra-responsive!
  const curC = Math.max(0, Math.min(state.cols - 1, Math.floor(p.x)));
  const curR = Math.max(0, Math.min(state.rows - 1, Math.floor(p.y)));
  const cell = state.grid[curR][curC];

  if (p.dashTimer <= 0 && mag > 0.15) {
    const offsetX = p.x - (curC + 0.5);
    const offsetY = p.y - (curR + 0.5);
    if (Math.abs(moveX) > Math.abs(moveY) * 1.4) {
      const blockedAhead =
        (moveX > 0 && (cell.walls & WALL_E) !== 0) || (moveX < 0 && (cell.walls & WALL_W) !== 0);
      if (!blockedAhead && Math.abs(offsetY) > 0.03 && Math.abs(offsetY) < 0.28) {
        moveY -= Math.sign(offsetY) * 0.42;
      }
    } else if (Math.abs(moveY) > Math.abs(moveX) * 1.4) {
      const blockedAhead =
        (moveY > 0 && (cell.walls & WALL_S) !== 0) || (moveY < 0 && (cell.walls & WALL_N) !== 0);
      if (!blockedAhead && Math.abs(offsetX) > 0.03 && Math.abs(offsetX) < 0.28) {
        moveX -= Math.sign(offsetX) * 0.42;
      }
    }
  }

  // Sub-step high-speed dash movement so player can NEVER tunnel through thin maze walls
  const subSteps = p.dashTimer > 0 ? 3 : 1;
  const subDt = dt / subSteps;
  for (let s = 0; s < subSteps; s += 1) {
    const next = resolvePlayerWallCollisions(
      state.grid,
      p.x + moveX * speed * subDt,
      p.y + moveY * speed * subDt,
    );
    p.vx = (next.x - p.x) / Math.max(0.0001, subDt);
    p.vy = (next.y - p.y) / Math.max(0.0001, subDt);
    p.x = next.x;
    p.y = next.y;
  }

  // Track safe cell anchor (outside sentinel proximity) & paint subtle breadcrumb glow
  const newC = Math.max(0, Math.min(state.cols - 1, Math.floor(p.x)));
  const newR = Math.max(0, Math.min(state.rows - 1, Math.floor(p.y)));
  state.grid[newR][newC].visitedGlow = 1;

  // Gently decay older breadcrumb trails slightly while preserving explored path visibility
  for (let r = 0; r < state.rows; r += 1) {
    for (let c = 0; c < state.cols; c += 1) {
      const g = state.grid[r][c].visitedGlow;
      if (g > 0.24) {
        state.grid[r][c].visitedGlow = Math.max(0.24, g - dt * 0.08);
      }
    }
  }

  const nearAnySentinel = state.sentinels.some((s) => Math.hypot(s.x - p.x, s.y - p.y) < 2.1);
  if (!nearAnySentinel && p.invulnTimer <= 0) {
    p.safeX = newC + 0.5;
    p.safeY = newR + 0.5;
  }

  // Reveal Fog of War around player
  revealAroundPlayer(state, dt);

  // Check Collectibles (Keys, Energy Gems, Time Shards)
  for (const item of state.collectibles) {
    if (item.collected) continue;
    if (Math.hypot(p.x - item.x, p.y - item.y) < 0.44) {
      item.collected = true;
      if (item.kind === 'key') {
        state.keysCollected += 1;
        state.floorScore += 250;
        spawnParticles(state, item.x, item.y, theme.keyColor, 18, 3.6);
        if (state.keysCollected >= state.keysTotal) {
          state.exitUnlocked = true;
          addCallout(state, item.x, item.y, 'PORTAL UNLOCKED!', theme.portalOpen);
          events.push({ type: 'portalUnlock' });
        } else {
          addCallout(
            state,
            item.x,
            item.y,
            `KEY ${state.keysCollected}/${state.keysTotal}`,
            theme.keyColor,
          );
          events.push({ type: 'key' });
        }
      } else if (item.kind === 'gem') {
        state.gemsCollected += 1;
        state.floorScore += 100;
        spawnParticles(state, item.x, item.y, theme.gemColor, 12, 2.8);
        addCallout(state, item.x, item.y, '+100', theme.gemColor);
        events.push({ type: 'gem' });
      } else if (item.kind === 'time') {
        state.timeLeftSec += 6;
        state.floorScore += 75;
        spawnParticles(state, item.x, item.y, theme.timeColor, 14, 3.0);
        addCallout(state, item.x, item.y, '+6s', theme.timeColor);
        events.push({ type: 'time' });
      }
    }
  }

  // Check Linked Twin Warp Portals
  if (p.warpCooldown <= 0) {
    for (const w of state.warps) {
      if (Math.hypot(p.x - w.x, p.y - w.y) < 0.34) {
        spawnParticles(state, p.x, p.y, w.color, 18, 3.4);
        p.x = w.targetC + 0.5;
        p.y = w.targetR + 0.5;
        p.warpCooldown = 1.45;
        p.safeX = p.x;
        p.safeY = p.y;
        spawnParticles(state, p.x, p.y, w.color, 20, 3.8);
        addCallout(state, p.x, p.y, 'WARP!', w.color);
        revealAroundPlayer(state, 1);
        events.push({ type: 'warp' });
        break;
      }
    }
  }

  // Update Patrolling Sentinel Drones & Check Contact
  for (const s of state.sentinels) {
    const target = s.patrolPath[s.pathIndex];
    const tx = target.c + 0.5;
    const ty = target.r + 0.5;
    const dx = tx - s.x;
    const dy = ty - s.y;
    const distToWp = Math.hypot(dx, dy);

    // Vision cone check against player
    const pdx = p.x - s.x;
    const pdy = p.y - s.y;
    const distToPlayer = Math.hypot(pdx, pdy);
    let seesPlayer = false;
    if (distToPlayer < s.visionRange && p.dashTimer <= 0 && p.invulnTimer <= 0) {
      const angToPlayer = Math.atan2(pdy, pdx);
      let angDiff = angToPlayer - s.angle;
      while (angDiff > Math.PI) angDiff -= Math.PI * 2;
      while (angDiff < -Math.PI) angDiff += Math.PI * 2;
      if (Math.abs(angDiff) < 0.58 && hasLineOfSight(state.grid, s.x, s.y, p.x, p.y)) {
        seesPlayer = true;
      }
    }

    if (seesPlayer) {
      s.alertTimer = 0.75;
    } else {
      s.alertTimer = Math.max(0, s.alertTimer - dt);
    }

    const curSpeed = s.baseSpeed * (s.alertTimer > 0 ? 1.48 : 1);

    if (distToWp < 0.08) {
      s.x = tx;
      s.y = ty;
      const nextIdx = s.pathIndex + s.dirSign;
      if (nextIdx >= s.patrolPath.length || nextIdx < 0) {
        s.dirSign = (s.dirSign * -1) as 1 | -1;
        s.pathIndex = Math.max(0, Math.min(s.patrolPath.length - 1, s.pathIndex + s.dirSign));
      } else {
        s.pathIndex = nextIdx;
      }
    } else {
      const desiredAngle = Math.atan2(dy, dx);
      let dAng = desiredAngle - s.angle;
      while (dAng > Math.PI) dAng -= Math.PI * 2;
      while (dAng < -Math.PI) dAng += Math.PI * 2;
      s.angle += dAng * Math.min(1, dt * 11);

      const step = Math.min(distToWp, curSpeed * dt);
      s.x += (dx / distToWp) * step;
      s.y += (dy / distToWp) * step;
    }

    // Contact damage (dashing slips right past Sentinels!)
    if (distToPlayer < 0.44 && p.dashTimer <= 0 && p.invulnTimer <= 0) {
      state.shields = Math.max(0, state.shields - 1);
      p.invulnTimer = 1.65;
      state.shakeTimer = 0.28;
      state.shakeMag = 0.22;
      spawnParticles(state, p.x, p.y, theme.sentinelColor, 20, 4.0);
      addCallout(state, p.x, p.y, 'SHIELD HIT!', theme.sentinelColor);
      events.push({ type: 'hit' });

      if (state.shields <= 0) {
        state.status = 'lost';
        events.push({ type: 'lose' });
        return events;
      }

      // Knock player safely back to last unthreatened corridor anchor
      p.x = p.safeX;
      p.y = p.safeY;
    }
  }

  // Check Unlocked Exit Portal -> Victory!
  const exitX = state.exit.c + 0.5;
  const exitY = state.exit.r + 0.5;
  if (state.exitUnlocked && Math.hypot(p.x - exitX, p.y - exitY) < 0.44) {
    state.status = 'won';
    const timeBonus = Math.max(0, Math.round((state.parTimeSec - state.elapsedSec) * 18));
    const shieldBonus = state.shields * 120;
    const modeBonus = state.mode === 'torchlight' ? 200 : state.mode === 'rush' ? 250 : 100;
    state.floorScore += 500 + timeBonus + shieldBonus + modeBonus;
    state.totalScore += state.floorScore;

    // 1-3 Star Rating: 1★ clear, +1★ under par time, +1★ >= 60% gems collected & full/high shields
    let stars = 1;
    if (state.elapsedSec <= state.parTimeSec * 1.15) stars += 1;
    if (
      (state.gemsTotal === 0 || state.gemsCollected / state.gemsTotal >= 0.6) &&
      state.shields >= 2
    ) {
      stars += 1;
    }
    state.starsEarned = stars;

    spawnParticles(state, exitX, exitY, theme.portalOpen, 32, 4.8);
    spawnParticles(state, exitX, exitY, theme.keyColor, 18, 3.6);
    events.push({ type: 'win' });
  }

  return events;
}

export function buildHudSnapshot(state: MazeGameState): HudSnapshot {
  const totalCells = Math.max(1, state.cols * state.rows);
  return {
    floor: state.floor,
    mode: state.mode,
    sizeId: state.sizeId,
    themeId: state.themeId,
    status: state.status,
    keysCollected: state.keysCollected,
    keysTotal: state.keysTotal,
    gemsCollected: state.gemsCollected,
    gemsTotal: state.gemsTotal,
    exitUnlocked: state.exitUnlocked,
    shields: state.shields,
    maxShields: state.maxShields,
    elapsedSec: state.elapsedSec,
    timeLeftSec: state.timeLeftSec,
    parTimeSec: state.parTimeSec,
    floorScore: state.floorScore,
    totalScore: state.totalScore,
    starsEarned: state.starsEarned,
    exploredPct: Math.min(100, Math.round((state.discoveredCount / totalCells) * 100)),
    dashReadyPct: Math.max(0, Math.min(1, 1 - state.player.dashCooldown / DASH_COOLDOWN)),
    sonarReadyPct: Math.max(0, Math.min(1, 1 - state.sonarCooldown / SONAR_COOLDOWN)),
  };
}
