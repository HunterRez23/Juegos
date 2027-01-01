import React, { useState } from 'react';
import { Bot, Flag, Globe, Sparkles, User, Users, X } from 'lucide-react';
import { getCourseTotalPar, WORLD_ORDER, WORLD_THEMES } from '../game/courses';
import { AiDifficulty, PlayerProfile, PlayMode, WorldId } from '../game/types';

interface CourseModalProps {
  open: boolean;
  worldId: WorldId;
  mode: PlayMode;
  aiDifficulty: AiDifficulty;
  localPlayerCount: number;
  profile: PlayerProfile;
  onClose: () => void;
  onStartCourse: (opts: {
    worldId: WorldId;
    mode: PlayMode;
    aiDifficulty: AiDifficulty;
    localPlayerCount: number;
    startHoleIndex: number;
  }) => void;
  onOpenOnline: () => void;
}

export const CourseModal: React.FC<CourseModalProps> = ({
  open,
  worldId,
  mode,
  aiDifficulty,
  localPlayerCount,
  profile,
  onClose,
  onStartCourse,
  onOpenOnline,
}) => {
  const [draftWorld, setDraftWorld] = useState<WorldId>(worldId);
  const [draftMode, setDraftMode] = useState<PlayMode>(mode === 'online' ? 'solo' : mode);
  const [draftDiff, setDraftDiff] = useState<AiDifficulty>(aiDifficulty);
  const [draftLocalCount, setDraftLocalCount] = useState<number>(localPlayerCount);
  const [draftHole, setDraftHole] = useState<number>(0);

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="modal-card course-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <span className="modal-kicker">36 HANDCRAFTED HOLES</span>
            <h2>Select World &amp; Mode</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close menu">
            <X size={16} />
          </button>
        </div>

        <div className="setup-section">
          <label className="setup-label">Themed Worlds (9 Holes Each)</label>
          <div className="world-grid">
            {WORLD_ORDER.map((id) => {
              const t = WORLD_THEMES[id];
              const parTotal = getCourseTotalPar(id);
              const best = profile.bestScores[id];
              return (
                <button
                  key={id}
                  type="button"
                  className={`world-card ${draftWorld === id ? 'is-active' : ''}`}
                  onClick={() => setDraftWorld(id)}
                >
                  <div
                    className="world-banner"
                    style={{
                      background: `linear-gradient(135deg, ${t.skyBottom} 0%, ${t.turfPrimary} 72%, ${t.accentHex} 100%)`,
                    }}
                  >
                    <span className="world-badge mono">{t.badge}</span>
                    {best !== undefined && (
                      <span className="world-best mono">BEST {best}</span>
                    )}
                  </div>
                  <div className="world-body">
                    <strong>{t.name}</strong>
                    <small>{t.subtitle}</small>
                    <span className="world-par mono">9 Holes · Par {parTotal}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="setup-section">
          <label className="setup-label">Play Mode</label>
          <div className="segmented-row four">
            <button
              type="button"
              className={`seg-btn ${draftMode === 'solo' ? 'is-active' : ''}`}
              onClick={() => setDraftMode('solo')}
            >
              <User size={14} />
              <span>Solo</span>
            </button>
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
              className={`seg-btn ${draftMode === 'local' ? 'is-active' : ''}`}
              onClick={() => setDraftMode('local')}
            >
              <Users size={14} />
              <span>2-4P Local</span>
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
            <label className="setup-label">AI Rival Skill</label>
            <div className="segmented-row three">
              {(['club', 'pro', 'tour'] as AiDifficulty[]).map((d) => (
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

        {draftMode === 'local' && (
          <div className="setup-section">
            <label className="setup-label">Pass &amp; Play Golfers</label>
            <div className="segmented-row three">
              {[2, 3, 4].map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`seg-btn mono ${draftLocalCount === n ? 'is-active' : ''}`}
                  onClick={() => setDraftLocalCount(n)}
                >
                  <span>{n} Players</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="setup-section">
          <label className="setup-label">Starting Hole</label>
          <div className="hole-picker-row">
            {Array.from({ length: 9 }, (_, i) => (
              <button
                key={i}
                type="button"
                className={`hole-chip mono ${draftHole === i ? 'is-active' : ''}`}
                onClick={() => setDraftHole(i)}
              >
                {i + 1}
              </button>
            ))}
          </div>
        </div>

        <div className="modal-footer-end">
          <button
            type="button"
            className="btn-primary"
            onClick={() =>
              onStartCourse({
                worldId: draftWorld,
                mode: draftMode,
                aiDifficulty: draftDiff,
                localPlayerCount: draftLocalCount,
                startHoleIndex: draftHole,
              })
            }
          >
            <Flag size={15} />
            <span>Tee Off · Hole {draftHole + 1}</span>
            <Sparkles size={14} />
          </button>
        </div>
      </div>
    </div>
  );
};
