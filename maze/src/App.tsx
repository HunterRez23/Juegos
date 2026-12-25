import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Eraser,
  Eye,
  EyeOff,
  Lightbulb,
  Moon,
  Printer,
  RefreshCw,
  Sun,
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
import { DIFFICULTIES, DIFFICULTY_ORDER, PEN_COLORS, PEN_ORDER } from './game/themes';
import { ClassicMazeState, MazeDifficultyId, PenColorId } from './game/types';

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export default function App() {
  const [difficulty, setDifficulty] = useState<MazeDifficultyId>('medium');
  const [penColorId, setPenColorId] = useState<PenColorId>('blue');
  const [darkMode, setDarkMode] = useState(false);
  const [muted, setMuted] = useState(false);
  const [records, setRecords] = useState<ClassicMazeRecords>(() => loadClassicRecords());
  const [puzzleNum, setPuzzleNum] = useState(1);

  const [uiStatus, setUiStatus] = useState<'ready' | 'playing' | 'solved'>('ready');
  const [uiElapsed, setUiElapsed] = useState(0);
  const [uiSolutionRevealed, setUiSolutionRevealed] = useState(false);
  const [isNewBest, setIsNewBest] = useState(false);
  const [dismissedSolveCard, setDismissedSolveCard] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const metricsRef = useRef<MazeBoardMetrics | null>(null);
  const penColorRef = useRef<PenColorId>(penColorId);
  penColorRef.current = penColorId;
  const darkModeRef = useRef<boolean>(darkMode);
  darkModeRef.current = darkMode;

  const stateRef = useRef<ClassicMazeState>(
    createClassicMazeState({ difficulty: 'medium', puzzleNumber: 1 }),
  );
  const smoothTipRef = useRef<{ x: number; y: number }>({
    x: stateRef.current.puzzle.start.c + 0.5,
    y: stateRef.current.puzzle.start.r + 0.5,
  });

  const isDrawingRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);
  const keysHeldRef = useRef<Set<string>>(new Set());
  const keyStepTimerRef = useRef(0);

  const handleStepResult = useCallback((res: PenStepResult) => {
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
        elapsedSec: st.elapsedSec,
        assisted: st.solutionRevealed,
      });
      setRecords(saved.records);
      setIsNewBest(saved.isNewBest);
    }
  }, []);

  const generateNewPuzzle = useCallback(
    (nextDiff?: MazeDifficultyId) => {
      const d = nextDiff ?? difficulty;
      const nextNum = puzzleNum + 1;

      setDifficulty(d);
      setPuzzleNum(nextNum);
      setUiStatus('ready');
      setUiElapsed(0);
      setUiSolutionRevealed(false);
      setIsNewBest(false);
      setDismissedSolveCard(false);

      const fresh = createClassicMazeState({
        difficulty: d,
        puzzleNumber: nextNum,
      });
      stateRef.current = fresh;
      smoothTipRef.current = {
        x: fresh.puzzle.start.c + 0.5,
        y: fresh.puzzle.start.r + 0.5,
      };
    },
    [difficulty, puzzleNum],
  );

  const handleHint = useCallback(() => {
    if (requestHint(stateRef.current)) {
      mazeAudio.playHint();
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

  // Keyboard navigation (Arrow Keys / WASD + Z Undo + C Clear + H Hint + N New)
  useEffect(() => {
    const getDir = (code: string): [-1 | 0 | 1, -1 | 0 | 1] | null => {
      if (code === 'ArrowUp' || code === 'KeyW') return [-1, 0];
      if (code === 'ArrowDown' || code === 'KeyS') return [1, 0];
      if (code === 'ArrowLeft' || code === 'KeyA') return [0, -1];
      if (code === 'ArrowRight' || code === 'KeyD') return [0, 1];
      return null;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const dir = getDir(e.code);
      if (dir) {
        e.preventDefault();
        if (!keysHeldRef.current.has(e.code)) {
          keysHeldRef.current.add(e.code);
          keyStepTimerRef.current = 0.14;
          handleStepResult(stepPenCardinal(stateRef.current, dir[0], dir[1]));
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
  }, [generateNewPuzzle, handleBacktrack, handleClear, handleHint, handleStepResult]);

  // 60 FPS Crisp Full-Map Canvas Loop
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
            handleStepResult(stepPenCardinal(st, dr, dc));
          }
        }
      }

      const head = st.path[st.path.length - 1];
      const lerp = 1 - Math.exp(-28 * dt);
      smoothTipRef.current.x += (head.c + 0.5 - smoothTipRef.current.x) * lerp;
      smoothTipRef.current.y += (head.r + 0.5 - smoothTipRef.current.y) * lerp;

      metricsRef.current = renderClassicMaze({
        ctx,
        width: cssW,
        height: cssH,
        state: st,
        penColorId: penColorRef.current,
        darkMode: darkModeRef.current,
        smoothTip: smoothTipRef.current,
      });
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [handleStepResult]);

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
    handleStepResult(movePenTowardCell(stateRef.current, cell));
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

  const bestSec = records.bestTimes[difficulty];
  const activePen = PEN_COLORS[penColorId];

  return (
    <div
      className={`maze-shell ${darkMode ? 'is-dark' : ''}`}
      style={{ '--pen-accent': activePen.hex } as React.CSSProperties}
    >
      {/* Clean Printable Worksheet Header */}
      <div className="print-only-header">
        <h1>CLASSIC MAZE #{puzzleNum}</h1>
        <p>Find the path from START to FINISH.</p>
      </div>

      {/* Modern Crisp Top Bar */}
      <header className="maze-topbar no-print">
        <div className="bar-group">
          <div className="brand-chip">
            <div className="brand-icon">
              <Compass size={15} />
            </div>
            <div className="brand-labels">
              <strong className="brand-title">MAZE</strong>
              <span className="brand-num">PUZZLE #{puzzleNum}</span>
            </div>
          </div>

          <div className="seg-tabs" role="group" aria-label="Difficulty">
            {DIFFICULTY_ORDER.map((id) => (
              <button
                key={id}
                type="button"
                className={difficulty === id ? 'is-active' : ''}
                onClick={() => generateNewPuzzle(id)}
              >
                {DIFFICULTIES[id].label}
              </button>
            ))}
          </div>
        </div>

        <div className="bar-group">
          <div className="stat-pill" title="Elapsed Time">
            <Timer size={13} />
            <span>{formatTime(uiElapsed)}</span>
          </div>

          <div className="stat-pill pill-trophy" title="Puzzles Solved">
            <Trophy size={13} />
            <span>{records.solvedCount}</span>
          </div>

          <div className="pen-picker" role="group" aria-label="Ink color">
            {PEN_ORDER.map((pid) => (
              <button
                key={pid}
                type="button"
                className={`pen-swatch ${penColorId === pid ? 'is-active' : ''}`}
                style={{ backgroundColor: PEN_COLORS[pid].hex }}
                title={`${PEN_COLORS[pid].label} Ink`}
                onClick={() => setPenColorId(pid)}
              />
            ))}
          </div>

          <button
            type="button"
            className="icon-pill"
            onClick={() => setDarkMode((d) => !d)}
            title={darkMode ? 'Switch to Light Paper' : 'Switch to Dark Mode'}
          >
            {darkMode ? <Sun size={15} /> : <Moon size={15} />}
          </button>

          <button
            type="button"
            className="icon-pill"
            onClick={() => window.print()}
            title="Print clean maze worksheet"
          >
            <Printer size={15} />
          </button>

          <button
            type="button"
            className="icon-pill"
            onClick={handleToggleMute}
            title={muted ? 'Unmute' : 'Mute'}
          >
            {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>

          <button
            type="button"
            className="action-btn btn-accent"
            onClick={() => generateNewPuzzle()}
            title="Generate New Maze (N)"
          >
            <RefreshCw size={13} />
            <span>New Maze</span>
          </button>
        </div>
      </header>

      {/* Full-Viewport Classic Full-Map Maze Stage */}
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

        {uiStatus === 'solved' && !dismissedSolveCard && (
          <div className="modal-backdrop no-print">
            <div className="solved-modal">
              <div className="solved-icon-ring">
                <CheckCircle2 size={28} />
              </div>
              <h2>Maze Solved!</h2>
              <p className="solved-sub">
                {DIFFICULTIES[difficulty].label} Puzzle #{puzzleNum}
                {isNewBest ? ' · New Best Time!' : ''}
              </p>

              <div className="solved-grid">
                <div className="solved-tile">
                  <span>Time</span>
                  <strong>{formatTime(uiElapsed)}</strong>
                </div>
                <div className="solved-tile">
                  <span>Best</span>
                  <strong>{bestSec !== undefined ? formatTime(bestSec) : '--'}</strong>
                </div>
                <div className="solved-tile">
                  <span>Solved</span>
                  <strong>{records.solvedCount}</strong>
                </div>
              </div>

              <div className="solved-actions">
                <button
                  type="button"
                  className="action-btn btn-accent btn-full"
                  onClick={() => generateNewPuzzle()}
                >
                  <RefreshCw size={15} />
                  <span>Next Maze</span>
                </button>
                <button
                  type="button"
                  className="action-btn btn-full"
                  onClick={() => setDismissedSolveCard(true)}
                >
                  View Completed Maze
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Sleek Bottom Toolbar */}
      <footer className="maze-footer no-print">
        <div className="bar-group">
          <button
            type="button"
            className="action-btn"
            onClick={handleBacktrack}
            title="Undo back to last branch (Z or Right-Click)"
          >
            <Undo2 size={14} />
            <span>Undo</span>
            <kbd>Z</kbd>
          </button>

          <button
            type="button"
            className="action-btn"
            onClick={handleClear}
            title="Clear drawn path (C)"
          >
            <Eraser size={14} />
            <span>Clear</span>
            <kbd>C</kbd>
          </button>

          <button
            type="button"
            className="action-btn btn-hint"
            onClick={handleHint}
            title="Show next few steps (H)"
          >
            <Lightbulb size={14} />
            <span>Hint</span>
            <kbd>H</kbd>
          </button>

          <button
            type="button"
            className={`action-btn ${uiSolutionRevealed ? 'is-solution-on' : ''}`}
            onClick={handleToggleSolution}
          >
            {uiSolutionRevealed ? <EyeOff size={14} /> : <Eye size={14} />}
            <span>{uiSolutionRevealed ? 'Hide Solution' : 'Solution'}</span>
          </button>
        </div>

        <span className="footer-tip">
          Click &amp; drag to draw (drag back to erase) · or use <kbd>WASD</kbd>/<kbd>Arrows</kbd>
        </span>
      </footer>
    </div>
  );
}
