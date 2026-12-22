import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Crosshair,
  Footprints,
  LayoutGrid,
  Maximize2,
  Minimize2,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BallRackTray } from './components/BallRackTray';
import { PoolScene3DCanvas } from './components/PoolScene3DCanvas';
import { PoolTableCanvas } from './components/PoolTableCanvas';
import { SetupModal } from './components/SetupModal';
import { SpinControl } from './components/SpinControl';
import { AiShotPlan } from './game/ai';
import { billiardAudio } from './game/audio';
import { createEmptyShotTelemetry, createRack } from './game/physics';
import { getLowestRemainingBallId, isPlayerOnEightBall } from './game/rules';
import { CameraMode3D } from './game/scene3d';
import { TABLE_THEMES } from './game/table';
import {
  AiDifficulty,
  AimGuideLevel,
  BallState,
  CueSpin,
  PlayMode,
  PoolMatchState,
  PoolVariant,
  ShotTelemetry,
  TableThemeId,
} from './game/types';

function makePlayerNames(mode: PlayMode, aiDifficulty: AiDifficulty): [string, string] {
  if (mode === 'pvp') return ['Player 1', 'Player 2'];
  if (mode === 'practice') return ['Practice Table', 'Solo'];
  const aiLabel =
    aiDifficulty === 'pro'
      ? 'Pro AI'
      : aiDifficulty === 'hustler'
      ? 'Hustler AI'
      : 'Club AI';
  return ['You', aiLabel];
}

function createInitialMatch(opts: {
  variant: PoolVariant;
  mode: PlayMode;
  aiDifficulty: AiDifficulty;
  p1Wins?: number;
  p2Wins?: number;
}): PoolMatchState {
  const names = makePlayerNames(opts.mode, opts.aiDifficulty);
  return {
    variant: opts.variant,
    mode: opts.mode,
    aiDifficulty: opts.aiDifficulty,
    currentPlayer: 1,
    playerNames: names,
    groups: [null, null],
    isBreakShot: true,
    ballInHand: false,
    behindHeadString: false,
    calledPocketId: null,
    phase: 'aiming',
    winner: null,
    winReason: null,
    statusBanner:
      opts.mode === 'practice'
        ? 'Free Practice 3D · Walk around (WASD), drag cue ball to place, or press F to line up'
        : `${names[0]} to Break · Walk around (WASD), press F to line up shot, or move cue ball`,
    statusTone: 'neutral',
    shotCount: 0,
    p1Wins: opts.p1Wins ?? 0,
    p2Wins: opts.p2Wins ?? 0,
  };
}

