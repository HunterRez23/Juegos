import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Flame, RefreshCw, Sparkles } from 'lucide-react';
import { ConfettiBurst } from './components/ConfettiBurst';
import { Header } from './components/Header';
import { NewGameModal } from './components/NewGameModal';
import { StatsModal } from './components/StatsModal';
import { VictoryModal } from './components/VictoryModal';
import { WordBank } from './components/WordBank';
import { WordGrid } from './components/WordGrid';
import { generatePuzzle } from './engine/generator';
import { matchSelectedWord } from './engine/geometry';
import { getTodayDateKey } from './engine/prng';
import { CategoryId, Coord, Difficulty, FoundWord, GameStats, Puzzle } from './engine/types';
import { WORD_CATEGORIES } from './engine/wordPacks';
import { soundEngine } from './utils/sound';
import {
  loadSavedSession,
  loadSoundEnabled,
  loadStats,
  loadTheme,
  recordPuzzleCompletion,
  saveSession,
  saveSoundEnabled,
  saveTheme,
  ThemeMode,
} from './utils/storage';

interface StatusMessage {
  text: string;
  tone: 'neutral' | 'success' | 'streak' | 'hint' | 'warn';
}

function getInitialSession() {
  const saved = loadSavedSession();
  const today = getTodayDateKey();
  const isStaleDaily =
    saved?.puzzle.categoryId === 'daily' && saved.puzzle.dateKey !== today;

  if (saved && saved.puzzle.placedWords.length > 0 && !isStaleDaily) {
    return saved;
  }
  const initialPuzzle = generatePuzzle({
    difficulty: 'classic',
    categoryId: 'daily',
  });
  return {
    puzzle: initialPuzzle,
    foundWords: [] as FoundWord[],
    elapsedSeconds: 0,
    hintsUsed: 0,
    mysteryMode: false,
    completed: false,
  };
}

