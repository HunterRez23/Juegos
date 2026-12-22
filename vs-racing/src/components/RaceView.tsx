import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Coins,
  Flag,
  Flame,
  Home,
  Keyboard,
  MousePointer2,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { raceAudio } from '../game/audio';
import { RaceInputController } from '../game/input';
import { RaceEngine } from '../game/physics';
import { MouseGuideOverlay, RaceRenderer } from '../game/renderer';
import { formatLapTime, loadGhost, saveGhost } from '../game/storage';
import { getBuiltTrack } from '../game/tracks';
import {
  CarId,
  ControlScheme,
  DifficultyLevel,
  GameMode,
  RaceHudSnapshot,
  TrackId,
  UpgradeLevels,
} from '../game/types';
import { TrackMiniSvg } from './TrackMiniSvg';

export interface RaceResultPayload {
  trackId: TrackId;
  mode: GameMode;
  p1Position: number;
  p1BestLap: number | null;
  creditsEarned: number;
  savedNewGhost: boolean;
  standings: RaceHudSnapshot['standings'];
}

export interface GrandPrixStanding {
  name: string;
  color: string;
  isPlayer: boolean;
  points: number;
}

interface RaceViewProps {
  trackId: TrackId;
  mode: GameMode;
  difficulty: DifficultyLevel;
  p1CarId: CarId;
  p2CarId: CarId;
  controlScheme: ControlScheme;
  upgrades: UpgradeLevels;
  soundEnabled: boolean;
  gpRoundIndex: number | null; // 0..3 if Grand Prix
  gpStandings: GrandPrixStanding[];
  onControlSchemeChange: (c: ControlScheme) => void;
  onToggleSound: () => void;
  onRaceFinished: (payload: RaceResultPayload) => void;
  onNextGpRound: () => void;
  onExitToMenu: () => void;
}

function ordinal(n: number): string {
  if (n === 1) return '1ST';
  if (n === 2) return '2ND';
  if (n === 3) return '3RD';
  return `${n}TH`;
}

function calcRewardCredits(position: number, mode: GameMode): number {
  if (mode === 'timetrial') return 90;
  const table = [240, 175, 130, 95, 70, 50];
  return table[Math.min(position - 1, table.length - 1)] ?? 50;
}

