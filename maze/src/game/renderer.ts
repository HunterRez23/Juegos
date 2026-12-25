import { PEN_COLORS } from './themes';
import {
  CellPos,
  ClassicMazeState,
  PenColorId,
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
}

/**
 * Always scales cleanly so 100% of the entire maze fits comfortably on screen at once —
 * zero scrolling, zero fog, pure black-and-white newspaper/school worksheet clarity!
 */
export function computeBoardMetrics(
  canvasW: number,
  canvasH: number,
  cols: number,
  rows: number,
): MazeBoardMetrics {
  const sideLabelPad = Math.max(58, Math.min(82, canvasW * 0.085));
  const topBotPad = Math.max(20, Math.min(36, canvasH * 0.04));

  const availW = Math.max(140, canvasW - sideLabelPad * 2);
  const availH = Math.max(140, canvasH - topBotPad * 2);

  const cellPx = Math.max(7, Math.min(availW / cols, availH / rows));
  const boardW = cols * cellPx;
  const boardH = rows * cellPx;

  return {
    originX: (canvasW - boardW) * 0.5,
    originY: (canvasH - boardH) * 0.5,
    cellPx,
    boardW,
    boardH,
  };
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

export function renderClassicMaze(opts: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  state: ClassicMazeState;
  penColorId: PenColorId;
  smoothTip: { x: number; y: number };
}): MazeBoardMetrics {
  const { ctx, width, height, state, penColorId, smoothTip } = opts;
  const { puzzle } = state;
  const { cols, rows, grid } = puzzle;
  const m = computeBoardMetrics(width, height, cols, rows);
  const S = m.cellPx;
  const penHex = PEN_COLORS[penColorId].hex;

  // 1. Pure crisp white paper background (100% original black-and-white look!)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(m.originX, m.originY);

  // 2. Optional Full Answer Key (thin red dashed line when user toggles Show Solution)
  if (state.solutionRevealed && puzzle.solution.length > 1) {
    ctx.save();
    ctx.strokeStyle = '#dc2626';
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = Math.max(1.8, S * 0.18);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([Math.max(4, S * 0.25), Math.max(3, S * 0.2)]);
    ctx.beginPath();
    ctx.moveTo(-S * 0.35, (puzzle.start.r + 0.5) * S);
    for (const p of puzzle.solution) {
      ctx.lineTo((p.c + 0.5) * S, (p.r + 0.5) * S);
    }
    ctx.lineTo(cols * S + S * 0.35, (puzzle.exit.r + 0.5) * S);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Optional Short Hint Trail (dashed gray/amber guide from current pencil tip)
  if (state.hintPath.length > 1 && state.status !== 'solved') {
    ctx.save();
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = Math.max(2, S * 0.22);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([Math.max(4, S * 0.22), Math.max(3, S * 0.18)]);
    ctx.beginPath();
    state.hintPath.forEach((p, idx) => {
      const px = (p.c + 0.5) * S;
      const py = (p.r + 0.5) * S;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();
  }

  // 4. Player's Clean Drawn Pencil / Pen Path
  if (state.path.length >= 1) {
    ctx.save();
    ctx.strokeStyle = penHex;
    ctx.lineWidth = Math.max(2.2, S * 0.26);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-S * 0.38, (puzzle.start.r + 0.5) * S);
    for (let i = 0; i < state.path.length; i += 1) {
      const p = state.path[i];
      if (i === state.path.length - 1 && state.status !== 'solved') {
        ctx.lineTo(smoothTip.x * S, smoothTip.y * S);
      } else {
        ctx.lineTo((p.c + 0.5) * S, (p.r + 0.5) * S);
      }
    }
    if (state.status === 'solved') {
      ctx.lineTo(cols * S + S * 0.38, (puzzle.exit.r + 0.5) * S);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 5. Crisp Pure Solid Black Maze Walls (#000000)
  const wallWidth = Math.max(1.8, Math.min(3.5, S * 0.13));
  ctx.save();
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = wallWidth;
  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';
  ctx.beginPath();

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const walls = grid[r][c].walls;
      const x = c * S;
      const y = r * S;

      if (walls & WALL_N) {
        ctx.moveTo(x, y);
        ctx.lineTo(x + S, y);
      }
      if (walls & WALL_W) {
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + S);
      }
      if (r === rows - 1 && walls & WALL_S) {
        ctx.moveTo(x, y + S);
        ctx.lineTo(x + S, y + S);
      }
      if (c === cols - 1 && walls & WALL_E) {
        ctx.moveTo(x + S, y);
        ctx.lineTo(x + S, y + S);
      }
    }
  }
  ctx.stroke();
  ctx.restore();

  // 6. Pure Classic Black Printed "START ->" and "-> FINISH" Arrows Outside Openings
  const labelFont = `800 ${Math.max(10, Math.min(13, S * 0.42))}px "Inter", system-ui, sans-serif`;
  const arrowSize = Math.max(5.5, Math.min(9.5, S * 0.28));

  // START arrow pointing right into Top-Left opening
  {
    const sy = (puzzle.start.r + 0.5) * S;
    const ax = -S * 0.48;
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.moveTo(ax + arrowSize * 0.7, sy);
    ctx.lineTo(ax - arrowSize * 0.6, sy - arrowSize * 0.55);
    ctx.lineTo(ax - arrowSize * 0.6, sy + arrowSize * 0.55);
    ctx.closePath();
    ctx.fill();

    ctx.font = labelFont;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText('START', ax - arrowSize * 1.0, sy);
  }

  // FINISH arrow pointing right out of Bottom-Right opening
  {
    const ey = (puzzle.exit.r + 0.5) * S;
    const ax = cols * S + S * 0.48;
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.moveTo(ax + arrowSize * 0.7, ey);
    ctx.lineTo(ax - arrowSize * 0.6, ey - arrowSize * 0.55);
    ctx.lineTo(ax - arrowSize * 0.6, ey + arrowSize * 0.55);
    ctx.closePath();
    ctx.fill();

    ctx.font = labelFont;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('FINISH', ax + arrowSize * 1.1, ey);
  }

  // 7. Crisp Minimal Pen Tip Dot at Head of Drawn Line
  if (state.status !== 'solved') {
    const tipR = Math.max(3.5, Math.min(7, S * 0.21));
    ctx.fillStyle = penHex;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(smoothTip.x * S, smoothTip.y * S, tipR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
  return m;
}
