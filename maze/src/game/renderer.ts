import { hasLineOfSight, PLAYER_RADIUS, WALL_HALF_THICK } from './engine';
import { MAZE_SIZES, MAZE_THEMES } from './themes';
import { MazeGameState, WALL_E, WALL_N, WALL_S, WALL_W } from './types';

export interface Camera2D {
  x: number;
  y: number;
  cellPx: number;
  isScrolling: boolean;
  initialized: boolean;
}

export function createCamera2D(): Camera2D {
  return {
    x: 0,
    y: 0,
    cellPx: 44,
    isScrolling: false,
    initialized: false,
  };
}

/**
 * Raycasts a single vision ray inside the grid up to `maxDist` cells so sentinel cones
 * clip cleanly against solid labyrinth walls!
 */
function castWallRay(
  state: MazeGameState,
  ox: number,
  oy: number,
  angle: number,
  maxDist: number,
): { x: number; y: number } {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const steps = Math.ceil(maxDist * 14);
  let lastX = ox;
  let lastY = oy;

  for (let i = 1; i <= steps; i += 1) {
    const dist = (i / steps) * maxDist;
    const nx = ox + dx * dist;
    const ny = oy + dy * dist;
    if (nx <= 0.08 || ny <= 0.08 || nx >= state.cols - 0.08 || ny >= state.rows - 0.08) {
      return { x: nx, y: ny };
    }
    if (!hasLineOfSight(state.grid, ox, oy, nx, ny)) {
      return { x: lastX, y: lastY };
    }
    lastX = nx;
    lastY = ny;
  }
  return { x: ox + dx * maxDist, y: oy + dy * maxDist };
}

