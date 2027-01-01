import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  Eraser,
  Flame,
  Lightbulb,
  Moon,
  Pause,
  Pencil,
  Play,
  Printer,
  Redo2,
  RefreshCw,
  Shield,
  ShieldOff,
  Sparkles,
  Sun,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { sudokuAudio } from './game/audio';
import {
  loadSavedGame,
  loadStats,
  loadTheme,
  recordWin,
  saveActiveGame,
  saveStats,
  saveTheme,
} from './game/storage';
import {
  arePeers,
  boxOf,
  cleanPeerNotes,
  colOf,
  computeAutoNotes,
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  generatePuzzle,
  getBoxIndices,
  getColIndices,
  getCompletedUnits,
  getConflictIndices,
  getRemainingDigitCounts,
  getRowIndices,
  getSmartHint,
  getTodayDateKey,
  indexOfRC,
  isBoardSolved,
  rowOf,
} from './game/sudokuEngine';
import {
  Difficulty,
  HistoryEntry,
  SmartHint,
  SudokuPuzzle,
  SudokuStats,
  ThemeMode,
} from './game/types';

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const App: React.FC = () => {
  const initialSaved = useMemo(() => loadSavedGame(), []);

  const [theme, setTheme] = useState<ThemeMode>(loadTheme);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [stats, setStats] = useState<SudokuStats>(loadStats);

  const [puzzle, setPuzzle] = useState<SudokuPuzzle>(() =>
    initialSaved ? initialSaved.puzzle : generatePuzzle('medium'),
  );
  const [values, setValues] = useState<number[]>(() =>
    initialSaved ? initialSaved.values : puzzle.givens.slice(),
  );
  const [notes, setNotes] = useState<number[]>(() =>
    initialSaved ? initialSaved.notes : new Array<number>(81).fill(0),
  );
  const [mistakes, setMistakes] = useState<number>(() => initialSaved?.mistakes ?? 0);
  const [hintsUsed, setHintsUsed] = useState<number>(() => initialSaved?.hintsUsed ?? 0);
  const [elapsedSec, setElapsedSec] = useState<number>(() => initialSaved?.elapsedSec ?? 0);
  const [mistakeGuard, setMistakeGuard] = useState<boolean>(() => initialSaved?.mistakeGuard ?? true);
  const [isComplete, setIsComplete] = useState<boolean>(() => initialSaved?.isComplete ?? false);
  const [isFailed, setIsFailed] = useState<boolean>(() => initialSaved?.isFailed ?? false);
  const [isPaused, setIsPaused] = useState(false);

  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [notesMode, setNotesMode] = useState(false);
  const [fastFillDigit, setFastFillDigit] = useState<number | null>(null);
  const [activeHint, setActiveHint] = useState<SmartHint | null>(null);
  const [shakeIndex, setShakeIndex] = useState<number | null>(null);
  const [pulseCells, setPulseCells] = useState<Set<number>>(new Set());
  const [newBestAchieved, setNewBestAchieved] = useState(false);

  const [undoStack, setUndoStack] = useState<HistoryEntry[]>([]);
  const [redoStack, setRedoStack] = useState<HistoryEntry[]>([]);

  const completedUnitsRef = useRef(getCompletedUnits(values));
  const todayKey = useMemo(() => getTodayDateKey(), []);
  const dailyDoneToday = stats.completedDailyDates.includes(todayKey);

  // Sync theme to document & localStorage
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    sudokuAudio.setEnabled(soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    saveStats(stats);
  }, [stats]);

  // Persist active game seamlessly so switching hub games or refreshing preserves progress
  useEffect(() => {
    saveActiveGame({
      puzzle,
      values,
      notes,
      mistakes,
      hintsUsed,
      elapsedSec,
      mistakeGuard,
      isComplete,
      isFailed,
    });
  }, [puzzle, values, notes, mistakes, hintsUsed, elapsedSec, mistakeGuard, isComplete, isFailed]);

  // Live game timer (ticks only while active & unpaused)
  useEffect(() => {
    if (isPaused || isComplete || isFailed) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isPaused, isComplete, isFailed]);

  // Clear short animations cleanly
  useEffect(() => {
    if (shakeIndex === null) return;
    const t = window.setTimeout(() => setShakeIndex(null), 420);
    return () => window.clearTimeout(t);
  }, [shakeIndex]);

  useEffect(() => {
    if (pulseCells.size === 0) return;
    const t = window.setTimeout(() => setPulseCells(new Set()), 650);
    return () => window.clearTimeout(t);
  }, [pulseCells]);

  const conflicts = useMemo(() => getConflictIndices(values), [values]);
  const remainingCounts = useMemo(
    () => getRemainingDigitCounts(values, puzzle.solution, mistakeGuard),
    [values, puzzle.solution, mistakeGuard],
  );
  const filledCount = useMemo(() => values.filter((v) => v > 0).length, [values]);

  // Active spotlight digit (from locked Fast-Fill digit OR selected filled cell)
  const spotlightDigit = useMemo(() => {
    if (fastFillDigit !== null) return fastFillDigit;
    if (selectedIndex !== null && values[selectedIndex] > 0) return values[selectedIndex];
    return null;
  }, [fastFillDigit, selectedIndex, values]);

  const hintHighlightSet = useMemo(
    () => new Set<number>(activeHint ? activeHint.highlightCells : []),
    [activeHint],
  );

  const startNewGame = useCallback((diff: Difficulty, reusePuzzle?: SudokuPuzzle) => {
    const nextPuzzle = reusePuzzle ?? generatePuzzle(diff);
    const freshValues = nextPuzzle.givens.slice();
    setPuzzle(nextPuzzle);
    setValues(freshValues);
    setNotes(new Array<number>(81).fill(0));
    setMistakes(0);
    setHintsUsed(0);
    setElapsedSec(0);
    setIsComplete(false);
    setIsFailed(false);
    setIsPaused(false);
    setSelectedIndex(null);
    setFastFillDigit(null);
    setActiveHint(null);
    setNewBestAchieved(false);
    setUndoStack([]);
    setRedoStack([]);
    completedUnitsRef.current = getCompletedUnits(freshValues);
  }, []);

  const pushHistory = useCallback(() => {
    setUndoStack((prev) => [
      ...prev.slice(-60),
      { values: values.slice(), notes: notes.slice(), selectedIndex },
    ]);
    setRedoStack([]);
  }, [values, notes, selectedIndex]);

  const triggerCelebrationCheck = useCallback(
    (nextValues: number[], currentElapsed: number) => {
      const nextUnits = getCompletedUnits(nextValues);
      const prevUnits = completedUnitsRef.current;
      const newlyCompleted = new Set<number>();

      for (const r of nextUnits.rows) {
        if (!prevUnits.rows.has(r)) {
          for (const idx of getRowIndices(r)) newlyCompleted.add(idx);
        }
      }
      for (const c of nextUnits.cols) {
        if (!prevUnits.cols.has(c)) {
          for (const idx of getColIndices(c)) newlyCompleted.add(idx);
        }
      }
      for (const b of nextUnits.boxes) {
        if (!prevUnits.boxes.has(b)) {
          for (const idx of getBoxIndices(b)) newlyCompleted.add(idx);
        }
      }
      completedUnitsRef.current = nextUnits;

      if (isBoardSolved(nextValues)) {
        setIsComplete(true);
        setActiveHint(null);
        setFastFillDigit(null);
        setPulseCells(new Set(Array.from({ length: 81 }, (_, i) => i)));
        sudokuAudio.playVictory();

        setStats((prev) => {
          const prevBest = prev.bestTimes[puzzle.difficulty];
          if (prevBest === undefined || currentElapsed < prevBest) {
            setNewBestAchieved(true);
          }
          return recordWin(prev, puzzle.difficulty, currentElapsed, puzzle.dateKey);
        });
        return true;
      }

      if (newlyCompleted.size > 0) {
        setPulseCells(newlyCompleted);
        sudokuAudio.playUnitComplete();
      }
      return false;
    },
    [puzzle.difficulty, puzzle.dateKey],
  );

  const applyDigitToCell = useCallback(
    (idx: number, digit: number) => {
      if (isPaused || isComplete || isFailed) return;
      if (puzzle.givens[idx] !== 0) return;

      setActiveHint(null);

      // Pencil Notes Mode
      if (notesMode) {
        if (values[idx] !== 0) return;
        pushHistory();
        const bit = 1 << digit;
        setNotes((prev) => {
          const next = prev.slice();
          next[idx] ^= bit;
          return next;
        });
        sudokuAudio.playNote();
        return;
      }

      // Same digit already in cell -> toggle erase cleanly
      if (values[idx] === digit) {
        pushHistory();
        const nextValues = values.slice();
        nextValues[idx] = 0;
        setValues(nextValues);
        completedUnitsRef.current = getCompletedUnits(nextValues);
        sudokuAudio.playErase();
        return;
      }

      pushHistory();
      const nextValues = values.slice();
      nextValues[idx] = digit;
      setValues(nextValues);

      const isWrong = mistakeGuard && digit !== puzzle.solution[idx];
      const nextConflicts = getConflictIndices(nextValues);

      if (isWrong) {
        const nextMistakes = mistakes + 1;
        setMistakes(nextMistakes);
        setShakeIndex(idx);
        sudokuAudio.playError();
        if (nextMistakes >= DIFFICULTIES[puzzle.difficulty].maxMistakes) {
          setIsFailed(true);
        }
        return;
      }

      // Clean peer pencil marks when placing a valid digit
      setNotes((prev) => cleanPeerNotes(prev, idx, digit));

      if (nextConflicts.has(idx)) {
        setShakeIndex(idx);
        sudokuAudio.playError();
        return;
      }

      const solved = triggerCelebrationCheck(nextValues, elapsedSec);
      if (!solved) {
        sudokuAudio.playPlace(digit);
      }
    },
    [
      elapsedSec,
      isComplete,
      isFailed,
      isPaused,
      mistakeGuard,
      mistakes,
      notesMode,
      pushHistory,
      puzzle.difficulty,
      puzzle.givens,
      puzzle.solution,
      triggerCelebrationCheck,
      values,
    ],
  );

  const eraseCell = useCallback(
    (idx: number | null) => {
      if (idx === null || isPaused || isComplete || isFailed) return;
      if (puzzle.givens[idx] !== 0) return;
      if (values[idx] === 0 && notes[idx] === 0) return;

      pushHistory();
      setActiveHint(null);
      if (values[idx] !== 0) {
        const nextValues = values.slice();
        nextValues[idx] = 0;
        setValues(nextValues);
        completedUnitsRef.current = getCompletedUnits(nextValues);
      } else {
        setNotes((prev) => {
          const next = prev.slice();
          next[idx] = 0;
          return next;
        });
      }
      sudokuAudio.playErase();
    },
    [isComplete, isFailed, isPaused, notes, pushHistory, puzzle.givens, values],
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0 || isPaused || isComplete || isFailed) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r, { values: values.slice(), notes: notes.slice(), selectedIndex }]);
    setUndoStack((u) => u.slice(0, -1));
    setValues(prev.values);
    setNotes(prev.notes);
    setSelectedIndex(prev.selectedIndex);
    setActiveHint(null);
    completedUnitsRef.current = getCompletedUnits(prev.values);
    sudokuAudio.playErase();
  }, [isComplete, isFailed, isPaused, notes, selectedIndex, undoStack, values]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0 || isPaused || isComplete || isFailed) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u, { values: values.slice(), notes: notes.slice(), selectedIndex }]);
    setRedoStack((r) => r.slice(0, -1));
    setValues(next.values);
    setNotes(next.notes);
    setSelectedIndex(next.selectedIndex);
    setActiveHint(null);
    completedUnitsRef.current = getCompletedUnits(next.values);
    sudokuAudio.playNote();
  }, [isComplete, isFailed, isPaused, notes, redoStack, selectedIndex, values]);

  const handleAutoNotes = useCallback(() => {
    if (isPaused || isComplete || isFailed) return;
    pushHistory();
    setNotes(computeAutoNotes(values));
    sudokuAudio.playNote();
  }, [isComplete, isFailed, isPaused, pushHistory, values]);

  const handleSmartHint = useCallback(() => {
    if (isPaused || isComplete || isFailed) return;
    const hint = getSmartHint(values, puzzle.solution, puzzle.givens, selectedIndex);
    if (!hint) return;

    pushHistory();
    const nextValues = values.slice();
    nextValues[hint.index] = hint.digit;
    setValues(nextValues);
    setNotes((prev) => cleanPeerNotes(prev, hint.index, hint.digit));
    setSelectedIndex(hint.index);
    setHintsUsed((h) => h + 1);
    setActiveHint(hint);

    const solved = triggerCelebrationCheck(nextValues, elapsedSec);
    if (!solved) {
      sudokuAudio.playHint();
    }
  }, [
    elapsedSec,
    isComplete,
    isFailed,
    isPaused,
    pushHistory,
    puzzle.givens,
    puzzle.solution,
    selectedIndex,
    triggerCelebrationCheck,
    values,
  ]);

  const handleCellClick = useCallback(
    (idx: number) => {
      if (isPaused || isComplete || isFailed) return;
      setSelectedIndex(idx);
      if (fastFillDigit !== null && puzzle.givens[idx] === 0) {
        applyDigitToCell(idx, fastFillDigit);
      }
    },
    [applyDigitToCell, fastFillDigit, isComplete, isFailed, isPaused, puzzle.givens],
  );

  const handlePadDigit = useCallback(
    (digit: number) => {
      if (isPaused || isComplete || isFailed) return;
      if (fastFillDigit !== null) {
        setFastFillDigit((prev) => (prev === digit ? null : digit));
        return;
      }
      if (selectedIndex !== null && puzzle.givens[selectedIndex] === 0) {
        applyDigitToCell(selectedIndex, digit);
      } else {
        // Clicking a digit while no editable cell is selected locks/spotlights it cleanly
        setFastFillDigit(digit);
      }
    },
    [applyDigitToCell, fastFillDigit, isComplete, isFailed, isPaused, puzzle.givens, selectedIndex],
  );

  // Full keyboard navigation & shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey && e.key.toLowerCase() === 'r') return;
      const key = e.key;

      if ((e.ctrlKey || e.metaKey) && key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (key === 'p' || key === 'P') {
        if (!isComplete && !isFailed) {
          e.preventDefault();
          setIsPaused((p) => !p);
        }
        return;
      }

      if (isPaused || isComplete || isFailed) return;

      if (key >= '1' && key <= '9') {
        e.preventDefault();
        const digit = Number(key);
        if (selectedIndex !== null && puzzle.givens[selectedIndex] === 0) {
          applyDigitToCell(selectedIndex, digit);
        } else {
          setFastFillDigit((prev) => (prev === digit ? null : digit));
        }
        return;
      }

      if (key === 'Backspace' || key === 'Delete' || key === '0') {
        e.preventDefault();
        eraseCell(selectedIndex);
        return;
      }

      if (key === 'n' || key === 'N') {
        e.preventDefault();
        setNotesMode((m) => !m);
        return;
      }

      if (key === 'f' || key === 'F') {
        e.preventDefault();
        setFastFillDigit((prev) => (prev !== null ? null : spotlightDigit ?? 1));
        return;
      }

      if (key === 'h' || key === 'H') {
        e.preventDefault();
        handleSmartHint();
        return;
      }

      if (key === 'z' || key === 'Z') {
        e.preventDefault();
        handleUndo();
        return;
      }

      if (key === 'Escape') {
        setFastFillDigit(null);
        setActiveHint(null);
        return;
      }

      // Arrow / WASD grid navigation
      let dr = 0;
      let dc = 0;
      if (key === 'ArrowUp' || key === 'w' || key === 'W') dr = -1;
      else if (key === 'ArrowDown' || key === 's' || key === 'S') dr = 1;
      else if (key === 'ArrowLeft' || key === 'a' || key === 'A') dc = -1;
      else if (key === 'ArrowRight' || key === 'd' || key === 'D') dc = 1;

      if (dr !== 0 || dc !== 0) {
        e.preventDefault();
        setSelectedIndex((curr) => {
          if (curr === null) return 40; // Center cell R5C5
          const nr = (rowOf(curr) + dr + 9) % 9;
          const nc = (colOf(curr) + dc + 9) % 9;
          return indexOfRC(nr, nc);
        });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    applyDigitToCell,
    eraseCell,
    handleRedo,
    handleSmartHint,
    handleUndo,
    isComplete,
    isFailed,
    isPaused,
    puzzle.givens,
    selectedIndex,
    spotlightDigit,
  ]);

  const maxMistakes = DIFFICULTIES[puzzle.difficulty].maxMistakes;
  const bestForDiff = stats.bestTimes[puzzle.difficulty];
  const nextDifficulty: Difficulty | null =
    puzzle.difficulty === 'easy'
      ? 'medium'
      : puzzle.difficulty === 'medium'
      ? 'hard'
      : puzzle.difficulty === 'hard'
      ? 'expert'
      : null;

  return (
    <div className="sudoku-shell">
      {/* Slim Modern Top Header */}
      <header className="top-bar">
        <div className="brand-block">
          <div className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </div>
          <div className="brand-text">
            <h1>ZENGRID</h1>
            <span className="brand-sub">Classic Sudoku</span>
          </div>
        </div>

        {/* Difficulty & Daily Selector */}
        <div className="diff-strip" role="tablist" aria-label="Difficulty">
          {DIFFICULTY_ORDER.map((diff) => {
            const active = puzzle.difficulty === diff;
            return (
              <button
                key={diff}
                type="button"
                role="tab"
                aria-selected={active}
                className={`diff-pill ${active ? 'is-active' : ''} ${diff === 'daily' ? 'is-daily' : ''}`}
                onClick={() => startNewGame(diff)}
              >
                {diff === 'daily' && <Calendar size={13} />}
                <span>{DIFFICULTIES[diff].label}</span>
                {diff === 'daily' && dailyDoneToday && (
                  <span className="daily-check" title="Today's Daily completed">
                    <Check size={10} strokeWidth={3} />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Compact Status + Utility Actions */}
        <div className="top-tools">
          <button
            type="button"
            className={`stat-chip ${mistakeGuard && mistakes > 0 ? 'has-warn' : ''}`}
            onClick={() => setMistakeGuard((g) => !g)}
            title={
              mistakeGuard
                ? 'Mistake Guard ON (3 mistakes max) — click for Relaxed Mode'
                : 'Relaxed Mode (unlimited mistakes) — click to enable Mistake Guard'
            }
          >
            {mistakeGuard ? <Shield size={13} /> : <ShieldOff size={13} />}
            <span>{mistakeGuard ? `${mistakes}/${maxMistakes}` : 'Relaxed'}</span>
          </button>

          <button
            type="button"
            className="stat-chip timer-chip"
            onClick={() => !isComplete && !isFailed && setIsPaused((p) => !p)}
            title="Pause / Resume (P)"
          >
            {isPaused ? <Play size={13} /> : <Pause size={13} />}
            <span className="mono">{formatTime(elapsedSec)}</span>
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() => setTheme((t) => (t === 'paper' ? 'midnight' : 'paper'))}
            title={theme === 'paper' ? 'Switch to Midnight Dark' : 'Switch to Modern Paper Light'}
            aria-label="Toggle theme"
          >
            {theme === 'paper' ? <Moon size={16} /> : <Sun size={16} />}
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() => setSoundEnabled((s) => !s)}
            title={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
            aria-label="Toggle sound"
          >
            {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>

          <button
            type="button"
            className="icon-btn hide-mobile"
            onClick={() => window.print()}
            title="Print clean paper puzzle"
            aria-label="Print puzzle"
          >
            <Printer size={16} />
          </button>

          <button
            type="button"
            className="new-btn"
            onClick={() => startNewGame(puzzle.difficulty)}
            title="Generate a fresh puzzle"
          >
            <RefreshCw size={14} />
            <span>New</span>
          </button>
        </div>
      </header>

      {/* Main Play Workspace */}
      <main className="workspace">
        {/* 9x9 Crisp Sudoku Board Card */}
        <section className="board-stage" aria-label="Sudoku Board">
          <div className="board-card">
            <div className="print-banner">
              <strong>ZENGRID SUDOKU</strong> · {DIFFICULTIES[puzzle.difficulty].label}
              {puzzle.dateKey ? ` (${puzzle.dateKey})` : ''}
            </div>

            <div
              className={`sudoku-grid ${isPaused ? 'is-paused' : ''}`}
              role="grid"
              aria-label="9 by 9 Sudoku Grid"
            >
              {values.map((val, idx) => {
                const r = rowOf(idx);
                const c = colOf(idx);
                const isGiven = puzzle.givens[idx] !== 0;
                const isSelected = selectedIndex === idx;
                const isPeer = selectedIndex !== null && arePeers(selectedIndex, idx);
                const isSameDigit = spotlightDigit !== null && val === spotlightDigit;
                const isMistake =
                  !isGiven && val !== 0 && mistakeGuard && val !== puzzle.solution[idx];
                const isConflict = !isMistake && conflicts.has(idx);
                const isHintTarget = activeHint?.index === idx;
                const isHintScope = !isHintTarget && hintHighlightSet.has(idx);
                const isPulsing = pulseCells.has(idx);
                const isShaking = shakeIndex === idx;
                const noteMask = val === 0 ? notes[idx] : 0;

                const classes = ['cell'];
                if (isGiven) classes.push('is-given');
                else if (val !== 0) classes.push('is-entered');
                if (isSelected) classes.push('is-selected');
                else if (isSameDigit) classes.push('is-same-digit');
                else if (isHintTarget) classes.push('is-hint-target');
                else if (isHintScope) classes.push('is-hint-scope');
                else if (isPeer) classes.push('is-peer');

                if (isMistake || isConflict) classes.push('is-error');
                if (isPulsing) classes.push('is-pulse');
                if (isShaking) classes.push('is-shake');
                if (c === 2 || c === 5) classes.push('box-right');
                if (r === 2 || r === 5) classes.push('box-bottom');
                if ((boxOf(idx) % 2) === 1) classes.push('box-alt');

                return (
                  <button
                    key={idx}
                    type="button"
                    role="gridcell"
                    aria-label={`Row ${r + 1} Column ${c + 1}${val ? `, ${val}` : ', empty'}`}
                    aria-selected={isSelected}
                    className={classes.join(' ')}
                    onClick={() => handleCellClick(idx)}
                  >
                    {!isPaused && val !== 0 && <span className="cell-digit">{val}</span>}
                    {!isPaused && val === 0 && noteMask !== 0 && (
                      <div className="notes-grid" aria-hidden="true">
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => {
                          const has = (noteMask & (1 << d)) !== 0;
                          const matchNote = has && spotlightDigit === d;
                          return (
                            <span
                              key={d}
                              className={`note-num ${has ? 'is-on' : ''} ${matchNote ? 'is-match' : ''}`}
                            >
                              {has ? d : ''}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {isPaused && (
              <div className="pause-veil">
                <div className="pause-card">
                  <Pause size={26} />
                  <h2>Game Paused</h2>
                  <p>Take a breather — your timer is stopped and board is hidden.</p>
                  <button
                    type="button"
                    className="primary-btn"
                    onClick={() => setIsPaused(false)}
                  >
                    <Play size={16} />
                    <span>Resume Puzzle</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right / Bottom Control Panel */}
        <aside className="control-dock" aria-label="Puzzle Controls">
          {/* Quick Progress & Streak Meta */}
          <div className="dock-summary">
            <div className="summary-item">
              <span className="summary-label">Progress</span>
              <span className="summary-val mono">{filledCount}/81</span>
            </div>
            <div className="summary-item">
              <span className="summary-label">Best ({DIFFICULTIES[puzzle.difficulty].label})</span>
              <span className="summary-val mono">
                {bestForDiff !== undefined ? formatTime(bestForDiff) : '--:--'}
              </span>
            </div>
            <div className="summary-item">
              <span className="summary-label">Streak</span>
              <span className="summary-val mono streak-val">
                <Flame size={13} />
                {stats.currentStreak}
              </span>
            </div>
          </div>

          {/* Primary Action Toolbar */}
          <div className="tool-row">
            <button
              type="button"
              className="tool-btn"
              onClick={handleUndo}
              disabled={undoStack.length === 0 || isPaused || isComplete || isFailed}
              title="Undo (Z / Ctrl+Z)"
            >
              <Undo2 size={18} />
              <span>Undo</span>
            </button>

            <button
              type="button"
              className="tool-btn"
              onClick={handleRedo}
              disabled={redoStack.length === 0 || isPaused || isComplete || isFailed}
              title="Redo (Ctrl+Y)"
            >
              <Redo2 size={18} />
              <span>Redo</span>
            </button>

            <button
              type="button"
              className="tool-btn"
              onClick={() => eraseCell(selectedIndex)}
              disabled={
                selectedIndex === null ||
                puzzle.givens[selectedIndex] !== 0 ||
                isPaused ||
                isComplete ||
                isFailed
              }
              title="Erase cell (Backspace)"
            >
              <Eraser size={18} />
              <span>Erase</span>
            </button>

            <button
              type="button"
              className={`tool-btn ${notesMode ? 'is-toggled' : ''}`}
              onClick={() => setNotesMode((m) => !m)}
              title="Toggle Pencil Notes (N)"
            >
              <Pencil size={18} />
              <span>Notes</span>
              <em className="mini-tag">{notesMode ? 'ON' : 'OFF'}</em>
            </button>

            <button
              type="button"
              className="tool-btn"
              onClick={handleAutoNotes}
              disabled={isPaused || isComplete || isFailed}
              title="Auto-fill legal candidate notes in empty cells"
            >
              <Sparkles size={18} />
              <span>Auto</span>
            </button>

            <button
              type="button"
              className="tool-btn is-hint-btn"
              onClick={handleSmartHint}
              disabled={isPaused || isComplete || isFailed}
              title="Logical Smart Hint (H)"
            >
              <Lightbulb size={18} />
              <span>Hint</span>
            </button>
          </div>

          {/* Fast-Fill Mode Toggle Bar */}
          <div className="mode-strip">
            <button
              type="button"
              className={`fastfill-toggle ${fastFillDigit !== null ? 'is-on' : ''}`}
              onClick={() =>
                setFastFillDigit((prev) => (prev !== null ? null : spotlightDigit ?? 1))
              }
              title="Fast-Fill Mode (F): lock a digit and tap cells rapidly"
            >
              <Zap size={14} />
              <span>
                {fastFillDigit !== null
                  ? `Fast Fill Locked: ${fastFillDigit} (tap cells)`
                  : 'Fast Fill Mode (tap digit to lock)'}
              </span>
            </button>
          </div>

          {/* Tactile 3x3 Number Pad (1-9) */}
          <div className="numpad" role="group" aria-label="Number Pad">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => {
              const rem = remainingCounts[d];
              const isDone = rem === 0;
              const isLocked = fastFillDigit === d;
              const isSpotlit = spotlightDigit === d;
              return (
                <button
                  key={d}
                  type="button"
                  className={`num-key ${isDone ? 'is-done' : ''} ${isLocked ? 'is-locked' : ''} ${isSpotlit ? 'is-spotlit' : ''}`}
                  onClick={() => handlePadDigit(d)}
                  disabled={isPaused || isComplete || isFailed}
                >
                  <span className="num-label">{d}</span>
                  <span className="num-rem">
                    {isDone ? <Check size={11} strokeWidth={3} /> : rem}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Smart Hint Explanation Card or Subtle Controls Tip */}
          {activeHint ? (
            <div className="hint-card" role="status">
              <div className="hint-head">
                <Lightbulb size={15} />
                <strong>Smart Hint</strong>
                <button
                  type="button"
                  className="hint-close"
                  onClick={() => setActiveHint(null)}
                  aria-label="Dismiss hint"
                >
                  ×
                </button>
              </div>
              <p>{activeHint.reason}</p>
            </div>
          ) : (
            <div className="kbd-tip">
              <span>
                <kbd>1–9</kbd> Enter · <kbd>N</kbd> Notes · <kbd>F</kbd> Fast Fill · <kbd>H</kbd>{' '}
                Hint · <kbd>Z</kbd> Undo · <kbd>Arrows</kbd> Move
              </span>
            </div>
          )}
        </aside>
      </main>

      {/* Victory Celebration Modal */}
      {isComplete && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Puzzle Solved">
          <div className="modal-card">
            <div className="modal-badge is-win">
              <Trophy size={28} />
            </div>
            <h2>Puzzle Solved!</h2>
            <p className="modal-sub">
              {DIFFICULTIES[puzzle.difficulty].label} Sudoku
              {puzzle.dateKey ? ` · ${puzzle.dateKey}` : ''} completed cleanly.
              {newBestAchieved && <strong className="new-best-pill">NEW BEST TIME!</strong>}
            </p>

            <div className="modal-stats">
              <div>
                <span>Time</span>
                <strong className="mono">{formatTime(elapsedSec)}</strong>
              </div>
              <div>
                <span>Mistakes</span>
                <strong className="mono">{mistakes}</strong>
              </div>
              <div>
                <span>Hints</span>
                <strong className="mono">{hintsUsed}</strong>
              </div>
              <div>
                <span>Streak</span>
                <strong className="mono">{stats.currentStreak}</strong>
              </div>
            </div>

            <div className="modal-actions">
              <button
                type="button"
                className="primary-btn"
                onClick={() => startNewGame(puzzle.difficulty)}
              >
                <RefreshCw size={16} />
                <span>Play Again</span>
              </button>
              {nextDifficulty && (
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => startNewGame(nextDifficulty)}
                >
                  <span>Try {DIFFICULTIES[nextDifficulty].label}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mistake Limit Reached Modal */}
      {isFailed && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Mistake Limit Reached"
        >
          <div className="modal-card">
            <div className="modal-badge is-fail">
              <Shield size={28} />
            </div>
            <h2>3 Mistakes Reached</h2>
            <p className="modal-sub">
              Want to keep finishing this puzzle in Relaxed Mode, retry the same grid, or start a
              fresh board?
            </p>

            <div className="modal-actions">
              <button
                type="button"
                className="primary-btn"
                onClick={() => {
                  setMistakeGuard(false);
                  setIsFailed(false);
                }}
              >
                <Play size={16} />
                <span>Continue (Relaxed)</span>
              </button>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => startNewGame(puzzle.difficulty, puzzle)}
              >
                <span>Retry Board</span>
              </button>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => startNewGame(puzzle.difficulty)}
              >
                <span>New Puzzle</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
