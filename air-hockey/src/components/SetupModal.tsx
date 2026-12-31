import React, { useState } from 'react';
import { Bot, Flame, Globe, Shield, Sparkles, Users, Volume2, VolumeX, X } from 'lucide-react';
import { TABLE_THEMES } from '../game/table';
import {
  AiDifficulty,
  PlayMode,
  RulesetMode,
  TableThemeId,
} from '../game/types';

interface SetupModalProps {
  open: boolean;
  mode: PlayMode;
  ruleset: RulesetMode;
  aiDifficulty: AiDifficulty;
  targetScore: number;
  themeId: TableThemeId;
  soundEnabled: boolean;
  onClose: () => void;
  onApply: (opts: {
    mode: PlayMode;
    ruleset: RulesetMode;
    aiDifficulty: AiDifficulty;
    targetScore: number;
    themeId: TableThemeId;
  }) => void;
  onInstantThemeChange: (themeId: TableThemeId) => void;
  onToggleSound: () => void;
  onOpenOnline: () => void;
}

const THEME_IDS: TableThemeId[] = ['neonIce', 'proRink', 'sunsetSynth', 'emeraldClub'];

export const SetupModal: React.FC<SetupModalProps> = ({
  open,
  mode,
  ruleset,
  aiDifficulty,
  targetScore,
  themeId,
  soundEnabled,
  onClose,
  onApply,
  onInstantThemeChange,
  onToggleSound,
  onOpenOnline,
}) => {
  const [draftMode, setDraftMode] = useState<PlayMode>(mode === 'online' ? 'ai' : mode);
  const [draftRuleset, setDraftRuleset] = useState<RulesetMode>(ruleset);
  const [draftDiff, setDraftDiff] = useState<AiDifficulty>(aiDifficulty);
  const [draftTarget, setDraftTarget] = useState<number>(targetScore);
  const [draftTheme, setDraftTheme] = useState<TableThemeId>(themeId);

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="modal-card setup-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <span className="modal-kicker">MATCH SETUP</span>
            <h2>Arena Settings</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close setup">
            <X size={16} />
          </button>
        </div>

        <div className="setup-section">
          <label className="setup-label">Play Mode</label>
          <div className="segmented-row">
            <button
              type="button"
              className={`seg-btn ${draftMode === 'ai' ? 'is-active' : ''}`}
              onClick={() => setDraftMode('ai')}
            >
              <Bot size={14} />
              <span>VS AI</span>
            </button>
            <button
              type="button"
              className={`seg-btn ${draftMode === 'pvp' ? 'is-active' : ''}`}
              onClick={() => setDraftMode('pvp')}
            >
              <Users size={14} />
              <span>2P Local</span>
            </button>
            <button
              type="button"
              className="seg-btn"
              onClick={() => {
                onClose();
                onOpenOnline();
              }}
            >
              <Globe size={14} />
              <span>Online 1v1</span>
            </button>
          </div>
        </div>

        {draftMode === 'ai' && (
          <div className="setup-section">
            <label className="setup-label">AI Difficulty</label>
            <div className="segmented-row four">
              {(['rookie', 'club', 'pro', 'champion'] as AiDifficulty[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  className={`seg-btn ${draftDiff === d ? 'is-active' : ''}`}
                  onClick={() => setDraftDiff(d)}
                >
                  <span>{d.charAt(0).toUpperCase() + d.slice(1)}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="setup-section">
          <label className="setup-label">Ruleset</label>
          <div className="segmented-row two">
            <button
              type="button"
              className={`seg-btn ${draftRuleset === 'classic' ? 'is-active' : ''}`}
              onClick={() => setDraftRuleset('classic')}
            >
              <Shield size={14} />
              <span>Classic Pro</span>
            </button>
            <button
              type="button"
              className={`seg-btn ${draftRuleset === 'arcade' ? 'is-active' : ''}`}
              onClick={() => setDraftRuleset('arcade')}
            >
              <Flame size={14} />
              <span>Arcade Powers</span>
            </button>
          </div>
          <p className="setup-hint">
            {draftRuleset === 'arcade'
              ? 'Spawns Wide Striker, Turbo Puck, Cryo Freeze, Multi-Puck & Goal Shield pickups!'
              : 'Pure tournament Air Hockey — zero gimmicks, pure speed & bank angles.'}
          </p>
        </div>

        <div className="setup-section">
          <label className="setup-label">First to Goals</label>
          <div className="segmented-row three">
            {[5, 7, 10].map((n) => (
              <button
                key={n}
                type="button"
                className={`seg-btn mono ${draftTarget === n ? 'is-active' : ''}`}
                onClick={() => setDraftTarget(n)}
              >
                <span>{n} Goals</span>
              </button>
            ))}
          </div>
        </div>

        <div className="setup-section">
          <label className="setup-label">Table Theme</label>
          <div className="theme-grid">
            {THEME_IDS.map((id) => {
              const t = TABLE_THEMES[id];
              return (
                <button
                  key={id}
                  type="button"
                  className={`theme-tile ${draftTheme === id ? 'is-active' : ''}`}
                  onClick={() => {
                    setDraftTheme(id);
                    onInstantThemeChange(id);
                  }}
                >
                  <span
                    className="theme-swatch"
                    style={{
                      background: `linear-gradient(135deg, ${t.p1Color} 0%, ${t.surfaceCenter} 52%, ${t.p2Color} 100%)`,
                    }}
                  />
                  <div>
                    <strong>{t.name}</strong>
                    <small>{t.subtitle}</small>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="setup-footer">
          <button type="button" className="btn-secondary" onClick={onToggleSound}>
            {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
            <span>{soundEnabled ? 'Sound On' : 'Muted'}</span>
          </button>

          <button
            type="button"
            className="btn-primary"
            onClick={() =>
              onApply({
                mode: draftMode,
                ruleset: draftRuleset,
                aiDifficulty: draftDiff,
                targetScore: draftTarget,
                themeId: draftTheme,
              })
            }
          >
            <Sparkles size={15} />
            <span>Start New Match</span>
          </button>
        </div>
      </div>
    </div>
  );
};
