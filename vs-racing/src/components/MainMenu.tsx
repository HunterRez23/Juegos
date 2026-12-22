import React from 'react';
import {
  Coins,
  Flag,
  Gauge,
  Ghost,
  Keyboard,
  MousePointer2,
  Play,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { CAR_ROSTER } from '../game/cars';
import { formatLapTime } from '../game/storage';
import { getBuiltTrack, TRACK_DEFINITIONS } from '../game/tracks';
import {
  CarId,
  ControlScheme,
  DifficultyLevel,
  GameMode,
  PlayerProfile,
  TrackId,
} from '../game/types';
import { CarPreviewSvg } from './CarPreviewSvg';
import { TrackMiniSvg } from './TrackMiniSvg';

interface MainMenuProps {
  mode: GameMode;
  trackId: TrackId;
  difficulty: DifficultyLevel;
  p1CarId: CarId;
  p2CarId: CarId;
  controlScheme: ControlScheme;
  profile: PlayerProfile;
  onModeChange: (m: GameMode) => void;
  onTrackChange: (t: TrackId) => void;
  onDifficultyChange: (d: DifficultyLevel) => void;
  onP1CarChange: (c: CarId) => void;
  onP2CarChange: (c: CarId) => void;
  onControlSchemeChange: (c: ControlScheme) => void;
  onOpenGarage: () => void;
  onToggleSound: () => void;
  onStartRace: () => void;
}

const MODES: { id: GameMode; label: string; sub: string; icon: React.ReactNode }[] = [
  { id: 'quick', label: 'Quick Race', sub: '6 Cars · 3 Laps', icon: <Flag size={16} /> },
  { id: 'gp', label: 'Grand Prix', sub: '4-Track Cup', icon: <Trophy size={16} /> },
  { id: 'timetrial', label: 'Time Trial', sub: 'Ghost Replay', icon: <Ghost size={16} /> },
  { id: 'versus2p', label: '2P Split-Screen', sub: '1 Keyboard · +4 AI', icon: <Users size={16} /> },
];

export const MainMenu: React.FC<MainMenuProps> = ({
  mode,
  trackId,
  difficulty,
  p1CarId,
  p2CarId,
  controlScheme,
  profile,
  onModeChange,
  onTrackChange,
  onDifficultyChange,
  onP1CarChange,
  onP2CarChange,
  onControlSchemeChange,
  onOpenGarage,
  onToggleSound,
  onStartRace,
}) => {
  const selectedCar = CAR_ROSTER.find((c) => c.id === p1CarId) ?? CAR_ROSTER[0];
  const upgradeCount =
    profile.upgrades.engine + profile.upgrades.tires + profile.upgrades.turbo;

  return (
    <div className="menu-shell">
      <div className="menu-bg-grid" aria-hidden="true" />
      <div className="menu-glow menu-glow-red" aria-hidden="true" />
      <div className="menu-glow menu-glow-cyan" aria-hidden="true" />

      <header className="menu-topbar">
        <div className="menu-brand">
          <div className="menu-logo-mark">VS</div>
          <div>
            <h1>
              APEX <span>VS. 2</span>
            </h1>
            <p>Top-Down PC Arcade Drift Racing</p>
          </div>
        </div>

        <div className="menu-top-actions">
          <div className="stat-badge">
            <Trophy size={14} className="gold-icon" />
            <span className="mono">{profile.wins} Wins</span>
          </div>
          <div className="credits-pill">
            <Coins size={15} />
            <span className="mono">{profile.credits} CR</span>
          </div>
          <button type="button" className="garage-btn" onClick={onOpenGarage}>
            <Wrench size={15} />
            <span>Garage</span>
            {upgradeCount > 0 && <span className="upgrade-tag">Lv.{upgradeCount}</span>}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onToggleSound}
            title={profile.soundEnabled ? 'Mute audio' : 'Unmute audio'}
            aria-label={profile.soundEnabled ? 'Mute audio' : 'Unmute audio'}
          >
            {profile.soundEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
          </button>
        </div>
      </header>

      <main className="menu-content">
        {/* Mode selector */}
        <section className="mode-strip" aria-label="Game modes">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`mode-pill ${mode === m.id ? 'is-active' : ''}`}
              onClick={() => onModeChange(m.id)}
            >
              <span className="mode-icon">{m.icon}</span>
              <span className="mode-copy">
                <strong>{m.label}</strong>
                <span>{m.sub}</span>
              </span>
            </button>
          ))}
        </section>

        <div className="menu-grid">
          {/* Left column: Circuit Selector */}
          <section className="panel-card tracks-panel">
            <div className="panel-head">
              <h2>{mode === 'gp' ? 'Grand Prix Calendar (All 4 Circuits)' : 'Select Circuit'}</h2>
              <span className="panel-sub">
                {mode === 'gp' ? 'Race all 4 rounds for the Championship Cup' : '3 Laps · Dynamic Drift & Boosts'}
              </span>
            </div>

            <div className="track-cards-grid">
              {TRACK_DEFINITIONS.map((def, idx) => {
                const built = getBuiltTrack(def.id);
                const bestLap = profile.bestLaps[def.id] ?? null;
                const trophy = profile.trophies[def.id];
                const isSelected = mode === 'gp' ? idx === 0 : trackId === def.id;

                return (
                  <button
                    key={def.id}
                    type="button"
                    className={`track-card ${isSelected ? 'is-active' : ''} ${
                      mode === 'gp' ? 'is-gp-card' : ''
                    }`}
                    onClick={() => mode !== 'gp' && onTrackChange(def.id)}
                  >
                    <div className="track-card-top">
                      <div>
                        <span className="track-loc">
                          {mode === 'gp' ? `Round ${idx + 1} · ` : ''}
                          {def.location}
                        </span>
                        <h3>{def.name}</h3>
                      </div>
                      <span className={`diff-tag diff-${def.id}`}>{def.difficultyLabel}</span>
                    </div>

                    <div className="track-preview-wrap">
                      <TrackMiniSvg track={built} accent={def.theme.curbA} />
                    </div>

                    <p className="track-tagline">{def.tagline}</p>

                    <div className="track-meta-row">
                      <span className="mono">
                        PB: <strong>{formatLapTime(bestLap)}</strong>
                      </span>
                      {trophy && (
                        <span className={`trophy-pill trophy-${trophy}`}>
                          <Trophy size={11} /> {trophy.toUpperCase()}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Right column: Car Select, Difficulty, Controls & Launch */}
          <section className="panel-card setup-panel">
            <div className="panel-head">
              <h2>{mode === 'versus2p' ? 'Player 1 & 2 Cars' : 'Select Machine'}</h2>
              <span className="panel-sub">
                <Gauge size={13} /> {selectedCar.archetype}
              </span>
            </div>

            <div className="car-grid">
              {CAR_ROSTER.map((car) => (
                <button
                  key={car.id}
                  type="button"
                  className={`car-card ${p1CarId === car.id ? 'is-active' : ''}`}
                  onClick={() => onP1CarChange(car.id)}
                >
                  <CarPreviewSvg car={car} />
                  <div className="car-card-info">
                    <strong>{car.name}</strong>
                    <span>{car.archetype}</span>
                  </div>
                </button>
              ))}
            </div>

            {/* Selected car telemetry bars */}
            <div className="car-stats-box">
              <p className="car-tagline">{selectedCar.tagline}</p>
              <div className="stat-bars">
                {([
                  ['Speed', selectedCar.ratings.speed + profile.upgrades.engine * 0.6],
                  ['Accel', selectedCar.ratings.accel + profile.upgrades.engine * 0.6],
                  ['Grip', selectedCar.ratings.handling + profile.upgrades.tires * 0.6],
                  ['Drift', selectedCar.ratings.drift + profile.upgrades.turbo * 0.6],
                ] as [string, number][]).map(([label, val]) => (
                  <div key={label} className="stat-bar-row">
                    <span>{label}</span>
                    <div className="stat-bar-track">
                      <div
                        className="stat-bar-fill"
                        style={{
                          width: `${Math.min(100, (val / 11.8) * 100)}%`,
                          background: selectedCar.primaryColor,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {mode === 'versus2p' && (
              <div className="p2-picker">
                <label className="mini-label">Player 2 Machine (Right Split)</label>
                <div className="p2-car-row">
                  {CAR_ROSTER.map((car) => (
                    <button
                      key={car.id}
                      type="button"
                      className={`p2-chip ${p2CarId === car.id ? 'is-active' : ''}`}
                      onClick={() => onP2CarChange(car.id)}
                    >
                      <span className="p2-dot" style={{ background: car.primaryColor }} />
                      {car.name.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="diff-selector">
              <label className="mini-label">
                {mode === 'versus2p' ? 'Player 1 Steering' : 'Steering Controls'}
              </label>
              <div className="control-segmented control-tri">
                <button
                  type="button"
                  className={controlScheme === 'mouse' ? 'is-active' : ''}
                  onClick={() => onControlSchemeChange('mouse')}
                >
                  <MousePointer2 size={13} />
                  <span>Mouse Auto</span>
                </button>
                <button
                  type="button"
                  className={controlScheme === 'mouseHold' ? 'is-active' : ''}
                  onClick={() => onControlSchemeChange('mouseHold')}
                >
                  <MousePointer2 size={13} />
                  <span>Click-Gas</span>
                </button>
                <button
                  type="button"
                  className={controlScheme === 'keyboard' ? 'is-active' : ''}
                  onClick={() => onControlSchemeChange('keyboard')}
                >
                  <Keyboard size={13} />
                  <span>Keyboard</span>
                </button>
              </div>
            </div>

            {mode !== 'timetrial' && (
              <div className="diff-selector">
                <label className="mini-label">AI Rival Pace</label>
                <div className="diff-segmented">
                  {(['rookie', 'pro', 'ace'] as DifficultyLevel[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      className={difficulty === d ? 'is-active' : ''}
                      onClick={() => onDifficultyChange(d)}
                    >
                      {d.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="controls-legend">
              {mode === 'versus2p' ? (
                <>
                  <div className="ctrl-line">
                    <strong className="p1-tag">P1</strong>
                    {controlScheme === 'mouse' ? (
                      <span>
                        <kbd>Mouse</kbd> Steer &amp; Speed · <kbd>L-Click</kbd> Brake/Drift · <kbd>R-Click</kbd> Nitro
                      </span>
                    ) : controlScheme === 'mouseHold' ? (
                      <span>
                        <kbd>Mouse</kbd> Steer · <kbd>Hold L-Click</kbd> Gas (Release: Brake) · <kbd>Space</kbd> Drift · <kbd>R-Click</kbd> Nitro
                      </span>
                    ) : (
                      <span>
                        <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Drive · <kbd>Space</kbd> Drift · <kbd>L-Shift</kbd> Nitro
                      </span>
                    )}
                  </div>
                  <div className="ctrl-line">
                    <strong className="p2-tag">P2</strong>
                    <span>
                      <kbd>Arrows</kbd> Drive · <kbd>/</kbd> Drift · <kbd>R-Shift</kbd> Nitro
                    </span>
                  </div>
                </>
              ) : controlScheme === 'mouse' ? (
                <div className="ctrl-line">
                  <span>
                    <kbd>Move Mouse</kbd> Steer &amp; Speed · <kbd>Hold L-Click</kbd> Brake &amp; Tight Drift · <kbd>R-Click</kbd> Nitro
                  </span>
                </div>
              ) : controlScheme === 'mouseHold' ? (
                <div className="ctrl-line">
                  <span>
                    <kbd>Move Mouse</kbd> 360° Steer · <kbd>Hold L-Click</kbd> Gas · <kbd>Release</kbd> Brake for Turns · <kbd>Space</kbd> Drift · <kbd>R-Click</kbd> Nitro
                  </span>
                </div>
              ) : (
                <div className="ctrl-line">
                  <span>
                    <kbd>WASD</kbd> or <kbd>Arrows</kbd> Drive · <kbd>Space</kbd> Handbrake Drift · <kbd>Shift</kbd> Nitro · <kbd>R</kbd> Restart
                  </span>
                </div>
              )}
            </div>

            <button type="button" className="launch-race-btn" onClick={onStartRace}>
              <Play size={19} fill="currentColor" />
              <span>
                {mode === 'gp'
                  ? 'START GRAND PRIX'
                  : mode === 'timetrial'
                  ? 'LAUNCH TIME TRIAL'
                  : mode === 'versus2p'
                  ? 'START 2P SPLIT-SCREEN'
                  : 'RACE NOW'}
              </span>
            </button>
          </section>
        </div>
      </main>
    </div>
  );
};