export const App: React.FC = () => {
  const [themeId, setThemeId] = useState<TableThemeId>('emerald');
  const [aimGuideLevel, setAimGuideLevel] = useState<AimGuideLevel>('full');
  const [cameraMode, setCameraMode] = useState<CameraMode3D>('walk');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [showSetup, setShowSetup] = useState<boolean>(false);
  const [rackVersion, setRackVersion] = useState<number>(0);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const [match, setMatch] = useState<PoolMatchState>(() =>
    createInitialMatch({ variant: '8ball', mode: 'ai', aiDifficulty: 'hustler' }),
  );
  const [spin, setSpin] = useState<CueSpin>({ x: 0, y: 0 });

  const initialBalls = useMemo(() => createRack('8ball'), []);
  const ballsRef = useRef<BallState[]>(initialBalls);
  const [uiBalls, setUiBalls] = useState<BallState[]>(initialBalls);

  // Shared real-time refs so switching between 3D (Walk / Aim) and Original 2D Classic
  // works seamlessly at ANY moment — even mid-aim, mid-shot, or during an AI turn!
  const sharedAimAngleRef = useRef<number>(0);
  const sharedTelemetryRef = useRef<ShotTelemetry>(createEmptyShotTelemetry());
  const sharedShotLegalTargetsRef = useRef<number[]>([]);
  const sharedShotWasOnEightRef = useRef<boolean>(false);
  const sharedAiPlanRef = useRef<AiShotPlan | null>(null);

  useEffect(() => {
    billiardAudio.setEnabled(soundEnabled);
  }, [soundEnabled]);

  // Global view shortcuts: F toggles 3D Walk <-> 3D Aim; V toggles Original 2D Classic <-> 3D!
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.repeat) return;

      if (e.code === 'KeyF') {
        setCameraMode((prev) => (prev === 'aim' ? 'walk' : 'aim'));
      } else if (e.code === 'KeyV') {
        setCameraMode((prev) => (prev === 'top' ? 'aim' : 'top'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const startFreshRack = useCallback(
    (opts: {
      variant: PoolVariant;
      mode: PlayMode;
      aiDifficulty: AiDifficulty;
      keepScore?: boolean;
    }) => {
      const freshBalls = createRack(opts.variant);
      ballsRef.current = freshBalls;
      sharedAimAngleRef.current = 0;
      sharedTelemetryRef.current = createEmptyShotTelemetry();
      sharedShotLegalTargetsRef.current = [];
      sharedShotWasOnEightRef.current = false;
      sharedAiPlanRef.current = null;
      setUiBalls([...freshBalls]);
      setSpin({ x: 0, y: 0 });
      setRackVersion((v) => v + 1);
      setMatch((prev) =>
        createInitialMatch({
          variant: opts.variant,
          mode: opts.mode,
          aiDifficulty: opts.aiDifficulty,
          p1Wins: opts.keepScore ? prev.p1Wins : 0,
          p2Wins: opts.keepScore ? prev.p2Wins : 0,
        }),
      );
    },
    [],
  );

  const handleApplySetup = useCallback(
    (opts: {
      variant: PoolVariant;
      mode: PlayMode;
      aiDifficulty: AiDifficulty;
      themeId: TableThemeId;
      aimGuideLevel: AimGuideLevel;
    }) => {
      setThemeId(opts.themeId);
      setAimGuideLevel(opts.aimGuideLevel);
      setShowSetup(false);
      startFreshRack({
        variant: opts.variant,
        mode: opts.mode,
        aiDifficulty: opts.aiDifficulty,
        keepScore: false,
      });
    },
    [startFreshRack],
  );

  const handleQuickVariantSwitch = (nextVariant: PoolVariant) => {
    if (nextVariant === match.variant) return;
    startFreshRack({
      variant: nextVariant,
      mode: match.mode,
      aiDifficulty: match.aiDifficulty,
      keepScore: false,
    });
  };

  const handleResetSpin = useCallback(() => {
    setSpin({ x: 0, y: 0 });
  }, []);

  const lowestNineTarget =
    match.variant === '9ball' ? getLowestRemainingBallId(uiBalls) : null;

  const isHumanAiming =
    match.phase === 'aiming' && !match.ballInHand && (match.mode !== 'ai' || match.currentPlayer === 1);

  const p1OnEight =
    match.variant === '8ball' && isPlayerOnEightBall(uiBalls, match.groups[0]);
  const p2OnEight =
    match.variant === '8ball' && isPlayerOnEightBall(uiBalls, match.groups[1]);

  return (
    <div className="lounge-shell">
      <div className="lounge-ambient-lamp" aria-hidden="true" />

      {/* Ultra-Compact Single Top Match & View Bar (reclaims ~190px of vertical gameplay space!) */}
      <header className="top-bar">
        <div className="brand-group">
          <div className="brand-eight-emblem">8</div>
          <h1 className="brand-title">BREAKPOINT</h1>

          <div className="variant-toggle" role="group" aria-label="Game variant">
            <button
              type="button"
              className={match.variant === '8ball' ? 'is-active' : ''}
              onClick={() => handleQuickVariantSwitch('8ball')}
            >
              8-Ball
            </button>
            <button
              type="button"
              className={match.variant === '9ball' ? 'is-active' : ''}
              onClick={() => handleQuickVariantSwitch('9ball')}
            >
              9-Ball
            </button>
          </div>

          <div className="cam-pill-group top-view-pills" role="group" aria-label="View Mode">
            <button
              type="button"
              className={cameraMode === 'walk' ? 'is-active' : ''}
              onClick={() => setCameraMode('walk')}
              title="Walk freely around the 3D billiard bar (WASD + Drag Look)"
            >
              <Footprints size={13} />
              <span>Walk 3D</span>
            </button>
            <button
              type="button"
              className={cameraMode === 'aim' ? 'is-active' : ''}
              onClick={() => setCameraMode('aim')}
              title="Step up behind the cue ball in 3D [F]"
            >
              <Crosshair size={13} />
              <span>Aim 3D</span>
              <kbd>F</kbd>
            </button>
            <button
              type="button"
              className={cameraMode === 'top' ? 'is-active' : ''}
              onClick={() => setCameraMode('top')}
              title="Play in the original classic 2D top-down view [V]"
            >
              <LayoutGrid size={13} />
              <span>2D</span>
              <kbd>V</kbd>
            </button>
          </div>
        </div>

        {/* Center Compact Scoreboard & Ball Racks */}
        <div className="scoreboard-center">
          {match.mode === 'practice' ? (
            <div className="practice-header-pill">
              <Sparkles size={14} />
              <span>Practice · {match.variant === '8ball' ? '8-Ball' : '9-Ball'}</span>
              {match.variant === '9ball' && (
                <BallRackTray
                  variant="9ball"
                  balls={uiBalls}
                  lowestTargetId={lowestNineTarget}
                />
              )}
            </div>
          ) : (
            <div className="vs-scoreboard">
              <div
                className={`player-card ${
                  match.currentPlayer === 1 && match.phase !== 'gameOver' ? 'is-active' : ''
                }`}
              >
                <div className="player-card-top">
                  <span className="player-avatar p1">
                    <User size={12} />
                  </span>
                  <strong>{match.playerNames[0]}</strong>
                  {p1OnEight && <span className="on-eight-chip">ON 8</span>}
                  <span className="score-num mono">{match.p1Wins}</span>
                </div>
                {match.variant === '8ball' && (
                  <BallRackTray variant="8ball" balls={uiBalls} group={match.groups[0]} />
                )}
              </div>

              {match.variant === '9ball' ? (
                <div className="nine-center-rack">
                  <span className="nine-rack-kicker">
                    TARGET #{lowestNineTarget ?? '—'}
                  </span>
                  <BallRackTray
                    variant="9ball"
                    balls={uiBalls}
                    lowestTargetId={lowestNineTarget}
                  />
                </div>
              ) : (
                <div className="vs-divider">VS</div>
              )}

              <div
                className={`player-card is-right ${
                  match.currentPlayer === 2 && match.phase !== 'gameOver' ? 'is-active' : ''
                }`}
              >
                <div className="player-card-top">
                  <span className="score-num mono">{match.p2Wins}</span>
                  {p2OnEight && <span className="on-eight-chip">ON 8</span>}
                  <strong>{match.playerNames[1]}</strong>
                  <span className="player-avatar p2">
                    {match.mode === 'ai' ? <Bot size={12} /> : <User size={12} />}
                  </span>
                </div>
                {match.variant === '8ball' && (
                  <BallRackTray variant="8ball" balls={uiBalls} group={match.groups[1]} />
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right Compact Controls + Theme Swatches + Fullscreen */}
        <div className="top-actions">
          <div className="quick-themes" title="Switch table felt finish">
            {TABLE_THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`mini-felt-dot ${themeId === t.id ? 'is-active' : ''}`}
                style={{ background: t.feltCenter, borderColor: t.railWoodLight }}
                onClick={() => setThemeId(t.id)}
                title={t.name}
                aria-label={t.name}
              />
            ))}
          </div>

          <button
            type="button"
            className="pill-btn"
            onClick={() => setShowSetup(true)}
            title="Game variant, AI level, table felt, and aim guide"
          >
            <SlidersHorizontal size={14} />
            <span>Setup</span>
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() =>
              startFreshRack({
                variant: match.variant,
                mode: match.mode,
                aiDifficulty: match.aiDifficulty,
                keepScore: true,
              })
            }
            title="Re-rack fresh table"
            aria-label="Re-rack fresh table"
          >
            <RefreshCw size={15} />
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() => setSoundEnabled((s) => !s)}
            title={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
          >
            {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit fullscreen' : 'Play fullscreen'}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Play fullscreen'}
          >
            {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
        </div>
      </header>

      {/* Full-Bleed Billiard Stage with Floating Translucent HUD Overlays */}
      <main className={`table-main ${cameraMode === 'top' ? 'is-2d-mode' : 'is-3d-mode'}`}>
        {/* Floating Status Banner (Top-Left over Stage) */}
        <div className={`status-ticker stage-status-float tone-${match.statusTone}`} aria-live="polite">
          <span className="status-dot" />
          <span>{match.statusBanner}</span>
          {match.variant === '8ball' &&
            match.mode !== 'practice' &&
            match.phase === 'aiming' &&
            isPlayerOnEightBall(uiBalls, match.groups[match.currentPlayer - 1]) &&
            match.calledPocketId === null && (
              <span className="call-hint-chip">Click a pocket to call the 8-Ball</span>
            )}
        </div>

        {cameraMode === 'top' ? (
          <PoolTableCanvas
            ballsRef={ballsRef}
            match={match}
            spin={spin}
            themeId={themeId}
            aimGuideLevel={aimGuideLevel}
            rackVersion={rackVersion}
            aimAngleRef={sharedAimAngleRef}
            telemetryRef={sharedTelemetryRef}
            shotLegalTargetsRef={sharedShotLegalTargetsRef}
            shotWasOnEightRef={sharedShotWasOnEightRef}
            aiPlanRef={sharedAiPlanRef}
            onSyncBallsUi={setUiBalls}
            onMatchUpdate={setMatch}
            onResetSpin={handleResetSpin}
          />
        ) : (
          <PoolScene3DCanvas
            ballsRef={ballsRef}
            match={match}
            spin={spin}
            themeId={themeId}
            aimGuideLevel={aimGuideLevel}
            rackVersion={rackVersion}
            cameraMode={cameraMode}
            aimAngleRef={sharedAimAngleRef}
            telemetryRef={sharedTelemetryRef}
            shotLegalTargetsRef={sharedShotLegalTargetsRef}
            shotWasOnEightRef={sharedShotWasOnEightRef}
            aiPlanRef={sharedAiPlanRef}
            onCameraModeChange={setCameraMode}
            onSyncBallsUi={setUiBalls}
            onMatchUpdate={setMatch}
            onResetSpin={handleResetSpin}
          />
        )}

        {/* Floating Bottom-Left Compact Controls Strip */}
        <div className="controls-strip stage-controls-float">
          {cameraMode === 'walk' ? (
            <span>
              <kbd>WASD</kbd> Walk · <kbd>Drag</kbd> Look · <kbd>C</kbd> Crouch · <kbd>F</kbd> Aim · <kbd>V</kbd> 2D
            </span>
          ) : cameraMode === 'aim' ? (
            <span>
              <kbd>Drag</kbd>/<kbd>A</kbd><kbd>D</kbd> Aim · <kbd>W</kbd><kbd>S</kbd> Lean ·{' '}
              <kbd>SHOOT</kbd>/<kbd>Space</kbd> Strike · <kbd>F</kbd> Walk
            </span>
          ) : (
            <span>
              <kbd>Drag</kbd>/<kbd>Scroll</kbd>/<kbd>Q</kbd><kbd>E</kbd> Aim · Drag Cue on Break ·{' '}
              <kbd>SHOOT</kbd>/<kbd>Space</kbd> Strike · <kbd>F</kbd> 3D
            </span>
          )}
        </div>

        {/* Floating Bottom-Right Compact Cue Spin Dial */}
        <div className="stage-spin-float">
          <SpinControl spin={spin} disabled={!isHumanAiming} onChange={setSpin} />
        </div>
      </main>

      {/* Victory Overlay */}
      {match.phase === 'gameOver' && match.winner && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card victory-modal">
            <div className="victory-trophy">
              <Trophy size={30} />
            </div>
            <p className="modal-kicker">
              {match.variant === '8ball' ? '8-Ball Rack Complete' : '9-Ball Rack Complete'}
            </p>
            <h2>{match.playerNames[match.winner - 1]} Wins!</h2>
            <p className="victory-reason">{match.winReason}</p>

            <div className="victory-score-strip">
              <div>
                <span>{match.playerNames[0]}</span>
                <strong className="mono">{match.p1Wins}</strong>
              </div>
              <span className="score-dash">–</span>
              <div>
                <span>{match.playerNames[1]}</span>
                <strong className="mono">{match.p2Wins}</strong>
              </div>
            </div>

            <div className="modal-actions center">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setShowSetup(true)}
              >
                <SlidersHorizontal size={15} />
                <span>Match Setup</span>
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() =>
                  startFreshRack({
                    variant: match.variant,
                    mode: match.mode,
                    aiDifficulty: match.aiDifficulty,
                    keepScore: true,
                  })
                }
              >
                <RefreshCw size={15} />
                <span>Rack Next Game</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <SetupModal
        key={`${showSetup}-${match.variant}-${match.mode}-${match.aiDifficulty}-${themeId}`}
        open={showSetup}
        variant={match.variant}
        mode={match.mode}
        aiDifficulty={match.aiDifficulty}
        themeId={themeId}
        aimGuideLevel={aimGuideLevel}
        onClose={() => setShowSetup(false)}
        onApplyAndRack={handleApplySetup}
        onInstantThemeChange={setThemeId}
        onInstantAimChange={setAimGuideLevel}
      />
    </div>
  );
};

export default App;
