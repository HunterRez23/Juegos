import React, { useState } from 'react';
import { Check, Copy, Flame, RefreshCw, SlidersHorizontal, Sparkles, Trophy, X } from 'lucide-react';
import { DIFFICULTY_CONFIGS } from '../engine/geometry';
import { Puzzle } from '../engine/types';
import { buildShareSummary, formatTime } from '../utils/format';

interface VictoryModalProps {
  open: boolean;
  puzzle: Puzzle;
  elapsedSeconds: number;
  hintsUsed: number;
  mysteryMode: boolean;
  dailyStreak: number;
  isNewBestTime: boolean;
  onClose: () => void;
  onPlayAgain: () => void;
  onOpenStudio: () => void;
}

export const VictoryModal: React.FC<VictoryModalProps> = ({
  open,
  puzzle,
  elapsedSeconds,
  hintsUsed,
  mysteryMode,
  dailyStreak,
  isNewBestTime,
  onClose,
  onPlayAgain,
  onOpenStudio,
}) => {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const diff = DIFFICULTY_CONFIGS[puzzle.difficulty];
  const isDaily = puzzle.categoryId === 'daily';

  const handleCopyShare = async () => {
    const text = buildShareSummary({
      puzzle,
      elapsedSeconds,
      hintsUsed,
      mysteryMode,
      dailyStreak,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="victory-title">
      <div className="modal-card modal-victory" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="icon-btn modal-close-abs" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>

        <div className="victory-emblem">
          <Trophy size={28} />
        </div>

        <p className="modal-kicker">{isDaily ? 'Daily Challenge Cleared' : 'Board Cleared'}</p>
        <h2 id="victory-title" className="victory-title">
          {hintsUsed === 0 ? 'Flawless Finish!' : 'Puzzle Complete!'}
        </h2>
        <p className="victory-sub">
          {puzzle.categoryName} · {diff.label} ({puzzle.gridSize}×{puzzle.gridSize})
        </p>

        <div className="victory-stats">
          <div className="v-stat-card">
            <span className="v-stat-label">Time</span>
            <strong className="v-stat-value mono">{formatTime(elapsedSeconds)}</strong>
            {isNewBestTime && (
              <span className="v-stat-badge is-gold">
                <Sparkles size={11} /> New Best
              </span>
            )}
          </div>

          <div className="v-stat-card">
            <span className="v-stat-label">Hints</span>
            <strong className="v-stat-value mono">{hintsUsed}</strong>
            {hintsUsed === 0 && <span className="v-stat-badge is-emerald">Pure Solve</span>}
          </div>

          <div className="v-stat-card">
            <span className="v-stat-label">{isDaily ? 'Daily Streak' : 'Words'}</span>
            <strong className="v-stat-value mono">
              {isDaily ? (
                <span className="streak-inline">
                  <Flame size={17} /> {dailyStreak}
                </span>
              ) : (
                puzzle.placedWords.length
              )}
            </strong>
            <span className="v-stat-badge">{isDaily ? 'Active' : '100% Found'}</span>
          </div>
        </div>

        <div className="victory-actions">
          <button type="button" className="btn-secondary btn-full" onClick={handleCopyShare}>
            {copied ? <Check size={16} /> : <Copy size={16} />}
            <span>{copied ? 'Copied Summary!' : 'Share Result'}</span>
          </button>

          <div className="victory-btn-row">
            <button type="button" className="btn-secondary" onClick={onOpenStudio}>
              <SlidersHorizontal size={16} />
              <span>Topics</span>
            </button>
            <button type="button" className="btn-primary" onClick={onPlayAgain}>
              <RefreshCw size={16} />
              <span>{isDaily ? 'Play Random Pack' : 'New Board'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
