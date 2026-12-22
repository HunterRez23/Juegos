import React from 'react';
import { Award, Flame, Grid3X3, Timer, X } from 'lucide-react';
import { DIFFICULTY_CONFIGS } from '../engine/geometry';
import { Difficulty, GameStats } from '../engine/types';
import { formatTime } from '../utils/format';

interface StatsModalProps {
  open: boolean;
  stats: GameStats;
  onClose: () => void;
}

export const StatsModal: React.FC<StatsModalProps> = ({ open, stats, onClose }) => {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="stats-title">
      <div className="modal-card modal-stats" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <p className="modal-kicker">Your Progress</p>
            <h2 id="stats-title">Statistics</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close statistics">
            <X size={18} />
          </button>
        </div>

        <div className="stats-kpi-grid">
          <div className="kpi-card">
            <Grid3X3 size={16} className="kpi-icon" />
            <strong className="mono">{stats.gamesCompleted}</strong>
            <span>Puzzles Solved</span>
          </div>
          <div className="kpi-card">
            <Award size={16} className="kpi-icon" />
            <strong className="mono">{stats.totalWordsFound}</strong>
            <span>Words Found</span>
          </div>
          <div className="kpi-card">
            <Flame size={16} className="kpi-icon kpi-flame" />
            <strong className="mono">{stats.currentDailyStreak}</strong>
            <span>Daily Streak</span>
          </div>
          <div className="kpi-card">
            <Flame size={16} className="kpi-icon" />
            <strong className="mono">{stats.bestDailyStreak}</strong>
            <span>Best Streak</span>
          </div>
        </div>

        <div className="best-times-block">
          <div className="best-times-title">
            <Timer size={15} />
            <span>Personal Best Times</span>
          </div>
          <div className="best-times-list">
            {(['relaxed', 'classic', 'master'] as Difficulty[]).map((diff) => {
              const cfg = DIFFICULTY_CONFIGS[diff];
              const best = stats.bestTimeSeconds[diff];
              return (
                <div key={diff} className="best-time-row">
                  <div>
                    <strong>{cfg.label}</strong>
                    <span>
                      {cfg.gridSize}×{cfg.gridSize}
                    </span>
                  </div>
                  <span className={`best-time-val mono ${best === null ? 'is-empty' : ''}`}>
                    {best === null ? '—' : formatTime(best)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