export const App: React.FC = () => {
  const initial = useMemo(() => getInitialSession(), []);

  const [puzzle, setPuzzle] = useState<Puzzle>(initial.puzzle);
  const [foundWords, setFoundWords] = useState<FoundWord[]>(initial.foundWords);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(initial.elapsedSeconds);
  const [hintsUsed, setHintsUsed] = useState<number>(initial.hintsUsed);
  const [mysteryMode, setMysteryMode] = useState<boolean>(initial.mysteryMode);
  const [completed, setCompleted] = useState<boolean>(initial.completed);

  const [paused, setPaused] = useState<boolean>(false);
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => loadSoundEnabled());
  const [stats, setStats] = useState<GameStats>(() => loadStats());

  const [selectionPreview, setSelectionPreview] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<StatusMessage>({
    text: 'Drag across letters or click start & end to uncover words',
    tone: 'neutral',
  });

  const [hintTargetWord, setHintTargetWord] = useState<string | null>(null);
  const [hintLevel, setHintLevel] = useState<number>(0);
  const [highlightedWord, setHighlightedWord] = useState<string | null>(null);
  const [lastFoundWord, setLastFoundWord] = useState<string | null>(null);
  const [shakeSelection, setShakeSelection] = useState<boolean>(false);

  const [showNewGame, setShowNewGame] = useState<boolean>(false);
  const [showStats, setShowStats] = useState<boolean>(false);
  const [showVictory, setShowVictory] = useState<boolean>(false);
  const [isNewBestTime, setIsNewBestTime] = useState<boolean>(false);
  const [celebrateBurst, setCelebrateBurst] = useState<boolean>(false);

  const lastFoundTimestampRef = useRef<number>(0);
  const comboCountRef = useRef<number>(0);
  const statusTimerRef = useRef<number | null>(null);

  // Sync theme to DOM & storage
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    saveTheme(theme);
  }, [theme]);

  // Sync sound setting
  useEffect(() => {
    soundEngine.setEnabled(soundEnabled);
    saveSoundEnabled(soundEnabled);
  }, [soundEnabled]);

  // Persist current session
  useEffect(() => {
    saveSession({
      puzzle,
      foundWords,
      elapsedSeconds,
      hintsUsed,
      mysteryMode,
      completed,
    });
  }, [puzzle, foundWords, elapsedSeconds, hintsUsed, mysteryMode, completed]);

  // Live timer (pauses automatically when modal open, paused, or completed)
  const anyModalOpen = showNewGame || showStats || showVictory;
  useEffect(() => {
    if (paused || completed || anyModalOpen) return;
    const id = window.setInterval(() => {
      setElapsedSeconds((sec) => sec + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [paused, completed, anyModalOpen]);

  const flashStatus = useCallback((msg: StatusMessage, resetAfterMs = 2600) => {
    setStatusMessage(msg);
    if (statusTimerRef.current) {
      window.clearTimeout(statusTimerRef.current);
    }
    if (resetAfterMs > 0) {
      statusTimerRef.current = window.setTimeout(() => {
        setStatusMessage({
          text: 'Drag across letters or click start & end to uncover words',
          tone: 'neutral',
        });
      }, resetAfterMs);
    }
  }, []);

  const unfoundWords = useMemo(() => {
    const foundSet = new Set(foundWords.map((w) => w.word));
    return puzzle.placedWords.filter((pw) => !foundSet.has(pw.word));
  }, [puzzle.placedWords, foundWords]);

  const hintCells = useMemo<Coord[]>(() => {
    if (!hintTargetWord || hintLevel <= 0) return [];
    const target = unfoundWords.find((w) => w.word === hintTargetWord);
    if (!target) return [];
    return target.cells.slice(0, Math.min(hintLevel, 2));
  }, [hintTargetWord, hintLevel, unfoundWords]);

  const handleSelectionChange = useCallback((preview: string) => {
    setSelectionPreview(preview);
  }, []);

  const handleCommitSelection = useCallback(
    (cells: Coord[]) => {
      const matched = matchSelectedWord(puzzle.grid, cells, unfoundWords);
      if (!matched) {
        soundEngine.playInvalid();
        setShakeSelection(true);
        window.setTimeout(() => setShakeSelection(false), 260);
        return;
      }

      const now = Date.now();
      if (now - lastFoundTimestampRef.current <= 12000) {
        comboCountRef.current += 1;
      } else {
        comboCountRef.current = 1;
      }
      lastFoundTimestampRef.current = now;

      const newFound: FoundWord = {
        word: matched.word,
        start: cells[0],
        end: cells[cells.length - 1],
        cells,
        colorIndex: foundWords.length,
        foundAtMs: now,
      };

      const nextFound = [...foundWords, newFound];
      setFoundWords(nextFound);
      setLastFoundWord(matched.word);
      window.setTimeout(() => {
        setLastFoundWord((curr) => (curr === matched.word ? null : curr));
      }, 650);

      if (hintTargetWord === matched.word) {
        setHintTargetWord(null);
        setHintLevel(0);
      }

      const isNowComplete = nextFound.length === puzzle.placedWords.length;

      if (isNowComplete) {
        soundEngine.playVictory();
        setCompleted(true);
        setCelebrateBurst(true);

        const prevBest = stats.bestTimeSeconds[puzzle.difficulty];
        const beatBest = prevBest === null || elapsedSeconds < prevBest;
        setIsNewBestTime(beatBest);

        setStats((prev) =>
          recordPuzzleCompletion(prev, {
            difficulty: puzzle.difficulty,
            elapsedSeconds,
            wordsFoundCount: nextFound.length,
            dateKey: puzzle.dateKey,
          }),
        );

        flashStatus({ text: 'Every word discovered! Brilliant work.', tone: 'success' }, 0);
        window.setTimeout(() => {
          setShowVictory(true);
        }, 520);
      } else {
        soundEngine.playWordFound(comboCountRef.current);
        if (comboCountRef.current >= 2) {
          flashStatus({
            text: `${matched.word} found · ${comboCountRef.current}× Streak!`,
            tone: 'streak',
          });
        } else {
          flashStatus({
            text: `Found ${matched.word}!`,
            tone: 'success',
          });
        }
      }
    },
    [
      puzzle,
      unfoundWords,
      foundWords,
      hintTargetWord,
      stats.bestTimeSeconds,
      elapsedSeconds,
      flashStatus,
    ],
  );

  const handleHint = useCallback(() => {
    if (paused || completed || unfoundWords.length === 0) return;

    const existingHinted = unfoundWords.find((w) => w.word === hintTargetWord);
    let chosen = existingHinted;
    let nextLevel = 1;

    if (existingHinted && hintLevel < 2) {
      nextLevel = 2;
    } else {
      chosen = unfoundWords[Math.floor(Math.random() * unfoundWords.length)];
      nextLevel = 1;
    }

    if (!chosen) return;
    setHintTargetWord(chosen.word);
    setHintLevel(nextLevel);
    setHintsUsed((h) => h + 1);
    soundEngine.playHint();

    const label = mysteryMode ? `a ${chosen.word.length}-letter word` : chosen.word;
    flashStatus({
      text:
        nextLevel === 2
          ? `Direction revealed for ${label}`
          : `First letter illuminated for ${label}`,
      tone: 'hint',
    });
  }, [paused, completed, unfoundWords, hintTargetWord, hintLevel, mysteryMode, flashStatus]);

  const startNewPuzzle = useCallback(
    (opts: {
      categoryId: CategoryId;
      difficulty: Difficulty;
      mysteryMode: boolean;
      customWordsRaw?: string;
    }) => {
      const next = generatePuzzle({
        categoryId: opts.categoryId,
        difficulty: opts.difficulty,
        customWordsRaw: opts.customWordsRaw,
      });

      setPuzzle(next);
      setFoundWords([]);
      setElapsedSeconds(0);
      setHintsUsed(0);
      setMysteryMode(opts.mysteryMode);
      setCompleted(false);
      setPaused(false);
      setHintTargetWord(null);
      setHintLevel(0);
      setHighlightedWord(null);
      setLastFoundWord(null);
      setShowNewGame(false);
      setShowVictory(false);
      setCelebrateBurst(false);
      comboCountRef.current = 0;
      lastFoundTimestampRef.current = 0;

      flashStatus({
        text: `Loaded ${next.categoryName} · ${next.placedWords.length} words ready`,
        tone: 'neutral',
      });
    },
    [flashStatus],
  );

  const handleQuickReplay = useCallback(() => {
    if (puzzle.categoryId === 'daily') {
      const randomCat =
        WORD_CATEGORIES[Math.floor(Math.random() * WORD_CATEGORIES.length)].id;
      startNewPuzzle({
        categoryId: randomCat,
        difficulty: puzzle.difficulty,
        mysteryMode,
      });
    } else if (puzzle.categoryId === 'custom') {
      setShowVictory(false);
      setShowNewGame(true);
    } else {
      startNewPuzzle({
        categoryId: puzzle.categoryId,
        difficulty: puzzle.difficulty,
        mysteryMode,
      });
    }
  }, [puzzle.categoryId, puzzle.difficulty, mysteryMode, startNewPuzzle]);

  // Global keyboard shortcuts (H = hint, P = pause)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (anyModalOpen) return;

      if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        handleHint();
      } else if (e.key === 'p' || e.key === 'P') {
        if (!completed) {
          e.preventDefault();
          setPaused((prev) => !prev);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [anyModalOpen, completed, handleHint]);

  const dailyCompletedToday = stats.lastDailyCompletedDate === getTodayDateKey();

  return (
    <div className="app-shell">
      <div className="ambient-glow ambient-glow-a" aria-hidden="true" />
      <div className="ambient-glow ambient-glow-b" aria-hidden="true" />

      <ConfettiBurst active={celebrateBurst} />

      <Header
        puzzle={puzzle}
        elapsedSeconds={elapsedSeconds}
        paused={paused}
        completed={completed}
        theme={theme}
        soundEnabled={soundEnabled}
        dailyStreak={stats.currentDailyStreak}
        onTogglePause={() => setPaused((p) => !p)}
        onHint={handleHint}
        onOpenNewGame={() => setShowNewGame(true)}
        onOpenStats={() => setShowStats(true)}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onToggleSound={() => setSoundEnabled((s) => !s)}
      />

      <main className="workspace">
        <section className="board-column">
          <div
            className={`live-readout ${selectionPreview ? 'is-selecting' : `tone-${statusMessage.tone}`}`}
            aria-live="polite"
          >
            {selectionPreview ? (
              <div className="readout-letters">
                {selectionPreview.split('').map((ch, idx) => (
                  <span key={`${ch}-${idx}`} className="readout-char">
                    {ch}
                  </span>
                ))}
              </div>
            ) : (
              <div className="readout-status">
                {statusMessage.tone === 'streak' && <Flame size={15} className="status-icon-flame" />}
                {statusMessage.tone === 'success' && <Sparkles size={15} className="status-icon-spark" />}
                <span>{statusMessage.text}</span>
              </div>
            )}

            {completed && (
              <button
                type="button"
                className="readout-replay-btn"
                onClick={() => setShowVictory(true)}
              >
                <RefreshCw size={13} />
                <span>Results</span>
              </button>
            )}
          </div>

          <WordGrid
            puzzle={puzzle}
            foundWords={foundWords}
            theme={theme}
            paused={paused}
            completed={completed}
            hintCells={hintCells}
            highlightedWord={highlightedWord}
            lastFoundWord={lastFoundWord}
            shakeSelection={shakeSelection}
            onSelectionChange={handleSelectionChange}
            onCommitSelection={handleCommitSelection}
            onResume={() => setPaused(false)}
          />
        </section>

        <WordBank
          placedWords={puzzle.placedWords}
          foundWords={foundWords}
          mysteryMode={mysteryMode}
          onHoverFoundWord={setHighlightedWord}
        />
      </main>

      <NewGameModal
        key={`${showNewGame}-${puzzle.categoryId}-${puzzle.difficulty}-${mysteryMode}`}
        open={showNewGame}
        initialCategory={puzzle.categoryId}
        initialDifficulty={puzzle.difficulty}
        initialMysteryMode={mysteryMode}
        dailyCompletedToday={dailyCompletedToday}
        onClose={() => setShowNewGame(false)}
        onStart={startNewPuzzle}
      />

      <VictoryModal
        open={showVictory}
        puzzle={puzzle}
        elapsedSeconds={elapsedSeconds}
        hintsUsed={hintsUsed}
        mysteryMode={mysteryMode}
        dailyStreak={stats.currentDailyStreak}
        isNewBestTime={isNewBestTime}
        onClose={() => setShowVictory(false)}
        onPlayAgain={handleQuickReplay}
        onOpenStudio={() => {
          setShowVictory(false);
          setShowNewGame(true);
        }}
      />

      <StatsModal open={showStats} stats={stats} onClose={() => setShowStats(false)} />
    </div>
  );
};

export default App;