export const RaceView: React.FC<RaceViewProps> = ({
  trackId,
  mode,
  difficulty,
  p1CarId,
  p2CarId,
  controlScheme,
  upgrades,
  soundEnabled,
  gpRoundIndex,
  gpStandings,
  onControlSchemeChange,
  onToggleSound,
  onRaceFinished,
  onNextGpRound,
  onExitToMenu,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inputRef = useRef<RaceInputController | null>(null);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const controlSchemeRef = useRef<ControlScheme>(controlScheme);
  const [restartToken, setRestartToken] = useState(0);
  const [hud, setHud] = useState<RaceHudSnapshot | null>(null);
  const [resultSummary, setResultSummary] = useState<{
    creditsEarned: number;
    savedNewGhost: boolean;
  } | null>(null);

  // Mobile / Touch detection (automatically turns on virtual 360° thumbstick + DRIFT/NITRO pedals!)
  const [isTouchUi, setIsTouchUi] = useState<boolean>(() =>
    typeof window !== 'undefined' ? Boolean(window.matchMedia?.('(pointer: coarse)').matches) : false,
  );
  const touchDrivenRef = useRef<boolean>(isTouchUi);
  const [driftBtnActive, setDriftBtnActive] = useState(false);
  const [nitroBtnActive, setNitroBtnActive] = useState(false);

  // Floating 360° virtual thumbstick refs (direct DOM updates for silky 60–120Hz zero-lag feel!)
  const stickPointerIdRef = useRef<number | null>(null);
  const stickOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const stickRingElRef = useRef<HTMLDivElement | null>(null);
  const stickKnobElRef = useRef<HTMLDivElement | null>(null);
  const [stickVisible, setStickVisible] = useState(false);

  const track = getBuiltTrack(trackId);
  const is2P = mode === 'versus2p';
  const isLastGpRound = gpRoundIndex !== null && gpRoundIndex >= 3;

  useEffect(() => {
    const onFirstTouch = () => {
      touchDrivenRef.current = true;
      setIsTouchUi(true);
    };
    window.addEventListener('touchstart', onFirstTouch, { passive: true, once: true });
    return () => window.removeEventListener('touchstart', onFirstTouch);
  }, []);

  useEffect(() => {
    pausedRef.current = paused;
    if (paused) {
      stickPointerIdRef.current = null;
      setStickVisible(false);
      setDriftBtnActive(false);
      setNitroBtnActive(false);
      if (inputRef.current) {
        inputRef.current.touch.stickX = 0;
        inputRef.current.touch.stickY = 0;
        inputRef.current.touch.driftDown = false;
        inputRef.current.touch.nitroDown = false;
      }
    }
  }, [paused]);

  useEffect(() => {
    controlSchemeRef.current = controlScheme;
  }, [controlScheme]);

  useEffect(() => {
    raceAudio.setEnabled(soundEnabled);
  }, [soundEnabled]);

  const handleRestart = useCallback(() => {
    setPaused(false);
    setResultSummary(null);
    setRestartToken((t) => t + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const existingGhost = loadGhost(trackId);
    const engine = new RaceEngine({
      track,
      mode,
      difficulty,
      player1CarId: p1CarId,
      player2CarId: p2CarId,
      upgrades,
      existingGhost: mode === 'versus2p' ? null : existingGhost,
    });
    const renderer = new RaceRenderer(track);

    let finishedDispatched = false;
    setHud(engine.getHudSnapshot());

    const input = new RaceInputController(canvas, {
      onPauseToggle: () => {
        if (engine.phase !== 'finished') {
          setPaused((prev) => !prev);
        }
      },
      onRestart: () => {
        handleRestart();
      },
    });
    inputRef.current = input;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', resize);

    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    let hudTimer = 0;
    const FIXED_DT = 1 / 60;

    const loop = (now: number) => {
      const rawDt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const p1Racer = engine.racers.find((r) => r.playerSlot === 1) ?? engine.racers[0];
      const scheme = controlSchemeRef.current;
      const useTouch = touchDrivenRef.current && !is2P;
      const useMouse = !useTouch && (scheme === 'mouse' || scheme === 'mouseHold');
      const holdGas = scheme === 'mouseHold';

      if (!pausedRef.current) {
        accumulator += rawDt;
        let lastAudio = null;

        while (accumulator >= FIXED_DT) {
          const worldTarget = useMouse
            ? renderer.screenToWorldP1(
                input.pointer.screenX,
                input.pointer.screenY,
                window.innerWidth,
                window.innerHeight,
                is2P,
              )
            : null;
          const p1In = useTouch
            ? input.readPlayer1Touch(p1Racer.angle, p1Racer.speed)
            : useMouse
            ? input.readPlayer1Mouse(
                p1Racer.x,
                p1Racer.y,
                p1Racer.angle,
                p1Racer.speed,
                worldTarget,
                holdGas,
              )
            : input.readPlayer1Keyboard(is2P);
          const p2In = is2P ? input.readPlayer2() : undefined;
          const telemetry = engine.step(FIXED_DT, p1In, p2In);
          lastAudio = telemetry;
          if (telemetry.collisionImpact > 0.2) {
            renderer.addCameraShake(1, telemetry.collisionImpact);
            if (is2P) renderer.addCameraShake(2, telemetry.collisionImpact * 0.6);
          }
          accumulator -= FIXED_DT;
        }

        if (lastAudio) {
          raceAudio.update(lastAudio, false);
        }

        if (engine.phase === 'finished' && !finishedDispatched) {
          finishedDispatched = true;
          const snap = engine.getHudSnapshot();
          const p1 = snap.players[0];
          let savedNewGhost = false;
          if (engine.newBestGhost) {
            saveGhost(engine.newBestGhost);
            savedNewGhost = true;
          }
          const creditsEarned = calcRewardCredits(p1.position, mode);
          setResultSummary({ creditsEarned, savedNewGhost });
          onRaceFinished({
            trackId,
            mode,
            p1Position: p1.position,
            p1BestLap: p1.bestLapTime,
            creditsEarned,
            savedNewGhost,
            standings: snap.standings,
          });
        }
      } else {
        raceAudio.update(
          {
            speedRatio: 0,
            drifting: false,
            driftIntensity: 0,
            nitroActive: false,
            offroad: false,
            countdownTick: null,
            collisionImpact: 0,
            lapCompleted: false,
            raceFinished: false,
            boostPadHit: false,
          },
          true,
        );
      }

      let mouseGuide: MouseGuideOverlay | null = null;
      if (useMouse && !pausedRef.current && engine.phase !== 'finished' && input.pointer.hasMoved) {
        const wt = renderer.screenToWorldP1(
          input.pointer.screenX,
          input.pointer.screenY,
          window.innerWidth,
          window.innerHeight,
          is2P,
        );
        if (wt) {
          mouseGuide = {
            worldX: wt.x,
            worldY: wt.y,
            drifting: p1Racer.drifting || (!holdGas && input.pointer.leftDown),
            braking: p1Racer.braking,
            nitro: p1Racer.nitroActive || input.pointer.rightDown,
            holdGas,
            gassing: holdGas ? input.pointer.leftDown : true,
          };
        }
      }

      renderer.render(
        ctx,
        window.innerWidth,
        window.innerHeight,
        engine,
        pausedRef.current ? 0 : rawDt,
        mouseGuide,
      );

      hudTimer += rawDt;
      if (hudTimer >= 0.05) {
        hudTimer = 0;
        setHud(engine.getHudSnapshot());
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('orientationchange', resize);
      input.dispose();
      inputRef.current = null;
      raceAudio.stopContinuous();
    };
  }, [
    track,
    trackId,
    mode,
    difficulty,
    p1CarId,
    p2CarId,
    upgrades,
    is2P,
    restartToken,
    handleRestart,
    onRaceFinished,
  ]);

  const p1Hud = hud?.players[0] ?? null;
  const p2Hud = hud?.players[1] ?? null;

  const isMouseMode = !isTouchUi && (controlScheme === 'mouse' || controlScheme === 'mouseHold');
  const hideOsCursor = isMouseMode && !paused && hud?.phase !== 'finished';

  // Floating Multi-Touch 360° Analog Thumbstick Handlers (touch anywhere on the track!)
  const MAX_STICK_PX = 54;

  const handleTouchStickDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType !== 'touch' && !isTouchUi) return;
    if (paused || hud?.phase === 'finished' || is2P) return;
    if (stickPointerIdRef.current !== null) return;

    touchDrivenRef.current = true;
    if (!isTouchUi) setIsTouchUi(true);

    e.currentTarget.setPointerCapture(e.pointerId);
    stickPointerIdRef.current = e.pointerId;

    const pad = 74;
    const ox = Math.max(pad, Math.min(window.innerWidth - pad, e.clientX));
    const oy = Math.max(pad, Math.min(window.innerHeight - pad, e.clientY));
    stickOriginRef.current = { x: ox, y: oy };
    setStickVisible(true);

    if (stickRingElRef.current) {
      stickRingElRef.current.style.left = `${ox}px`;
      stickRingElRef.current.style.top = `${oy}px`;
    }
    if (stickKnobElRef.current) {
      stickKnobElRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
    }
    if (inputRef.current) {
      inputRef.current.touch.active = true;
      inputRef.current.touch.stickX = 0;
      inputRef.current.touch.stickY = 0;
    }
  };

  const handleTouchStickMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (stickPointerIdRef.current !== e.pointerId) return;
    const { x: ox, y: oy } = stickOriginRef.current;
    const rawDx = e.clientX - ox;
    const rawDy = e.clientY - oy;
    const dist = Math.hypot(rawDx, rawDy);
    const clampedDist = Math.min(dist, MAX_STICK_PX);
    const scale = dist > 1e-4 ? clampedDist / dist : 0;
    const kx = rawDx * scale;
    const ky = rawDy * scale;

    if (stickKnobElRef.current) {
      stickKnobElRef.current.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0px)`;
    }
    if (inputRef.current) {
      inputRef.current.touch.active = true;
      inputRef.current.touch.stickX = kx / MAX_STICK_PX;
      inputRef.current.touch.stickY = ky / MAX_STICK_PX;
    }
  };

  const handleTouchStickUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (stickPointerIdRef.current !== e.pointerId) return;
    stickPointerIdRef.current = null;
    setStickVisible(false);
    if (stickKnobElRef.current) {
      stickKnobElRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
    }
    if (inputRef.current) {
      inputRef.current.touch.stickX = 0;
      inputRef.current.touch.stickY = 0;
    }
  };

  const handleDriftDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    touchDrivenRef.current = true;
    setDriftBtnActive(true);
    if (inputRef.current) {
      inputRef.current.touch.active = true;
      inputRef.current.touch.driftDown = true;
    }
  };

  const handleDriftUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setDriftBtnActive(false);
    if (inputRef.current) {
      inputRef.current.touch.driftDown = false;
    }
  };

  const handleNitroDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    touchDrivenRef.current = true;
    setNitroBtnActive(true);
    if (inputRef.current) {
      inputRef.current.touch.active = true;
      inputRef.current.touch.nitroDown = true;
    }
  };

  const handleNitroUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setNitroBtnActive(false);
    if (inputRef.current) {
      inputRef.current.touch.nitroDown = false;
    }
  };

  return (
    <div className={`race-viewport ${isTouchUi ? 'is-touch-ui' : ''}`}>
      <canvas
        ref={canvasRef}
        className={`race-canvas ${hideOsCursor ? 'is-mouse-driving' : ''}`}
        onPointerDown={handleTouchStickDown}
        onPointerMove={handleTouchStickMove}
        onPointerUp={handleTouchStickUp}
        onPointerCancel={handleTouchStickUp}
      />

      {/* Compact Mobile Top-Center Race Strip (leaves bottom corners 100% open for thumbs!) */}
      {isTouchUi && !is2P && p1Hud && (
        <div className="mobile-top-telemetry">
          <span className="mob-pos">{ordinal(p1Hud.position)}/{p1Hud.totalRacers}</span>
          <span className="mob-sep">·</span>
          <span className="mob-lap mono">L{p1Hud.lap}/{hud?.totalLaps}</span>
          <span className="mob-sep">·</span>
          <span className="mob-spd mono">{p1Hud.speedKmh} <small>KM/H</small></span>
        </div>
      )}

      {/* Multi-Touch Mobile Controls Overlay (Floating 360° Thumbstick + DRIFT & NITRO Pedals) */}
      {isTouchUi && !is2P && !paused && hud?.phase !== 'finished' && (
        <>
          {/* Resting Ghost Thumbstick Guide at Bottom-Left (visible until thumb touches!) */}
          <div className={`touch-stick-hint ${stickVisible ? 'is-hidden' : ''}`} aria-hidden="true">
            <div className="touch-stick-ghost-ring">
              <div className="touch-stick-ghost-knob" />
            </div>
            <span>DRAG TO STEER</span>
          </div>

          {/* Dynamic Floating 360° Thumbstick centered wherever your left thumb lands! */}
          <div
            ref={stickRingElRef}
            className={`touch-stick-live ${stickVisible ? 'is-active' : ''}`}
            aria-hidden="true"
          >
            <div className="touch-stick-deadzone" />
            <div ref={stickKnobElRef} className="touch-stick-knob" />
          </div>

          {/* Independent Right-Thumb Multi-Touch DRIFT & NITRO Action Pedals */}
          <div className="touch-pedals-dock">
            <button
              type="button"
              className={`touch-pedal pedal-nitro ${nitroBtnActive ? 'is-pressed' : ''} ${
                (p1Hud?.nitro ?? 0) < 12 ? 'is-low' : ''
              }`}
              onPointerDown={handleNitroDown}
              onPointerUp={handleNitroUp}
              onPointerCancel={handleNitroUp}
              aria-label="Nitro Boost"
            >
              <svg className="pedal-ring-svg" viewBox="0 0 76 76" aria-hidden="true">
                <circle cx="38" cy="38" r="34" className="pedal-ring-bg" />
                <circle
                  cx="38"
                  cy="38"
                  r="34"
                  className="pedal-ring-fill"
                  strokeDasharray={213.6}
                  strokeDashoffset={213.6 * (1 - (p1Hud?.nitro ?? 0) / 100)}
                />
              </svg>
              <Flame size={20} />
              <span>NITRO</span>
            </button>

            <button
              type="button"
              className={`touch-pedal pedal-drift ${driftBtnActive ? 'is-pressed' : ''}`}
              onPointerDown={handleDriftDown}
              onPointerUp={handleDriftUp}
              onPointerCancel={handleDriftUp}
              aria-label="Brake and Drift"
            >
              <strong>DRIFT</strong>
              <span>BRAKE</span>
            </button>
          </div>
        </>
      )}

      {/* Top HUD Bar */}
      <div className="hud-top-row">
        {/* Left: Track / Live Standings */}
        <div className="hud-left-cluster">
          <div className="hud-circuit-badge">
            <Flag size={14} />
            <div>
              <strong>{track.def.name}</strong>
              <span>
                {gpRoundIndex !== null
                  ? `Grand Prix · Round ${gpRoundIndex + 1}/4`
                  : mode === 'timetrial'
                  ? 'Time Trial · Ghost Mode'
                  : mode === 'versus2p'
                  ? '2P Split-Screen Versus'
                  : `${difficulty.toUpperCase()} · ${track.def.laps} Laps`}
              </span>
            </div>
          </div>

          {!is2P && hud && hud.standings.length > 1 && (
            <div className="hud-standings-tower">
              {hud.standings.map((s) => (
                <div
                  key={s.id}
                  className={`tower-row ${s.isPlayer ? 'is-player' : ''}`}
                >
                  <span className="tower-pos mono">{s.position}</span>
                  <span className="tower-bar" style={{ background: s.color }} />
                  <span className="tower-name">{s.name}</span>
                  <span className="tower-lap mono">L{s.lap}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Controls + Minimap */}
        <div className="hud-right-cluster">
          <div className="hud-utility-btns">
            <button
              type="button"
              className="hud-btn"
              onClick={onToggleSound}
              title={soundEnabled ? 'Mute' : 'Unmute'}
            >
              {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>
            <button
              type="button"
              className="hud-btn"
              onClick={handleRestart}
              title="Restart race (R)"
            >
              <RotateCcw size={16} />
            </button>
            <button
              type="button"
              className="hud-btn"
              onClick={() => setPaused((p) => !p)}
              title="Pause (Esc)"
            >
              {paused ? <Play size={16} /> : <Pause size={16} />}
            </button>
          </div>

          {hud && (
            <div className="hud-minimap-box">
              <TrackMiniSvg
                track={track}
                racers={hud.minimapRacers}
                accent={track.def.theme.curbA}
              />
            </div>
          )}
        </div>
      </div>

      {/* Countdown Lights */}
      {hud && hud.phase === 'countdown' && (
        <div className="countdown-overlay">
          <div className="start-lights-gantry">
            {[3, 2, 1].map((n) => (
              <span
                key={n}
                className={`start-bulb ${hud.countdownValue <= n ? 'is-lit-red' : ''}`}
              />
            ))}
          </div>
          <div className="countdown-digit">
            {hud.countdownValue > 0 ? hud.countdownValue : 'GO!'}
          </div>
        </div>
      )}

      {/* Wrong-way warnings */}
      {p1Hud?.wrongWay && (
        <div className={`wrong-way-banner ${is2P ? 'is-left' : ''}`}>
          <AlertTriangle size={20} />
          <span>WRONG WAY</span>
        </div>
      )}
      {p2Hud?.wrongWay && (
        <div className="wrong-way-banner is-right">
          <AlertTriangle size={20} />
          <span>WRONG WAY</span>
        </div>
      )}

      {/* Bottom Telemetry HUD(s) */}
      {p1Hud && !is2P && (
        <div className="hud-bottom-single">
          <div className="telemetry-pill pos-block">
            <div className="pos-big">
              <span className="pos-ord">{ordinal(p1Hud.position)}</span>
              <span className="pos-of">/ {p1Hud.totalRacers}</span>
            </div>
            <div className="lap-chip">
              LAP <strong className="mono">{p1Hud.lap}/{hud?.totalLaps}</strong>
            </div>
          </div>

          <div className="telemetry-pill timing-block">
            <div className="time-row">
              <span>LAP</span>
              <strong className="mono">{formatLapTime(p1Hud.currentLapTime)}</strong>
            </div>
            <div className="time-row">
              <span>BEST</span>
              <strong className="mono best-val">{formatLapTime(p1Hud.bestLapTime)}</strong>
            </div>
            {p1Hud.lastLapDelta !== null && (
              <span className={`delta-badge mono ${p1Hud.lastLapDelta <= 0 ? 'is-faster' : 'is-slower'}`}>
                {p1Hud.lastLapDelta <= 0 ? '' : '+'}
                {p1Hud.lastLapDelta.toFixed(2)}s
              </span>
            )}
          </div>

          <div className="telemetry-pill speed-block">
            <div className="speed-readout">
              <strong className="mono">{p1Hud.speedKmh}</strong>
              <span>KM/H</span>
            </div>
            <div className="bars-stack">
              <div className="meter-row">
                <span className="meter-label">
                  <Flame size={12} /> NITRO
                </span>
                <div className="meter-track">
                  <div
                    className={`meter-fill nitro-fill ${p1Hud.nitroActive ? 'is-burning' : ''}`}
                    style={{ width: `${p1Hud.nitro}%` }}
                  />
                </div>
              </div>
              <div className="meter-row">
                <span className="meter-label">DRIFT</span>
                <div className="meter-track">
                  <div
                    className={`meter-fill drift-fill ${p1Hud.drifting ? 'is-active' : ''}`}
                    style={{ width: `${Math.round(p1Hud.driftCharge * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2-Player Split-Screen Bottom HUDs */}
      {is2P && p1Hud && p2Hud && (
        <div className="hud-bottom-split">
          {[p1Hud, p2Hud].map((pl) => (
            <div key={pl.slot} className={`split-hud-card slot-${pl.slot}`}>
              <div className="split-hud-top">
                <span className={`split-badge slot-${pl.slot}`}>P{pl.slot}</span>
                <strong>{ordinal(pl.position)}</strong>
                <span className="mono">
                  L{pl.lap}/{hud?.totalLaps}
                </span>
                <span className="mono split-speed">{pl.speedKmh} KM/H</span>
              </div>
              <div className="meter-track">
                <div
                  className={`meter-fill nitro-fill ${pl.nitroActive ? 'is-burning' : ''}`}
                  style={{ width: `${pl.nitro}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pause Overlay */}
      {paused && hud?.phase !== 'finished' && (
        <div className="modal-backdrop">
          <div className="modal-card pause-modal">
            <p className="modal-kicker">Race Paused</p>
            <h2>{track.def.name}</h2>

            <div className="pause-control-switch">
              <label className="mini-label">Steering Mode</label>
              <div className="control-segmented control-tri">
                <button
                  type="button"
                  className={controlScheme === 'mouse' ? 'is-active' : ''}
                  onClick={() => onControlSchemeChange('mouse')}
                >
                  <MousePointer2 size={13} />
                  <span>Auto-Gas</span>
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
                  <span>Keys</span>
                </button>
              </div>
            </div>

            <div className="pause-controls-box">
              {isTouchUi && !is2P ? (
                <div>
                  <strong>Touch Controls:</strong> Drag anywhere on screen for 360° Steer &amp; Speed · Hold <strong>DRIFT</strong> to brake &amp; slide turns · Hold <strong>NITRO</strong> to boost
                </div>
              ) : is2P ? (
                <>
                  <div>
                    <strong className="p1-tag">P1</strong>{' '}
                    {controlScheme === 'mouse'
                      ? 'Move Mouse: Steer/Gas · L-Click: Brake & Drift · R-Click: Nitro'
                      : controlScheme === 'mouseHold'
                      ? 'Move: Steer · Hold L-Click: Gas (Release: Brake) · Space: Drift · R-Click: Nitro'
                      : 'WASD · Space (Drift) · L-Shift (Nitro)'}
                  </div>
                  <div>
                    <strong className="p2-tag">P2</strong> Arrows · / (Drift) · R-Shift (Nitro)
                  </div>
                </>
              ) : controlScheme === 'mouse' ? (
                <div>Move Mouse: Steer &amp; Speed · Hold L-Click / Space: Brake &amp; Tight Drift · R-Click / Shift: Nitro</div>
              ) : controlScheme === 'mouseHold' ? (
                <div>Move Mouse: 360° Steer · Hold L-Click: Gas · Release L-Click: Brake for Turns · Space: Drift · R-Click: Nitro</div>
              ) : (
                <div>WASD / Arrows: Drive · Space: Drift · Shift: Nitro · R: Restart</div>
              )}
            </div>
            <div className="pause-actions">
              <button type="button" className="launch-race-btn" onClick={() => setPaused(false)}>
                <Play size={17} fill="currentColor" />
                <span>Resume Race</span>
              </button>
              <div className="pause-row">
                <button type="button" className="btn-ghost" onClick={handleRestart}>
                  <RotateCcw size={15} />
                  <span>Restart</span>
                </button>
                <button type="button" className="btn-ghost" onClick={onExitToMenu}>
                  <Home size={15} />
                  <span>Main Menu</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Post-Race Results / Grand Prix Podium Overlay */}
      {hud?.phase === 'finished' && p1Hud && (
        <div className="modal-backdrop">
          <div className="modal-card results-modal">
            <div className="results-head">
              <div className={`podium-badge pos-${Math.min(4, p1Hud.position)}`}>
                <Trophy size={26} />
              </div>
              <div>
                <p className="modal-kicker">
                  {gpRoundIndex !== null
                    ? `Grand Prix Round ${gpRoundIndex + 1} / 4 Complete`
                    : 'Checkered Flag'}
                </p>
                <h2>
                  {is2P
                    ? p1Hud.position < (p2Hud?.position ?? 9)
                      ? 'Player 1 Wins the Battle!'
                      : 'Player 2 Wins the Battle!'
                    : p1Hud.position === 1
                    ? 'Victory! P1 Finish'
                    : `Finished ${ordinal(p1Hud.position)} Place`}
                </h2>
              </div>
            </div>

            {resultSummary && (
              <div className="reward-strip">
                <span className="reward-chip">
                  <Coins size={14} /> +{resultSummary.creditsEarned} CR Earned
                </span>
                {p1Hud.bestLapTime && (
                  <span className="reward-chip">
                    Best Lap: <strong className="mono">{formatLapTime(p1Hud.bestLapTime)}</strong>
                  </span>
                )}
                {resultSummary.savedNewGhost && (
                  <span className="reward-chip is-cyan">New Track Ghost Saved!</span>
                )}
              </div>
            )}

            <div className="results-table">
              {hud.standings.map((row) => (
                <div
                  key={row.id}
                  className={`result-row ${row.isPlayer ? 'is-player' : ''}`}
                >
                  <span className="res-pos mono">{ordinal(row.position)}</span>
                  <span className="res-dot" style={{ background: row.color }} />
                  <div className="res-driver">
                    <strong>{row.name}</strong>
                    <span>{row.carName}</span>
                  </div>
                  <span className="res-best mono">{formatLapTime(row.bestLapTime)}</span>
                  <span className="res-total mono">
                    {row.finished ? formatLapTime(row.finishTime) : 'RACING'}
                  </span>
                </div>
              ))}
            </div>

            {gpRoundIndex !== null && gpStandings.length > 0 && (
              <div className="gp-cup-box">
                <div className="gp-cup-title">
                  <Trophy size={14} />
                  <span>
                    {isLastGpRound ? 'Final Grand Prix Championship Standings' : 'Championship Standings'}
                  </span>
                </div>
                <div className="gp-cup-rows">
                  {gpStandings.slice(0, 4).map((st, idx) => (
                    <div key={st.name} className={`gp-cup-row ${st.isPlayer ? 'is-player' : ''}`}>
                      <span className="mono">#{idx + 1}</span>
                      <span className="res-dot" style={{ background: st.color }} />
                      <strong>{st.name}</strong>
                      <span className="mono gp-pts">{st.points} PTS</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="results-actions">
              <button type="button" className="btn-ghost" onClick={onExitToMenu}>
                <Home size={16} />
                <span>Menu</span>
              </button>
              <button type="button" className="btn-ghost" onClick={handleRestart}>
                <RotateCcw size={16} />
                <span>Rematch</span>
              </button>
              {gpRoundIndex !== null && !isLastGpRound && (
                <button type="button" className="launch-race-btn compact" onClick={onNextGpRound}>
                  <span>Next Circuit</span>
                  <ArrowRight size={16} />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
