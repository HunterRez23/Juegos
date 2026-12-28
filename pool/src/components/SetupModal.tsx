import React, { useState } from 'react';
import {
  Bot,
  Compass,
  Flame,
  Globe,
  Music,
  Palette,
  Play,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { JUKEBOX_TRACKS, JukeboxTrackId } from '../game/progression';
import { TABLE_THEMES } from '../game/table';
import {
  AiDifficulty,
  AimGuideLevel,
  BarVibe,
  PlayMode,
  PoolVariant,
  TableThemeId,
} from '../game/types';

interface SetupModalProps {
  open: boolean;
  variant: PoolVariant;
  mode: PlayMode;
  aiDifficulty: AiDifficulty;
  themeId: TableThemeId;
  aimGuideLevel: AimGuideLevel;
  barVibe: BarVibe;
  soundEnabled: boolean;
  jukeboxTrack: JukeboxTrackId;
  onClose: () => void;
  onApplyAndRack: (opts: {
    variant: PoolVariant;
    mode: PlayMode;
    aiDifficulty: AiDifficulty;
    themeId: TableThemeId;
    aimGuideLevel: AimGuideLevel;
    barVibe: BarVibe;
  }) => void;
  onInstantThemeChange: (id: TableThemeId) => void;
  onInstantAimChange: (level: AimGuideLevel) => void;
  onInstantBarVibeChange: (vibe: BarVibe) => void;
  onToggleSound: () => void;
  onSelectJukeboxTrack: (track: JukeboxTrackId) => void;
  onOpenOnlineLobby: () => void;
}

export const SetupModal: React.FC<SetupModalProps> = ({
  open,
  variant: initialVariant,
  mode: initialMode,
  aiDifficulty: initialDiff,
  themeId: initialTheme,
  aimGuideLevel: initialAim,
  barVibe: initialBarVibe,
  soundEnabled,
  jukeboxTrack,
  onClose,
  onApplyAndRack,
  onInstantThemeChange,
  onInstantAimChange,
  onInstantBarVibeChange,
  onToggleSound,
  onSelectJukeboxTrack,
  onOpenOnlineLobby,
}) => {
  const [variant, setVariant] = useState<PoolVariant>(initialVariant);
  const [mode, setMode] = useState<PlayMode>(initialMode);
  const [aiDifficulty, setAiDifficulty] = useState<AiDifficulty>(initialDiff);
  const [themeId, setThemeId] = useState<TableThemeId>(initialTheme);
  const [aimGuideLevel, setAimGuideLevel] = useState<AimGuideLevel>(initialAim);
  const [barVibe, setBarVibe] = useState<BarVibe>(initialBarVibe);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="setup-title">
      <div className="modal-card setup-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <p className="modal-kicker">Match Studio</p>
            <h2 id="setup-title">Table &amp; Match Setup</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="setup-stack">
          {/* Game Variant */}
          <div className="setup-group">
            <label className="group-label">Billiards Ruleset</label>
            <div className="two-col-grid">
              <button
                type="button"
                className={`choice-card ${variant === '8ball' ? 'is-active' : ''}`}
                onClick={() => setVariant('8ball')}
              >
                <span className="choice-ball eight-icon">8</span>
                <div>
                  <strong>8-Ball Classic</strong>
                  <span>Solids vs Stripes · Clear suit &amp; sink the 8</span>
                </div>
              </button>
              <button
                type="button"
                className={`choice-card ${variant === '9ball' ? 'is-active' : ''}`}
                onClick={() => setVariant('9ball')}
              >
                <span className="choice-ball nine-icon">9</span>
                <div>
                  <strong>9-Ball Rotation</strong>
                  <span>Hit lowest ball first · Combo 9-ball wins</span>
                </div>
              </button>
            </div>
          </div>

          {/* Opponent Mode */}
          <div className="setup-group">
            <label className="group-label">Play Mode</label>
            <div className="four-col-grid">
              <button
                type="button"
                className={`seg-card ${mode === 'ai' ? 'is-active' : ''}`}
                onClick={() => setMode('ai')}
              >
                <Bot size={16} />
                <strong>vs. AI</strong>
              </button>
              <button
                type="button"
                className={`seg-card ${mode === 'online' ? 'is-active' : ''}`}
                onClick={() => {
                  onClose();
                  onOpenOnlineLobby();
                }}
              >
                <Globe size={16} />
                <strong>Online 1v1</strong>
              </button>
              <button
                type="button"
                className={`seg-card ${mode === 'pvp' ? 'is-active' : ''}`}
                onClick={() => setMode('pvp')}
              >
                <Users size={16} />
                <strong>2P Local</strong>
              </button>
              <button
                type="button"
                className={`seg-card ${mode === 'practice' ? 'is-active' : ''}`}
                onClick={() => setMode('practice')}
              >
                <Sparkles size={16} />
                <strong>Practice</strong>
              </button>
            </div>
          </div>

          {mode === 'ai' && (
            <div className="setup-group">
              <label className="group-label">AI Skill Tier</label>
              <div className="three-col-grid">
                {(['club', 'hustler', 'pro'] as AiDifficulty[]).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    className={`seg-card ${aiDifficulty === tier ? 'is-active' : ''}`}
                    onClick={() => setAiDifficulty(tier)}
                  >
                    <strong>{tier.charAt(0).toUpperCase() + tier.slice(1)}</strong>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Table Felt & Wood Theme */}
          <div className="setup-group">
            <label className="group-label">
              <Palette size={13} /> Luxury Table Finish
            </label>
            <div className="two-col-grid">
              {TABLE_THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`theme-card ${themeId === t.id ? 'is-active' : ''}`}
                  onClick={() => {
                    setThemeId(t.id);
                    onInstantThemeChange(t.id);
                  }}
                >
                  <span
                    className="theme-swatch"
                    style={{
                      background: `radial-gradient(circle at 35% 35%, ${t.feltCenter}, ${t.feltEdge})`,
                      borderColor: t.railWoodLight,
                    }}
                  />
                  <div>
                    <strong>{t.name}</strong>
                    <span>{t.subtitle}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Aiming Assist */}
          <div className="setup-group">
            <label className="group-label">
              <Compass size={13} /> Aiming Trajectory Guide
            </label>
            <div className="three-col-grid">
              {([
                ['full', 'Pro Full'],
                ['short', 'Club Short'],
                ['none', 'Realism Off'],
              ] as [AimGuideLevel, string][]).map(([lvl, label]) => (
                <button
                  key={lvl}
                  type="button"
                  className={`seg-card ${aimGuideLevel === lvl ? 'is-active' : ''}`}
                  onClick={() => {
                    setAimGuideLevel(lvl);
                    onInstantAimChange(lvl);
                  }}
                >
                  <strong>{label}</strong>
                </button>
              ))}
            </div>
          </div>

          {/* Bar Brawl Frequency / Atmosphere */}
          <div className="setup-group">
            <label className="group-label">
              <Flame size={13} /> Bar Vibe (Random Brawls)
            </label>
            <div className="three-col-grid">
              {([
                ['chill', 'Chill', 'Fights Off'],
                ['classic', 'Classic Pub', 'Rare Surprises'],
                ['rowdy', 'Rowdy Night', 'Frequent Chaos'],
              ] as [BarVibe, string, string][]).map(([vibe, title, sub]) => (
                <button
                  key={vibe}
                  type="button"
                  className={`seg-card seg-card-stack ${barVibe === vibe ? 'is-active' : ''}`}
                  onClick={() => {
                    setBarVibe(vibe);
                    onInstantBarVibeChange(vibe);
                  }}
                >
                  <strong>{title}</strong>
                  <span>{sub}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Lounge Audio & Jukebox Music */}
          <div className="setup-group">
            <div className="group-label-row">
              <label className="group-label">
                <Music size={13} /> Jukebox Music &amp; Sound
              </label>
              <button
                type="button"
                className={`sound-pill-toggle ${soundEnabled ? 'is-on' : ''}`}
                onClick={onToggleSound}
              >
                {soundEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
                <span>{soundEnabled ? 'Sound FX On' : 'Sound FX Muted'}</span>
              </button>
            </div>
            <div className="two-col-grid">
              {JUKEBOX_TRACKS.map((track) => (
                <button
                  key={track.id}
                  type="button"
                  className={`theme-card jukebox-card ${jukeboxTrack === track.id ? 'is-active' : ''}`}
                  onClick={() => onSelectJukeboxTrack(track.id)}
                >
                  <span
                    className="jukebox-dot"
                    style={{ background: track.accentHex }}
                  />
                  <div>
                    <strong>{track.title}</strong>
                    <span>{track.subtitle}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="modal-actions">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Keep Current Rack
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() =>
                onApplyAndRack({ variant, mode, aiDifficulty, themeId, aimGuideLevel, barVibe })
              }
            >
              <Play size={16} fill="currentColor" />
              <span>Start Fresh Rack</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
