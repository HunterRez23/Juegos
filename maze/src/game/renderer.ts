import { PAPER_THEMES } from './themes';
import {
  CardinalSide,
  CellPos,
  ClassicMazeState,
  PaperThemeId,
  WALL_E,
  WALL_N,
  WALL_S,
  WALL_W,
} from './types';

export interface MazeBoardMetrics {
  originX: number;
  originY: number;
  cellPx: number;
  boardW: number;
  boardH: number;
  sheetX: number;
  sheetY: number;
  sheetW: number;
  sheetH: number;
}

export function computeBoardMetrics(
  canvasW: number,
  canvasH: number,
  cols: number,
  rows: number,
): MazeBoardMetrics {
  // Generous paper margin around the maze so START / FINISH arrows & labels fit crisply!
  const outerPadX = Math.max(18, Math.min(44, canvasW * 0.04));
  const outerPadY = Math.max(14, Math.min(34, canvasH * 0.035));

  const availW = Math.max(160, canvasW - outerPadX * 2);
  const availH = Math.max(160, canvasH - outerPadY * 2);

  // Reserve space inside the paper sheet for the START & FINISH arrows outside the outer border
  const arrowPadCols = 2.6;
  const arrowPadRows = 2.4;

  const cellPx = Math.max(
    8,
    Math.min(
      46,
      availW / (cols + arrowPadCols),
      availH / (rows + arrowPadRows),
    ),
  );

  const boardW = cols * cellPx;
  const boardH = rows * cellPx;
  const sheetPadX = Math.max(36, cellPx * 1.45);
  const sheetPadY = Math.max(30, cellPx * 1.25);

  const sheetW = Math.min(availW, boardW + sheetPadX * 2);
  const sheetH = Math.min(availH, boardH + sheetPadY * 2);
  const sheetX = (canvasW - sheetW) * 0.5;
  const sheetY = (canvasH - sheetH) * 0.5;

  const originX = (canvasW - boardW) * 0.5;
  const originY = (canvasH - boardH) * 0.5;

  return { originX, originY, cellPx, boardW, boardH, sheetX, sheetY, sheetW, sheetH };
}

export function canvasPointToCell(
  px: number,
  py: number,
  metrics: MazeBoardMetrics,
  cols: number,
  rows: number,
): CellPos | null {
  const c = Math.floor((px - metrics.originX) / metrics.cellPx);
  const r = Math.floor((py - metrics.originY) / metrics.cellPx);
  if (r < 0 || r >= rows || c < 0 || c >= cols) return null;
  return { r, c };
}

function getSideOffset(side: CardinalSide): { dx: number; dy: number } {
  switch (side) {
    case 'N':
      return { dx: 0, dy: -1 };
    case 'E':
      return { dx: 1, dy: 0 };
    case 'S':
      return { dx: 0, dy: 1 };
    case 'W':
      return { dx: -1, dy: 0 };
  }
}

