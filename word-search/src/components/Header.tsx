import React from 'react';
import {
  BarChart3,
  Lightbulb,
  Moon,
  Pause,
  Play,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { DIFFICULTY_CONFIGS } from '../engine/geometry';
import { Puzzle } from '../engine/types';
import { formatTime } from '../utils/format';
import { ThemeMode } from '../utils/storage';

interface HeaderProps {
  puzzle: Puzzle;
  elapsedSeconds: number;
  paused: boolean;
  completed: boolean;
  theme: ThemeMode;
  soundEnabled: boolean;
  dailyStreak: number;
  onTogglePause: () => void;
  onHint: () => void;
  onOpenNewGame: () => void;
  onOpenStats: () => void;
  onToggleTheme: () => void;
  onToggleSound: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  puzzle,
  elapsedSeconds,
  paused,
  completed,
  theme,
  soundEnabled,
  dailyStreak,
  onTogglePause,
  onHint,
  onOpenNewGame,
  onOpenStats,
  onToggleTheme,
  onToggleSound,
}) => {
  const diffLabel = DIFFICULTY_CONFIGS[puzzle.difficulty].label;

  return (
    <header className="top-header">
      <div className="header-left">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </div>
          <div>
            <h1 className="brand-name">LexiGrid</h1>
          </div>
        </div>

        <button
          type="button"
          className="puzzle-switcher-btn"
          onClick={onOpenNewGame}
          title="Change category, difficulty, or create custom puzzle"
        >
          {puzzle.categoryId === 'daily' && (
            <Sparkles size={14} className="switcher-sparkle" />
          )}
          <span className="switcher-cat">{puzzle.categoryName}</span>
          <span className="switcher-sep">·</span>
          <span className="switcher-diff">{diffLabel}</span>
          <SlidersHorizontal size={13} className="switcher-icon" />
        </button>
      </div>

      <div className="header-right">
        <div className="timer-pill" aria-label={`Elapsed time ${formatTime(elapsedSeconds)}`}>
          <span className="timer-value">{formatTime(elapsedSeconds)}</span>
          {!completed && (
            <button
              type="button"
              className="timer-pause-btn"
              onClick={onTogglePause}
              aria-label={paused ? 'Resume timer' : 'Pause timer'}
              title={paused ? 'Resume (P)' : 'Pause (P)'}
            >
              {paused ? <Play size={13} /> : <Pause size={13} />}
            </button>
          )}
        </div>

        <button
          type="button"
          className="action-btn hint-btn"
          onClick={onHint}
          disabled={paused || completed}
          title="Reveal a letter hint (H)"
        >
          <Lightbulb size={16} />
          <span className="btn-label">Hint</span>
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onOpenStats}
          title={`Statistics${dailyStreak > 0 ? ` · ${dailyStreak} day streak` : ''}`}
          aria-label="Open statistics"
        >
          <BarChart3 size={17} />
          {dailyStreak > 0 && <span className="streak-dot">{dailyStreak}</span>}
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onToggleSound}
          title={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
          aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
        >
          {soundEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onToggleTheme}
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
        >
          {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </button>
      </div>
    </header>
  );
};
