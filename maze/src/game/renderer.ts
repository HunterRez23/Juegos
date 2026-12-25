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
  cardX: number;
  cardY: number;
  cardW: number;
  cardH: number;
}

/**
 * Always scales cleanly so 100% of the entire maze fits on screen at once,
 * framed inside a crisp elevated paper card with room for START / FINISH badges.
 */
export function computeBoardMetrics(
  canvasW: number,
  canvasH: number,
  cols: number,
  rows: number,
): MazeBoardMetrics {
  const outerPadX = Math.max(14, Math.min(34, canvasW * 0.03));
  const outerPadY = Math.max(12, Math.min(26, canvasH * 0.028));

  const cardAvailW = Math.max(180, canvasW - outerPadX * 2);
  const cardAvailH = Math.max(180, canvasH - outerPadY * 2);

  const sideBadgePad = Math.max(66, Math.min(86, canvasW * 0.085));
  const vertPad = Math.max(18, Math.min(30, canvasH * 0.035));

  const availW = Math.max(120, cardAvailW - sideBadgePad * 2);
  const availH = Math.max(120, cardAvailH - vertPad * 2);

  const cellPx = Math.max(7, Math.min(availW / cols, availH / rows));
  const boardW = cols * cellPx;
  const boardH = rows * cellPx;

  const cardW = Math.min(cardAvailW, boardW + sideBadgePad * 2);
  const cardH = Math.min(cardAvailH, boardH + vertPad * 2);

  return {
    originX: (canvasW - boardW) * 0.5,
    originY: (canvasH - boardH) * 0.5,
    cellPx,
    boardW,
    boardH,
    cardX: (canvasW - cardW) * 0.5,
    cardY: (canvasH - cardH) * 0.5,
    cardW,
    cardH,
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
  darkMode: boolean;
  smoothTip: { x: number; y: number };
}): MazeBoardMetrics {
  const { ctx, width, height, state, penColorId, darkMode, smoothTip } = opts;
  const { puzzle } = state;
  const { cols, rows, grid } = puzzle;
  const m = computeBoardMetrics(width, height, cols, rows);
  const S = m.cellPx;
  const pen = PEN_COLORS[penColorId];

  const deskBg = darkMode ? '#0b1120' : '#edf2f8';
  const cardBg = darkMode ? '#111827' : '#ffffff';
  const cardBorder = darkMode ? '#243248' : '#dbe3ee';
  const wallColor = darkMode ? '#e2e8f0' : '#1e293b';
  const wallShadow = darkMode ? 'rgba(0, 0, 0, 0.35)' : 'rgba(15, 23, 42, 0.08)';
  const startTint = darkMode ? 'rgba(16, 185, 129, 0.18)' : 'rgba(16, 185, 129, 0.13)';
  const finishTint =
    state.status === 'solved'
      ? startTint
      : darkMode
        ? 'rgba(244, 63, 94, 0.2)'
        : 'rgba(244, 63, 94, 0.12)';
  const startAccent = darkMode ? '#34d399' : '#059669';
  const finishAccent = state.status === 'solved' ? startAccent : darkMode ? '#fb7185' : '#e11d48';
  const penStroke = darkMode && pen.id === 'pencil' ? '#94a3b8' : pen.hex;

  // 1. Clean Soft Studio Backdrop with Subtle Ambient Tint
  ctx.fillStyle = deskBg;
  ctx.fillRect(0, 0, width, height);

  const ambient = ctx.createRadialGradient(
    width * 0.5,
    height * 0.45,
    20,
    width * 0.5,
    height * 0.45,
    Math.max(width, height) * 0.65,
  );
  ambient.addColorStop(0, darkMode ? 'rgba(56, 189, 248, 0.08)' : 'rgba(37, 99, 235, 0.06)');
  ambient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = ambient;
  ctx.fillRect(0, 0, width, height);

  // 2. Elevated Modern Paper Card Framing the Entire Maze
  ctx.save();
  ctx.shadowColor = darkMode ? 'rgba(0, 0, 0, 0.45)' : 'rgba(15, 23, 42, 0.09)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = cardBg;
  ctx.beginPath();
  ctx.roundRect(m.cardX, m.cardY, m.cardW, m.cardH, 16);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = cardBorder;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.roundRect(m.cardX, m.cardY, m.cardW, m.cardH, 16);
  ctx.stroke();

  ctx.save();
  ctx.translate(m.originX, m.originY);

  // Subtle colored corner tints on Start and Finish cells
  ctx.fillStyle = startTint;
  ctx.fillRect(puzzle.start.c * S + 1, puzzle.start.r * S + 1, S - 2, S - 2);
  ctx.fillStyle = finishTint;
  ctx.fillRect(puzzle.exit.c * S + 1, puzzle.exit.r * S + 1, S - 2, S - 2);

  // 3. Optional Full Answer Key (clean rose dashed line)
  if (state.solutionRevealed && puzzle.solution.length > 1) {
    ctx.save();
    ctx.strokeStyle = '#f43f5e';
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = Math.max(2, S * 0.19);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([Math.max(4, S * 0.26), Math.max(3, S * 0.2)]);
    ctx.beginPath();
    ctx.moveTo(-S * 0.32, (puzzle.start.r + 0.5) * S);
    for (const p of puzzle.solution) {
      ctx.lineTo((p.c + 0.5) * S, (p.r + 0.5) * S);
    }
    ctx.lineTo(cols * S + S * 0.32, (puzzle.exit.r + 0.5) * S);
    ctx.stroke();
    ctx.restore();
  }

  // 4. Optional Short Hint Trail (crisp warm amber dashed guide)
  if (state.hintPath.length > 1 && state.status !== 'solved') {
    ctx.save();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = Math.max(2.2, S * 0.22);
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

  // 5. Player's Clean Gel-Pen Ink Path (crisp solid line + soft subtle highlight cushion)
  if (state.path.length >= 1) {
    const tracePath = () => {
      ctx.beginPath();
      ctx.moveTo(-S * 0.34, (puzzle.start.r + 0.5) * S);
      for (let i = 0; i < state.path.length; i += 1) {
        const p = state.path[i];
        if (i === state.path.length - 1 && state.status !== 'solved') {
          ctx.lineTo(smoothTip.x * S, smoothTip.y * S);
        } else {
          ctx.lineTo((p.c + 0.5) * S, (p.r + 0.5) * S);
        }
      }
      if (state.status === 'solved') {
        ctx.lineTo(cols * S + S * 0.34, (puzzle.exit.r + 0.5) * S);
      }
      ctx.stroke();
    };

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = pen.softRgba;
    ctx.lineWidth = Math.max(5.5, S * 0.44);
    tracePath();

    ctx.strokeStyle = penStroke;
    ctx.lineWidth = Math.max(2.4, S * 0.25);
    tracePath();
    ctx.restore();
  }

  // 6. Crisp Modern Slate-Ink Maze Walls with Delicate Depth Shadow
  const wallWidth = Math.max(1.9, Math.min(3.6, S * 0.135));
  const strokeMazeWalls = (color: string, offsetX: number, offsetY: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = wallWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const walls = grid[r][c].walls;
        const x = c * S + offsetX;
        const y = r * S + offsetY;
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
  };

  ctx.save();
  strokeMazeWalls(wallShadow, 0.8, 1.4);
  strokeMazeWalls(wallColor, 0, 0);
  ctx.restore();

  // 7. Crisp Modern Colored START & FINISH Badges Outside the Open Gaps
  const badgeFont = `800 ${Math.max(9.5, Math.min(11.5, S * 0.4))}px "Outfit", system-ui, sans-serif`;
  const arrowSize = Math.max(5.5, Math.min(8.5, S * 0.27));

  // START pill + emerald arrow
  {
    const sy = (puzzle.start.r + 0.5) * S;
    const ax = -S * 0.44;
    ctx.fillStyle = startAccent;
    ctx.beginPath();
    ctx.moveTo(ax + arrowSize * 0.72, sy);
    ctx.lineTo(ax - arrowSize * 0.58, sy - arrowSize * 0.56);
    ctx.lineTo(ax - arrowSize * 0.58, sy + arrowSize * 0.56);
    ctx.closePath();
    ctx.fill();

    ctx.font = badgeFont;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText('START', ax - arrowSize * 0.95, sy + 0.5);
  }

  // FINISH pill + coral/emerald arrow
  {
    const ey = (puzzle.exit.r + 0.5) * S;
    const ax = cols * S + S * 0.44;
    ctx.fillStyle = finishAccent;
    ctx.beginPath();
    ctx.moveTo(ax + arrowSize * 0.72, ey);
    ctx.lineTo(ax - arrowSize * 0.58, ey - arrowSize * 0.56);
    ctx.lineTo(ax - arrowSize * 0.58, ey + arrowSize * 0.56);
    ctx.closePath();
    ctx.fill();

    ctx.font = badgeFont;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('FINISH', ax + arrowSize * 1.05, ey + 0.5);
  }

  // 8. Clean Tactile Pen-Tip Dot at Head of Drawn Line
  if (state.status !== 'solved') {
    const tipX = smoothTip.x * S;
    const tipY = smoothTip.y * S;
    const tipR = Math.max(3.8, Math.min(7.2, S * 0.22));

    ctx.fillStyle = pen.softRgba;
    ctx.beginPath();
    ctx.arc(tipX, tipY, tipR * 1.65, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = penStroke;
    ctx.strokeStyle = cardBg;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(tipX, tipY, tipR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
  return m;
}