export function renderClassicMaze(opts: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  state: ClassicMazeState;
  themeId: PaperThemeId;
  timeSec: number;
  smoothTip: { x: number; y: number };
  isDrawing: boolean;
}): MazeBoardMetrics {
  const { ctx, width, height, state, themeId, timeSec, smoothTip, isDrawing } = opts;
  const { puzzle } = state;
  const { cols, rows, grid } = puzzle;
  const theme = PAPER_THEMES[themeId];
  const m = computeBoardMetrics(width, height, cols, rows);
  const S = m.cellPx;

  // 1. Desk / Backdrop fill
  ctx.fillStyle = theme.pageBg;
  ctx.fillRect(0, 0, width, height);

  // 2. Printed Paper Sheet Card with Soft Realistic Drop Shadow
  ctx.save();
  ctx.shadowColor = theme.sheetShadow;
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = theme.sheetBg;
  ctx.beginPath();
  ctx.roundRect(m.sheetX, m.sheetY, m.sheetW, m.sheetH, 10);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = theme.sheetBorder;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.roundRect(m.sheetX, m.sheetY, m.sheetW, m.sheetH, 10);
  ctx.stroke();

  // Clip interior paper textures (graph paper lines & school notebook red margin!)
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(m.sheetX + 1, m.sheetY + 1, m.sheetW - 2, m.sheetH - 2, 9);
  ctx.clip();

  // Subtle graph paper / newsprint guide lines inside the sheet
  ctx.strokeStyle = theme.gridLine;
  ctx.lineWidth = 1;
  ctx.beginPath();
  const gridStep = theme.id === 'notebook' ? S : Math.max(18, S);
  for (let gx = m.originX % gridStep; gx < m.sheetX + m.sheetW; gx += gridStep) {
    if (gx < m.sheetX) continue;
    ctx.moveTo(gx, m.sheetY);
    ctx.lineTo(gx, m.sheetY + m.sheetH);
  }
  for (let gy = m.originY % gridStep; gy < m.sheetY + m.sheetH; gy += gridStep) {
    if (gy < m.sheetY) continue;
    ctx.moveTo(m.sheetX, gy);
    ctx.lineTo(m.sheetX + m.sheetW, gy);
  }
  ctx.stroke();

  // Classic red left margin line for School Graph Paper theme!
  if (theme.marginLine) {
    const marginX = m.sheetX + Math.max(24, Math.min(48, m.sheetW * 0.05));
    ctx.strokeStyle = theme.marginLine;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(marginX, m.sheetY);
    ctx.lineTo(marginX, m.sheetY + m.sheetH);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.translate(m.originX, m.originY);

  // Subtle highlight tint on active cells for non-rectangular shapes so Circle/Diamond/Cross pop cleanly
  if (puzzle.shape !== 'rectangle') {
    ctx.fillStyle = theme.isDark ? 'rgba(255,255,255,0.03)' : 'rgba(20,24,31,0.026)';
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        if (grid[r][c].active) {
          ctx.fillRect(c * S, r * S, S + 0.4, S + 0.4);
        }
      }
    }
  }

  // 3. Optional Full Solution Answer Key (dashed crimson line like the back of a puzzle book!)
  if (state.solutionRevealed && puzzle.solution.length > 1) {
    drawCellPolyline(ctx, puzzle.solution, S, {
      color: theme.solutionColor,
      width: Math.max(2.2, S * 0.2),
      alpha: 0.72,
      dash: [S * 0.28, S * 0.22],
      extendStart: puzzle.startOpenSide,
      extendEnd: puzzle.exitOpenSide,
    });
  }

  // 4. Optional Short Hint Trail (gentle dashed gold/blue highlighter from pen tip!)
  if (state.hintPath.length > 1 && state.status !== 'solved') {
    drawCellPolyline(ctx, state.hintPath, S, {
      color: theme.hintColor,
      width: Math.max(2.6, S * 0.24),
      alpha: 0.85,
      dash: [S * 0.22, S * 0.18],
      dashOffset: -timeSec * S * 1.4,
    });
  }

  // 5. Player's Smooth Pen Ink Trail!
  if (state.path.length >= 1) {
    const startOff = getSideOffset(puzzle.startOpenSide);
    const entryX = (puzzle.start.c + 0.5 + startOff.dx * 0.78) * S;
    const entryY = (puzzle.start.r + 0.5 + startOff.dy * 0.78) * S;

    const pts: { x: number; y: number }[] = [{ x: entryX, y: entryY }];
    for (let i = 0; i < state.path.length; i += 1) {
      const p = state.path[i];
      if (i === state.path.length - 1 && state.status !== 'solved') {
        pts.push({ x: smoothTip.x * S, y: smoothTip.y * S });
      } else {
        pts.push({ x: (p.c + 0.5) * S, y: (p.r + 0.5) * S });
      }
    }
    if (state.status === 'solved') {
      const endOff = getSideOffset(puzzle.exitOpenSide);
      pts.push({
        x: (puzzle.exit.c + 0.5 + endOff.dx * 0.78) * S,
        y: (puzzle.exit.r + 0.5 + endOff.dy * 0.78) * S,
      });
    }

    // Soft highlighter halo under pen line
    ctx.save();
    ctx.strokeStyle = theme.penGlow;
    ctx.lineWidth = Math.max(5, S * 0.44);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    strokeSmoothPath(ctx, pts);

    // Crisp fountain-pen / marker ink line
    ctx.strokeStyle = theme.penColor;
    ctx.lineWidth = Math.max(2.6, S * 0.25);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    strokeSmoothPath(ctx, pts);
    ctx.restore();
  }

  // 6. Crisp Newspaper Ink Maze Walls (drawn cleanly over grid, with true open Start/Exit gaps!)
  const wallWidth = Math.max(1.8, Math.min(4.2, S * 0.135));
  ctx.save();
  ctx.strokeStyle = theme.wallColor;
  ctx.lineWidth = wallWidth;
  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';
  ctx.beginPath();

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const cell = grid[r][c];
      if (!cell.active) continue;
      const x = c * S;
      const y = r * S;

      // Always draw North & West walls of every active cell
      if (cell.walls & WALL_N) {
        ctx.moveTo(x, y);
        ctx.lineTo(x + S, y);
      }
      if (cell.walls & WALL_W) {
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + S);
      }
      // Draw South wall if at outer bottom edge or bordering an inactive shape cell
      if ((cell.walls & WALL_S) && (r === rows - 1 || !grid[r + 1][c].active)) {
        ctx.moveTo(x, y + S);
        ctx.lineTo(x + S, y + S);
      }
      // Draw East wall if at outer right edge or bordering an inactive shape cell
      if ((cell.walls & WALL_E) && (c === cols - 1 || !grid[r][c + 1].active)) {
        ctx.moveTo(x + S, y);
        ctx.lineTo(x + S, y + S);
      }
    }
  }
  ctx.stroke();
  ctx.restore();

  // 7. Classic Printed START -> and -> FINISH Arrows Outside the Open Gaps!
  drawBorderMarker(ctx, {
    cell: puzzle.start,
    side: puzzle.startOpenSide,
    cellPx: S,
    label: 'START',
    color: theme.startColor,
    pointInward: true,
    isDark: theme.isDark,
  });

  drawBorderMarker(ctx, {
    cell: puzzle.exit,
    side: puzzle.exitOpenSide,
    cellPx: S,
    label: 'FINISH',
    color: theme.finishColor,
    pointInward: false,
    isDark: theme.isDark,
  });

  // 8. Live Pen-Tip Nib Indicator (pulses gently so you know where to grab & draw!)
  if (state.status !== 'solved') {
    const tipX = smoothTip.x * S;
    const tipY = smoothTip.y * S;
    const pulse = 1 + Math.sin(timeSec * 4.5) * 0.14;
    const tipR = Math.max(4.5, S * 0.22);

    ctx.save();
    ctx.fillStyle = theme.penGlow;
    ctx.beginPath();
    ctx.arc(tipX, tipY, tipR * (isDrawing ? 1.85 : 1.55 * pulse), 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = theme.penColor;
    ctx.strokeStyle = theme.sheetBg;
    ctx.lineWidth = Math.max(1.5, S * 0.06);
    ctx.beginPath();
    ctx.arc(tipX, tipY, tipR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
  return m;
}

function strokeSmoothPath(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[]): void {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.stroke();
}

function drawCellPolyline(
  ctx: CanvasRenderingContext2D,
  cells: CellPos[],
  S: number,
  style: {
    color: string;
    width: number;
    alpha: number;
    dash?: number[];
    dashOffset?: number;
    extendStart?: CardinalSide;
    extendEnd?: CardinalSide;
  },
): void {
  const pts: { x: number; y: number }[] = [];
  if (style.extendStart) {
    const off = getSideOffset(style.extendStart);
    pts.push({
      x: (cells[0].c + 0.5 + off.dx * 0.72) * S,
      y: (cells[0].r + 0.5 + off.dy * 0.72) * S,
    });
  }
  for (const p of cells) {
    pts.push({ x: (p.c + 0.5) * S, y: (p.r + 0.5) * S });
  }
  if (style.extendEnd) {
    const last = cells[cells.length - 1];
    const off = getSideOffset(style.extendEnd);
    pts.push({
      x: (last.c + 0.5 + off.dx * 0.72) * S,
      y: (last.r + 0.5 + off.dy * 0.72) * S,
    });
  }

  ctx.save();
  ctx.globalAlpha = style.alpha;
  ctx.strokeStyle = style.color;
  ctx.lineWidth = style.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (style.dash) ctx.setLineDash(style.dash);
  if (style.dashOffset) ctx.lineDashOffset = style.dashOffset;
  strokeSmoothPath(ctx, pts);
  ctx.restore();
}

function drawBorderMarker(
  ctx: CanvasRenderingContext2D,
  opts: {
    cell: CellPos;
    side: CardinalSide;
    cellPx: number;
    label: string;
    color: string;
    pointInward: boolean;
    isDark: boolean;
  },
): void {
  const { cell, side, cellPx: S, label, color, pointInward } = opts;
  const off = getSideOffset(side);
  const cx = (cell.c + 0.5) * S;
  const cy = (cell.r + 0.5) * S;

  // Arrow sits right outside the open wall gap
  const arrowDist = S * 0.82;
  const ax = cx + off.dx * arrowDist;
  const ay = cy + off.dy * arrowDist;

  const dirX = pointInward ? -off.dx : off.dx;
  const dirY = pointInward ? -off.dy : off.dy;
  const angle = Math.atan2(dirY, dirX);
  const sz = Math.max(5.5, Math.min(11, S * 0.3));

  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(sz * 0.9, 0);
  ctx.lineTo(-sz * 0.65, -sz * 0.68);
  ctx.lineTo(-sz * 0.3, 0);
  ctx.lineTo(-sz * 0.65, sz * 0.68);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Crisp newspaper-style label beside the arrow
  const fontSize = Math.max(8.5, Math.min(11.5, S * 0.34));
  ctx.save();
  ctx.font = `800 ${fontSize}px "Outfit", system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';

  if (side === 'W') {
    ctx.textAlign = 'right';
    ctx.fillText(label, ax - sz * 1.05, ay);
  } else if (side === 'E') {
    ctx.textAlign = 'left';
    ctx.fillText(label, ax + sz * 1.05, ay);
  } else if (side === 'N') {
    ctx.textAlign = 'center';
    ctx.fillText(label, ax, ay - sz * 1.25);
  } else {
    ctx.textAlign = 'center';
    ctx.fillText(label, ax, ay + sz * 1.25);
  }
  ctx.restore();
}