export function renderMazeScene(opts: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  state: MazeGameState;
  cam: Camera2D;
  dt: number;
  showMinimap: boolean;
  pointerJoystick: { active: boolean; ox: number; oy: number; cx: number; cy: number };
}): void {
  const { ctx, width, height, state, cam, dt, showMinimap, pointerJoystick } = opts;
  const theme = MAZE_THEMES[state.themeId];
  const cfg = MAZE_SIZES[state.sizeId];

  // 1. Compute optimal cell size & smooth follow camera (fits Small/Medium cleanly, follows Large/Colossal!)
  const padX = Math.max(20, Math.min(42, width * 0.035));
  const padY = Math.max(18, Math.min(36, height * 0.035));
  const fitCell = Math.min((width - padX * 2) / state.cols, (height - padY * 2) / state.rows);
  const minPlayableCell = width < 680 ? 34 : 38;
  const targetCellPx = fitCell >= minPlayableCell ? fitCell : Math.max(minPlayableCell, Math.min(54, width / 12));
  cam.cellPx = targetCellPx;

  const worldW = state.cols * cam.cellPx;
  const worldH = state.rows * cam.cellPx;
  cam.isScrolling = worldW > width - 16 || worldH > height - 16;

  let targetCamX = state.cols * 0.5;
  let targetCamY = state.rows * 0.5;
  if (cam.isScrolling) {
    const halfViewCols = width / (2 * cam.cellPx) - 0.5;
    const halfViewRows = height / (2 * cam.cellPx) - 0.5;
    targetCamX =
      worldW <= width
        ? state.cols * 0.5
        : Math.max(halfViewCols, Math.min(state.cols - halfViewCols, state.player.x));
    targetCamY =
      worldH <= height
        ? state.rows * 0.5
        : Math.max(halfViewRows, Math.min(state.rows - halfViewRows, state.player.y));
  }

  if (!cam.initialized) {
    cam.x = targetCamX;
    cam.y = targetCamY;
    cam.initialized = true;
  } else {
    const blend = 1 - Math.exp(-9.5 * dt);
    cam.x += (targetCamX - cam.x) * blend;
    cam.y += (targetCamY - cam.y) * blend;
  }

  // Subtle hit screen-shake
  let shakeX = 0;
  let shakeY = 0;
  if (state.shakeTimer > 0) {
    const intensity = state.shakeMag * cam.cellPx * (state.shakeTimer / 0.28);
    shakeX = (Math.random() - 0.5) * 2 * intensity;
    shakeY = (Math.random() - 0.5) * 2 * intensity;
  }

  // Clear backdrop
  ctx.fillStyle = theme.bgOuter;
  ctx.fillRect(0, 0, width, height);

  // Subtle atmospheric radial vignette behind the maze
  const bgGlow = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    30,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.65,
  );
  bgGlow.addColorStop(0, `rgba(${theme.playerTorchRgb}, 0.08)`);
  bgGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = bgGlow;
  ctx.fillRect(0, 0, width, height);

  const originX = width * 0.5 - cam.x * cam.cellPx + shakeX;
  const originY = height * 0.5 - cam.y * cam.cellPx + shakeY;
  const S = cam.cellPx;

  const isTorchMode = state.mode === 'torchlight';
  const torchR = cfg.torchRadius + (state.sonarTimer > 0 ? 1.8 : 0);

  // Visible cell bounds culling for blazing 60+ FPS even on Colossal mazes!
  const minVisC = Math.max(0, Math.floor(-originX / S) - 1);
  const maxVisC = Math.min(state.cols - 1, Math.ceil((width - originX) / S) + 1);
  const minVisR = Math.max(0, Math.floor(-originY / S) - 1);
  const maxVisR = Math.min(state.rows - 1, Math.ceil((height - originY) / S) + 1);

  ctx.save();
  ctx.translate(originX, originY);

  // Outer labyrinth frame shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
  ctx.beginPath();
  ctx.roundRect(-8, -8, state.cols * S + 16, state.rows * S + 16, 12);
  ctx.fill();

  // 2. Floor Tiles + Subtle Checkered Stone Pattern + Breadcrumb Trail
  for (let r = minVisR; r <= maxVisR; r += 1) {
    for (let c = minVisC; c <= maxVisC; c += 1) {
      const cell = state.grid[r][c];
      if (isTorchMode && !cell.discovered) {
        ctx.fillStyle = '#05070c';
        ctx.fillRect(c * S, r * S, S + 0.5, S + 0.5);
        continue;
      }

      const x = c * S;
      const y = r * S;
      ctx.fillStyle = (r + c) % 2 === 0 ? theme.floorBase : theme.floorAlt;
      ctx.fillRect(x, y, S + 0.5, S + 0.5);

      // Subtle architectural tile inset outline
      ctx.strokeStyle = theme.floorGrid;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, S - 1, S - 1);

      // Glowing footstep breadcrumb trail
      if (cell.visitedGlow > 0.05) {
        const gAlpha = cell.visitedGlow * 0.16;
        ctx.fillStyle = `rgba(${theme.trailRgb}, ${gAlpha.toFixed(3)})`;
        ctx.fillRect(x + S * 0.14, y + S * 0.14, S * 0.72, S * 0.72);
      }
    }
  }

  // Start spawn glyph
  {
    const sx = (state.start.c + 0.5) * S;
    const sy = (state.start.r + 0.5) * S;
    ctx.strokeStyle = `rgba(${theme.playerTorchRgb}, 0.35)`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, S * 0.28, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 3. Sonar Hint Breadcrumb Path (illuminates right through fog when triggered!)
  if (state.sonarTimer > 0 && state.sonarPath.length > 1) {
    const fade = Math.min(1, state.sonarTimer / 0.85);
    ctx.save();
    ctx.strokeStyle = theme.sonarColor;
    ctx.globalAlpha = 0.72 * fade;
    ctx.lineWidth = Math.max(2.5, S * 0.09);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([S * 0.22, S * 0.18]);
    ctx.lineDashOffset = -state.timeSec * S * 2.4;
    ctx.beginPath();
    state.sonarPath.forEach((pt, idx) => {
      const px = (pt.c + 0.5) * S;
      const py = (pt.r + 0.5) * S;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // Glowing guide nodes along sonar path
    for (let i = 1; i < state.sonarPath.length; i += 1) {
      const pt = state.sonarPath[i];
      const pulse = 0.65 + 0.35 * Math.sin(state.timeSec * 8 - i * 0.7);
      ctx.fillStyle = theme.sonarColor;
      ctx.globalAlpha = 0.82 * fade * pulse;
      ctx.beginPath();
      ctx.arc((pt.c + 0.5) * S, (pt.r + 0.5) * S, S * 0.085, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 4. Linked Twin Warp Portals
  for (const w of state.warps) {
    if (isTorchMode && !state.grid[w.r][w.c].discovered) continue;
    const wx = w.x * S;
    const wy = w.y * S;
    const rOuter = S * 0.33;

    const grad = ctx.createRadialGradient(wx, wy, 2, wx, wy, rOuter * 1.45);
    grad.addColorStop(0, w.color);
    grad.addColorStop(0.55, `${w.color}44`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(wx, wy, rOuter * 1.45, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(state.timeSec * 2.2 + w.pairId);
    ctx.strokeStyle = w.color;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([S * 0.16, S * 0.1]);
    ctx.beginPath();
    ctx.arc(0, 0, rOuter, 0, Math.PI * 2);
    ctx.stroke();
    ctx.rotate(-state.timeSec * 4.4);
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(0, 0, rOuter * 0.56, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 5. Exit Portal (Always subtly visible as a faint distant beacon once discovered or in Classic/Rush)
  {
    const ex = (state.exit.c + 0.5) * S;
    const ey = (state.exit.r + 0.5) * S;
    const exitDiscovered = !isTorchMode || state.grid[state.exit.r][state.exit.c].discovered;
    if (exitDiscovered) {
      const col = state.exitUnlocked ? theme.portalOpen : theme.portalLocked;
      const pulse = 0.88 + 0.12 * Math.sin(state.timeSec * 5.2);
      const radius = S * 0.38 * pulse;

      const glow = ctx.createRadialGradient(ex, ey, 3, ex, ey, S * 0.65);
      glow.addColorStop(0, col);
      glow.addColorStop(0.45, `${col}55`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(ex, ey, S * 0.65, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(state.timeSec * (state.exitUnlocked ? 2.8 : 0.7));
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(2.2, S * 0.065);
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 1.65);
      ctx.stroke();
      ctx.rotate(Math.PI);
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.68, 0, Math.PI * 1.4);
      ctx.stroke();
      ctx.restore();

      // Core emblem
      ctx.fillStyle = state.exitUnlocked ? '#ffffff' : '#1e1b2e';
      ctx.beginPath();
      ctx.arc(ex, ey, S * 0.16, 0, Math.PI * 2);
      ctx.fill();

      if (!state.exitUnlocked) {
        const rem = Math.max(0, state.keysTotal - state.keysCollected);
        ctx.fillStyle = '#fde047';
        ctx.font = `800 ${Math.max(10, Math.round(S * 0.28))}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${rem}`, ex, ey + 0.5);
      }
    }
  }

  // 6. Collectibles (Relic Keys, Energy Gems, Time Shards)
  for (const item of state.collectibles) {
    if (item.collected) continue;
    const cell = state.grid[item.r][item.c];
    if (isTorchMode && !cell.discovered) continue;

    const ix = item.x * S;
    const bob = Math.sin(state.timeSec * 3.8 + item.phase) * (S * 0.055);
    const iy = item.y * S + bob;

    if (item.kind === 'key') {
      const glow = ctx.createRadialGradient(ix, iy, 1, ix, iy, S * 0.42);
      glow.addColorStop(0, `${theme.keyColor}aa`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(ix, iy, S * 0.42, 0, Math.PI * 2);
      ctx.fill();

      // Crisp golden key icon
      ctx.save();
      ctx.translate(ix, iy);
      ctx.rotate(Math.sin(state.timeSec * 2.4 + item.phase) * 0.22);
      ctx.strokeStyle = theme.keyColor;
      ctx.fillStyle = '#fef9c3';
      ctx.lineWidth = Math.max(2, S * 0.068);
      ctx.beginPath();
      ctx.arc(-S * 0.11, 0, S * 0.11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(S * 0.22, 0);
      ctx.moveTo(S * 0.13, 0);
      ctx.lineTo(S * 0.13, S * 0.09);
      ctx.moveTo(S * 0.21, 0);
      ctx.lineTo(S * 0.21, S * 0.08);
      ctx.stroke();
      ctx.restore();
    } else if (item.kind === 'gem') {
      const rGem = S * 0.18;
      const glow = ctx.createRadialGradient(ix, iy, 1, ix, iy, S * 0.34);
      glow.addColorStop(0, `${theme.gemColor}88`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(ix, iy, S * 0.34, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(ix, iy);
      ctx.fillStyle = theme.gemColor;
      ctx.beginPath();
      ctx.moveTo(0, -rGem);
      ctx.lineTo(rGem * 0.78, 0);
      ctx.lineTo(0, rGem);
      ctx.lineTo(-rGem * 0.78, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath();
      ctx.moveTo(0, -rGem * 0.65);
      ctx.lineTo(rGem * 0.32, 0);
      ctx.lineTo(0, rGem * 0.25);
      ctx.lineTo(-rGem * 0.32, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else {
      // Rush Mode Time Shard (+6s)
      const rT = S * 0.2;
      ctx.save();
      ctx.translate(ix, iy);
      ctx.fillStyle = theme.timeColor;
      ctx.strokeStyle = '#ecfdf5';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, rT, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#064e3b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -rT * 0.55);
      ctx.lineTo(0, 0);
      ctx.lineTo(rT * 0.45, rT * 0.22);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 7. Patrolling Sentinels & Wall-Clipped Laser Vision Cones!
  for (const s of state.sentinels) {
    const distToPlayer = Math.hypot(s.x - state.player.x, s.y - state.player.y);
    const visible =
      !isTorchMode ||
      (distToPlayer <= torchR + 1.1 && hasLineOfSight(state.grid, state.player.x, state.player.y, s.x, s.y));
    if (!visible) continue;

    // Wall-clipped scanner cone
    const coneHalf = 0.52;
    const rayCount = 10;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(s.x * S, s.y * S);
    for (let i = 0; i <= rayCount; i += 1) {
      const a = s.angle - coneHalf + (i / rayCount) * (coneHalf * 2);
      const hit = castWallRay(state, s.x, s.y, a, s.visionRange);
      ctx.lineTo(hit.x * S, hit.y * S);
    }
    ctx.closePath();
    const coneGrad = ctx.createRadialGradient(
      s.x * S,
      s.y * S,
      S * 0.1,
      s.x * S,
      s.y * S,
      s.visionRange * S,
    );
    const alertBoost = s.alertTimer > 0 ? 0.34 : 0.18;
    coneGrad.addColorStop(0, `rgba(244, 63, 94, ${alertBoost})`);
    coneGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
    ctx.fillStyle = coneGrad;
    ctx.fill();
    ctx.restore();

    // Sentinel Drone Body
    const sx = s.x * S;
    const sy = s.y * S;
    const sr = S * 0.24;

    const halo = ctx.createRadialGradient(sx, sy, 2, sx, sy, sr * 2.1);
    halo.addColorStop(0, `${theme.sentinelColor}aa`);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(sx, sy, sr * 2.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(s.angle);
    ctx.fillStyle = '#1f1220';
    ctx.strokeStyle = s.alertTimer > 0 ? '#fde047' : theme.sentinelColor;
    ctx.lineWidth = Math.max(2, S * 0.06);
    ctx.beginPath();
    ctx.moveTo(sr * 1.15, 0);
    ctx.lineTo(-sr * 0.72, -sr * 0.86);
    ctx.lineTo(-sr * 0.36, 0);
    ctx.lineTo(-sr * 0.72, sr * 0.86);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = s.alertTimer > 0 ? '#fef08a' : '#fb7185';
    ctx.beginPath();
    ctx.arc(sr * 0.18, 0, sr * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 8. Architectural Beveled Maze Walls (crisp thick walls + subtle glow edges + corner pillars!)
  const wallThick = Math.max(4, S * WALL_HALF_THICK * 2);
  const halfT = wallThick * 0.5;

  // Wall drop shadow pass
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.52)';
  ctx.lineWidth = wallThick + 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let r = minVisR; r <= maxVisR; r += 1) {
    for (let c = minVisC; c <= maxVisC; c += 1) {
      const cell = state.grid[r][c];
      if (isTorchMode && !cell.discovered) continue;
      const x = c * S;
      const y = r * S;
      if (cell.walls & WALL_N) {
        ctx.moveTo(x, y + 2);
        ctx.lineTo(x + S, y + 2);
      }
      if (cell.walls & WALL_W) {
        ctx.moveTo(x + 2, y);
        ctx.lineTo(x + 2, y + S);
      }
      if (r === state.rows - 1 && cell.walls & WALL_S) {
        ctx.moveTo(x, y + S + 2);
        ctx.lineTo(x + S, y + S + 2);
      }
      if (c === state.cols - 1 && cell.walls & WALL_E) {
        ctx.moveTo(x + S + 2, y);
        ctx.lineTo(x + S + 2, y + S);
      }
    }
  }
  ctx.stroke();

  // Solid architectural wall body pass
  const drawWallSegments = (strokeColor: string, lineWidth: number) => {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let r = minVisR; r <= maxVisR; r += 1) {
      for (let c = minVisC; c <= maxVisC; c += 1) {
        const cell = state.grid[r][c];
        if (isTorchMode && !cell.discovered) continue;
        const x = c * S;
        const y = r * S;
        if (cell.walls & WALL_N) {
          ctx.moveTo(x, y);
          ctx.lineTo(x + S, y);
        }
        if (cell.walls & WALL_W) {
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + S);
        }
        if (r === state.rows - 1 && cell.walls & WALL_S) {
          ctx.moveTo(x, y + S);
          ctx.lineTo(x + S, y + S);
        }
        if (c === state.cols - 1 && cell.walls & WALL_E) {
          ctx.moveTo(x + S, y);
          ctx.lineTo(x + S, y + S);
        }
      }
    }
    ctx.stroke();
  };

  drawWallSegments(theme.wallGlow, wallThick + 4);
  drawWallSegments(theme.wallFill, wallThick);
  drawWallSegments(theme.wallBevel, Math.max(1.5, halfT * 0.72));

  // 9. Torchlight Dynamic Fog-of-War Shading (darkens memory cells softly outside live torch!)
  if (isTorchMode) {
    const px = state.player.x;
    const py = state.player.y;
    for (let r = minVisR; r <= maxVisR; r += 1) {
      for (let c = minVisC; c <= maxVisC; c += 1) {
        const cell = state.grid[r][c];
        if (!cell.discovered) continue;
        const dist = Math.hypot(c + 0.5 - px, r + 0.5 - py);
        const lit =
          dist <= torchR && hasLineOfSight(state.grid, px, py, c + 0.5, r + 0.5)
            ? Math.max(0, 1 - Math.pow(dist / torchR, 1.85))
            : 0;
        const shade = Math.max(0, 0.74 - lit * 0.74);
        if (shade > 0.02) {
          ctx.fillStyle = `rgba(4, 7, 14, ${shade.toFixed(3)})`;
          ctx.fillRect(c * S - 0.5, r * S - 0.5, S + 1, S + 1);
        }
      }
    }
  }

  // 10. Expanding Sonar Radar Ring
  if (state.sonarTimer > 0) {
    const ringAlpha = Math.max(0, 1 - state.sonarWaveRadius / 12) * 0.75;
    if (ringAlpha > 0.02) {
      ctx.strokeStyle = theme.sonarColor;
      ctx.globalAlpha = ringAlpha;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(state.sonarOriginX * S, state.sonarOriginY * S, state.sonarWaveRadius * S, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // 11. Player Explorer, Torch Glow & Dash Afterimages
  const p = state.player;
  const px = p.x * S;
  const py = p.y * S;

  // Warm ambient lantern aura around the player
  const lanternGrad = ctx.createRadialGradient(
    px,
    py,
    S * 0.1,
    px,
    py,
    S * (isTorchMode ? torchR * 0.92 : 2.1),
  );
  lanternGrad.addColorStop(0, `rgba(${theme.playerTorchRgb}, ${isTorchMode ? 0.22 : 0.14})`);
  lanternGrad.addColorStop(0.5, `rgba(${theme.playerTorchRgb}, ${isTorchMode ? 0.07 : 0.04})`);
  lanternGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = lanternGrad;
  ctx.beginPath();
  ctx.arc(px, py, S * (isTorchMode ? torchR * 0.92 : 2.1), 0, Math.PI * 2);
  ctx.fill();

  // Phase Dash afterimages
  for (const img of p.afterimages) {
    ctx.fillStyle = `rgba(${theme.playerTorchRgb}, ${(img.alpha * 0.45).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(img.x * S, img.y * S, S * PLAYER_RADIUS * 0.85, 0, Math.PI * 2);
    ctx.fill();
  }

  // Player glowing core + directional compass pointer
  const blinkSkip = p.invulnTimer > 0 && Math.floor(state.timeSec * 16) % 2 === 0;
  if (!blinkSkip) {
    const pr = S * PLAYER_RADIUS;

    ctx.save();
    ctx.translate(px, py);

    // Outer glow ring
    ctx.strokeStyle = p.dashTimer > 0 ? '#38bdf8' : theme.playerRing;
    ctx.lineWidth = Math.max(2.2, S * 0.075);
    ctx.beginPath();
    ctx.arc(0, 0, pr * (p.dashTimer > 0 ? 1.15 : 1), 0, Math.PI * 2);
    ctx.stroke();

    // Inner bright core
    const coreGrad = ctx.createRadialGradient(-pr * 0.2, -pr * 0.2, 1, 0, 0, pr);
    coreGrad.addColorStop(0, '#ffffff');
    coreGrad.addColorStop(0.55, theme.playerCore);
    coreGrad.addColorStop(1, theme.playerRing);
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(0, 0, pr * 0.82, 0, Math.PI * 2);
    ctx.fill();

    // Directional heading chevron
    ctx.rotate(p.facingAngle);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(pr * 1.25, 0);
    ctx.lineTo(pr * 0.68, -pr * 0.42);
    ctx.lineTo(pr * 0.68, pr * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 12. Particles & Floating Score / Status Callouts
  for (const pt of state.particles) {
    const a = Math.max(0, pt.life / pt.maxLife);
    ctx.globalAlpha = a;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x * S, pt.y * S, pt.radius * S, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  for (const cl of state.callouts) {
    const a = Math.min(1, (cl.life / cl.maxLife) * 1.6);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `800 ${Math.max(12, Math.round(S * 0.34))}px "Outfit", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(6, 9, 16, 0.85)';
    ctx.fillText(cl.text, cl.x * S + 1.5, cl.y * S + 1.5);
    ctx.fillStyle = cl.color;
    ctx.fillText(cl.text, cl.x * S, cl.y * S);
    ctx.restore();
  }

  ctx.restore(); // end world transform

  // 13. Translucent Corner Mini-Map (especially helpful on Large/Colossal scrolling mazes!)
  if (showMinimap && (cam.isScrolling || state.sizeId === 'large' || state.sizeId === 'colossal')) {
    renderMinimap(ctx, width, height, state, theme);
  }

  // 14. On-Canvas Virtual Drag Joystick Indicator (when steering by mouse/touch drag)
  if (pointerJoystick.active) {
    const { ox, oy, cx, cy } = pointerJoystick;
    const maxR = 46;
    const dx = cx - ox;
    const dy = cy - oy;
    const d = Math.hypot(dx, dy);
    const kx = d > maxR ? ox + (dx / d) * maxR : cx;
    const ky = d > maxR ? oy + (dy / d) * maxR : cy;

    ctx.save();
    ctx.strokeStyle = `rgba(${theme.playerTorchRgb}, 0.5)`;
    ctx.fillStyle = 'rgba(10, 14, 24, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ox, oy, maxR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = theme.playerRing;
    ctx.beginPath();
    ctx.arc(kx, ky, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function renderMinimap(
  ctx: CanvasRenderingContext2D,
  viewW: number,
  viewH: number,
  state: MazeGameState,
  theme: (typeof MAZE_THEMES)[keyof typeof MAZE_THEMES],
): void {
  const maxW = Math.min(188, viewW * 0.28);
  const maxH = Math.min(136, viewH * 0.26);
  const cell = Math.min(maxW / state.cols, maxH / state.rows);
  const mw = state.cols * cell;
  const mh = state.rows * cell;
  const mx = viewW - mw - 14;
  const my = viewH - mh - 14;
  const isTorch = state.mode === 'torchlight';

  ctx.save();
  ctx.fillStyle = 'rgba(8, 12, 22, 0.84)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(mx - 6, my - 6, mw + 12, mh + 12, 10);
  ctx.fill();
  ctx.stroke();

  ctx.translate(mx, my);
  for (let r = 0; r < state.rows; r += 1) {
    for (let c = 0; c < state.cols; c += 1) {
      const tile = state.grid[r][c];
      if (isTorch && !tile.discovered) continue;
      ctx.fillStyle = tile.visitedGlow > 0.1 ? `rgba(${theme.trailRgb}, 0.34)` : 'rgba(148,163,184,0.18)';
      ctx.fillRect(c * cell, r * cell, cell, cell);
    }
  }

  // Keys on minimap (if discovered or Classic/Rush)
  for (const it of state.collectibles) {
    if (it.collected || it.kind !== 'key') continue;
    if (isTorch && !state.grid[it.r][it.c].discovered) continue;
    ctx.fillStyle = theme.keyColor;
    ctx.beginPath();
    ctx.arc(it.x * cell, it.y * cell, Math.max(2.4, cell * 0.42), 0, Math.PI * 2);
    ctx.fill();
  }

  // Exit on minimap
  if (!isTorch || state.grid[state.exit.r][state.exit.c].discovered) {
    ctx.fillStyle = state.exitUnlocked ? theme.portalOpen : theme.portalLocked;
    ctx.beginPath();
    ctx.arc((state.exit.c + 0.5) * cell, (state.exit.r + 0.5) * cell, Math.max(3, cell * 0.5), 0, Math.PI * 2);
    ctx.fill();
  }

  // Player dot
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(state.player.x * cell, state.player.y * cell, Math.max(2.6, cell * 0.46), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
