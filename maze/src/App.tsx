import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eraser,
  Eye,
  EyeOff,
  Lightbulb,
  PenTool,
  Printer,
  RefreshCw,
  Timer,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { mazeAudio } from './game/audio';
import {
  backtrackToLastJunction,
  clearPenTrail,
  createClassicMazeState,
  movePenTowardCell,
  PenStepResult,
  requestHint,
  stepPenCardinal,
} from './game/engine';
import { canvasPointToCell, MazeBoardMetrics, renderClassicMaze } from './game/renderer';
import { ClassicMazeRecords, loadClassicRecords, recordClassicSolve } from './game/storage';
import { DIFFICULTIES, DIFFICULTY_ORDER, PAPER_THEMES, SHAPES, THEME_ORDER } from './game/themes';
import { ClassicMazeState, MazeDifficultyId, MazeShapeId, PaperThemeId } from './game/types';

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export default function App() {
  const [difficulty, setDifficulty] = useState<MazeDifficultyId>('medium');
  const [shape, setShape] = useState<MazeShapeId>('rectangle');
  const [themeId, setThemeId] = useState<PaperThemeId>('newspaper');
  const [muted, setMuted] = useState(false);
  const [records, setRecords] = useState<ClassicMazeRecords>(() => loadClassicRecords());
  const [puzzleNum, setPuzzleNum] = useState(1);

  const [uiStatus, setUiStatus] = useState<'ready' | 'playing' | 'solved'>('ready');
  const [uiElapsed, setUiElapsed] = useState(0);
  const [uiHintsUsed, setUiHintsUsed] = useState(0);
  const [uiSolutionRevealed, setUiSolutionRevealed] = useState(false);
  const [isNewBest, setIsNewBest] = useState(false);
  const [dismissedSolveCard, setDismissedSolveCard] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const metricsRef = useRef<MazeBoardMetrics | null>(null);
  const themeIdRef = useRef<PaperThemeId>(themeId);
  themeIdRef.current = themeId;

  const stateRef = useRef<ClassicMazeState>(
    createClassicMazeState({ difficulty: 'medium', shape: 'rectangle', puzzleNumber: 1 }),
  );
  const smoothTipRef = useRef<{ x: number; y: number }>({
    x: stateRef.current.puzzle.start.c + 0.5,
    y: stateRef.current.puzzle.start.r + 0.5,
  });

  const isDrawingRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);
  const keysHeldRef = useRef<Set<string>>(new Set());
  const keyStepTimerRef = useRef(0);

  const handleSolveResult = useCallback((res: PenStepResult) => {
    const st = stateRef.current;
    if (res === 'advanced') {
      mazeAudio.playPenStep(false);
      setUiStatus(st.status);
    } else if (res === 'backtracked') {
      mazeAudio.playPenStep(true);
      setUiStatus(st.status);
    } else if (res === 'solved') {
      mazeAudio.playSolved();
      setUiStatus('solved');
      setUiElapsed(st.elapsedSec);
      setDismissedSolveCard(false);
      const saved = recordClassicSolve({
        difficulty: st.puzzle.difficulty,
        shape: st.puzzle.shape,
        elapsedSec: st.elapsedSec,
        assisted: st.solutionRevealed,
      });
      setRecords(saved.records);
      setIsNewBest(saved.isNewBest);
    }
  }, []);

  const generateNewPuzzle = useCallback(
    (opts?: { nextDiff?: MazeDifficultyId; nextShape?: MazeShapeId }) => {
      const d = opts?.nextDiff ?? difficulty;
      const sh = opts?.nextShape ?? shape;
      const nextNum = puzzleNum + 1;

      setDifficulty(d);
      setShape(sh);
      setPuzzleNum(nextNum);
      setUiStatus('ready');
      setUiElapsed(0);
      setUiHintsUsed(0);
      setUiSolutionRevealed(false);
      setIsNewBest(false);
      setDismissedSolveCard(false);

      const fresh = createClassicMazeState({
        difficulty: d,
        shape: sh,
        puzzleNumber: nextNum,
      });
      stateRef.current = fresh;
      smoothTipRef.current = {
        x: fresh.puzzle.start.c + 0.5,
        y: fresh.puzzle.start.r + 0.5,
      };
    },
    [difficulty, shape, puzzleNum],
  );

  const handleHint = useCallback(() => {
    if (requestHint(stateRef.current)) {
      mazeAudio.playHint();
      setUiHintsUsed(stateRef.current.hintsUsed);
    }
  }, []);

  const handleBacktrack = useCallback(() => {
    if (backtrackToLastJunction(stateRef.current)) {
      mazeAudio.playPenStep(true);
    }
  }, []);

  const handleClear = useCallback(() => {
    clearPenTrail(stateRef.current);
    const st = stateRef.current;
    smoothTipRef.current = { x: st.puzzle.start.c + 0.5, y: st.puzzle.start.r + 0.5 };
    setUiStatus(st.status);
    setDismissedSolveCard(false);
    mazeAudio.playPenStep(true);
  }, []);

  const handleToggleSolution = useCallback(() => {
    const st = stateRef.current;
    st.solutionRevealed = !st.solutionRevealed;
    setUiSolutionRevealed(st.solutionRevealed);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      mazeAudio.muted = next;
      return next;
    });
  }, []);

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  // Keyboard navigation (WASD / Arrow keys + Z Undo + H Hint + C Clear + N New)
  useEffect(() => {
    const getDirFromCode = (code: string): [-1 | 0 | 1, -1 | 0 | 1] | null => {
      if (code === 'ArrowUp' || code === 'KeyW') return [-1, 0];
      if (code === 'ArrowDown' || code === 'KeyS') return [1, 0];
      if (code === 'ArrowLeft' || code === 'KeyA') return [0, -1];
      if (code === 'ArrowRight' || code === 'KeyD') return [0, 1];
      return null;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const dir = getDirFromCode(e.code);
      if (dir) {
        e.preventDefault();
        if (!keysHeldRef.current.has(e.code)) {
          keysHeldRef.current.add(e.code);
          keyStepTimerRef.current = 0.14; // Brief initial hold delay before smooth repeat
          const res = stepPenCardinal(stateRef.current, dir[0], dir[1]);
          handleSolveResult(res);
        }
        return;
      }

      if (e.repeat) return;
      if (e.code === 'KeyZ' || e.code === 'Backspace') {
        e.preventDefault();
        handleBacktrack();
      } else if (e.code === 'KeyH') {
        handleHint();
      } else if (e.code === 'KeyC') {
        handleClear();
      } else if (e.code === 'KeyN') {
        generateNewPuzzle();
      } else if (e.code === 'Enter' && stateRef.current.status === 'solved') {
        generateNewPuzzle();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
    };

    const onBlur = () => {
      keysHeldRef.current.clear();
      isDrawingRef.current = false;
      activePointerIdRef.current = null;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [generateNewPuzzle, handleBacktrack, handleClear, handleHint, handleSolveResult]);

  // Smooth 60 FPS Render & Key-Hold Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cssW = stage.clientWidth || 900;
    let cssH = stage.clientHeight || 600;
    const resize = () => {
      cssW = Math.max(240, stage.clientWidth);
      cssH = Math.max(240, stage.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(stage);

    let rafId = 0;
    let lastNow = performance.now();
    let lastClockUi = 0;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      const st = stateRef.current;
      if (st.status === 'playing') {
        st.elapsedSec += dt;
        if (now - lastClockUi > 200) {
          lastClockUi = now;
          setUiElapsed(st.elapsedSec);
        }
      }

      // Smooth keyboard held-direction stepping
      if (st.status !== 'solved' && keysHeldRef.current.size > 0) {
        keyStepTimerRef.current -= dt;
        if (keyStepTimerRef.current <= 0) {
          keyStepTimerRef.current = 0.068;
          const keys = keysHeldRef.current;
          let dr: -1 | 0 | 1 = 0;
          let dc: -1 | 0 | 1 = 0;
          if (keys.has('ArrowUp') || keys.has('KeyW')) dr = -1;
          else if (keys.has('ArrowDown') || keys.has('KeyS')) dr = 1;
          else if (keys.has('ArrowLeft') || keys.has('KeyA')) dc = -1;
          else if (keys.has('ArrowRight') || keys.has('KeyD')) dc = 1;

          if (dr !== 0 || dc !== 0) {
            const res = stepPenCardinal(st, dr, dc);
            handleSolveResult(res);
          }
        }
      }

      // Smoothly interpolate pen tip dot toward head cell center
      const head = st.path[st.path.length - 1];
      const targetX = head.c + 0.5;
      const targetY = head.r + 0.5;
      const lerp = 1 - Math.exp(-26 * dt);
      smoothTipRef.current.x += (targetX - smoothTipRef.current.x) * lerp;
      smoothTipRef.current.y += (targetY - smoothTipRef.current.y) * lerp;

      metricsRef.current = renderClassicMaze({
        ctx,
        width: cssW,
        height: cssH,
        state: st,
        themeId: themeIdRef.current,
        timeSec: now / 1000,
        smoothTip: smoothTipRef.current,
        isDrawing: isDrawingRef.current,
      });
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [handleSolveResult]);

  // Pen Drawing Mouse & Touch Handlers!
  const applyPointerAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    const metrics = metricsRef.current;
    if (!canvas || !metrics) return;
    const rect = canvas.getBoundingClientRect();
    const cell = canvasPointToCell(
      clientX - rect.left,
      clientY - rect.top,
      metrics,
      stateRef.current.puzzle.cols,
      stateRef.current.puzzle.rows,
    );
    if (!cell) return;
    const res = movePenTowardCell(stateRef.current, cell);
    handleSolveResult(res);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button === 2) {
      e.preventDefault();
      handleBacktrack();
      return;
    }
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (stateRef.current.status === 'solved') return;

    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    activePointerIdRef.current = e.pointerId;
    applyPointerAt(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || activePointerIdRef.current !== e.pointerId) return;
    applyPointerAt(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current === e.pointerId) {
      isDrawingRef.current = false;
      activePointerIdRef.current = null;
    }
  };

  const theme = PAPER_THEMES[themeId];
  const bestTimeKey = `${difficulty}:${shape}`;
  const bestSec = records.bestTimes[bestTimeKey];

  return (
    <div
      className={`paper-shell ${theme.isDark ? 'is-dark' : ''}`}
      style={
        {
          '--page-bg': theme.pageBg,
          '--sheet-bg': theme.sheetBg,
          '--ink-text': theme.inkText,
          '--muted-text': theme.mutedText,
          '--border-col': theme.sheetBorder,
          '--accent': theme.accentHex,
        } as React.CSSProperties
      }
    >
      {/* Print-Only Newspaper Header (visible when user clicks Print!) */}
      <div className="print-only-header">
        <h1>CLASSIC MAZE · PUZZLE #{puzzleNum}</h1>
        <p>
          {DIFFICULTIES[difficulty].label} ({stateRef.current.puzzle.cols} ×{' '}
          {stateRef.current.puzzle.rows}) — Find the path from START to FINISH
        </p>
      </div>

      {/* Top Classic Puzzle Header Bar */}
      <header className="maze-header no-print">
        <div className="header-left">
          <div className="logo-mark">
            <PenTool size={15} />
          </div>
          <div className="logo-text">
            <span className="logo-title">CLASSIC MAZE</span>
            <span className="logo-sub">PUZZLE #{puzzleNum}</span>
          </div>

          <div className="seg-group" role="group" aria-label="Difficulty">
            {DIFFICULTY_ORDER.map((id) => (
              <button
                key={id}
                type="button"
                className={difficulty === id ? 'is-active' : ''}
                onClick={() => generateNewPuzzle({ nextDiff: id })}
                title={DIFFICULTIES[id].desc}
              >
                {DIFFICULTIES[id].label}
              </button>
            ))}
          </div>

          <div className="seg-group shape-group" role="group" aria-label="Maze shape">
            {SHAPES.map((s) => (
              <button
                key={s.id}
                type="button"
                className={shape === s.id ? 'is-active' : ''}
                onClick={() => generateNewPuzzle({ nextShape: s.id })}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="header-right">
          <div className="meta-chip" title="Elapsed time">
            <Timer size={13} />
            <span>{formatTime(uiElapsed)}</span>
          </div>

          <div className="meta-chip" title="Total puzzles solved">
            <Trophy size={13} />
            <span>{records.solvedCount}</span>
          </div>

          <div className="paper-swatches" role="group" aria-label="Paper style">
            {THEME_ORDER.map((tid) => (
              <button
                key={tid}
                type="button"
                className={`swatch-btn ${themeId === tid ? 'is-active' : ''}`}
                style={{
                  backgroundColor: PAPER_THEMES[tid].sheetBg,
                  borderColor: themeId === tid ? PAPER_THEMES[tid].accentHex : PAPER_THEMES[tid].sheetBorder,
                }}
                title={PAPER_THEMES[tid].name}
                onClick={() => setThemeId(tid)}
              >
                <span style={{ backgroundColor: PAPER_THEMES[tid].penColor }} />
              </button>
            ))}
          </div>

          <button
            type="button"
            className="tool-icon-btn"
            onClick={handlePrint}
            title="Print clean paper maze worksheet"
          >
            <Printer size={15} />
          </button>

          <button
            type="button"
            className="tool-icon-btn"
            onClick={handleToggleMute}
            title={muted ? 'Unmute' : 'Mute'}
          >
            {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>
        </div>
      </header>

      {/* Main Crisp Paper Maze Canvas */}
      <main className="maze-stage" ref={stageRef}>
        <canvas
          ref={canvasRef}
          className="maze-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onContextMenu={(e) => e.preventDefault()}
        />

        {/* Solved Stamp Modal */}
        {uiStatus === 'solved' && !dismissedSolveCard && (
          <div className="solved-overlay no-print">
            <div className="solved-card">
              <div className="solved-stamp">
                <CheckCircle2 size={24} />
                <span>MAZE SOLVED!</span>
              </div>

              <p className="solved-meta">
                {DIFFICULTIES[difficulty].label} ·{' '}
                {SHAPES.find((s) => s.id === shape)?.label} Puzzle #{puzzleNum}
                {isNewBest ? ' · New Best Time!' : ''}
              </p>

              <div className="solved-stats-grid">
                <div className="solved-stat">
                  <span>Time</span>
                  <strong>{formatTime(uiElapsed)}</strong>
                </div>
                <div className="solved-stat">
                  <span>Best</span>
                  <strong>{bestSec !== undefined ? formatTime(bestSec) : '--'}</strong>
                </div>
                <div className="solved-stat">
                  <span>Hints</span>
                  <strong>{uiHintsUsed}</strong>
                </div>
                <div className="solved-stat">
                  <span>Solved</span>
                  <strong>{records.solvedCount}</strong>
                </div>
              </div>

              <div className="solved-actions">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => generateNewPuzzle()}
                >
                  <RefreshCw size={15} />
                  <span>Next Maze</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setDismissedSolveCard(true)}
                >
                  View Completed Paper
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Compact Pen & Puzzle Toolbar */}
      <footer className="maze-toolbar no-print">
        <div className="toolbar-actions">
          <button type="button" className="tool-btn" onClick={handleBacktrack} title="Undo back to last branch (Z or Right-Click)">
            <Undo2 size={14} />
            <span>Undo Branch</span>
            <kbd>Z</kbd>
          </button>

          <button type="button" className="tool-btn" onClick={handleClear} title="Erase ink and start over (C)">
            <Eraser size={14} />
            <span>Clear</span>
            <kbd>C</kbd>
          </button>

          <button type="button" className="tool-btn" onClick={handleHint} title="Show next few steps (H)">
            <Lightbulb size={14} />
            <span>Hint</span>
            <kbd>H</kbd>
          </button>

          <button
            type="button"
            className={`tool-btn ${uiSolutionRevealed ? 'is-toggled' : ''}`}
            onClick={handleToggleSolution}
            title="Peek at the newspaper answer key"
          >
            {uiSolutionRevealed ? <EyeOff size={14} /> : <Eye size={14} />}
            <span>{uiSolutionRevealed ? 'Hide Answer' : 'Answer Key'}</span>
          </button>

          <button
            type="button"
            className="tool-btn btn-new-maze"
            onClick={() => generateNewPuzzle()}
            title="Generate a brand-new maze (N)"
          >
            <RefreshCw size={14} />
            <span>New Maze</span>
            <kbd>N</kbd>
          </button>
        </div>

        <div className="toolbar-tip">
          Draw with <strong>Mouse / Touch</strong> (drag back to erase) · or use{' '}
          <kbd>WASD</kbd>/<kbd>Arrows</kbd>
        </div>
      </footer>
    </div>
  );
}
