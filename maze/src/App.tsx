import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Compass,
  Flame,
  Gem,
  KeyRound,
  Map as MapIcon,
  Play,
  Radar,
  RefreshCw,
  RotateCcw,
  Shield,
  Sparkles,
  Star,
  Timer,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { mazeAudio } from './game/audio';
import { buildHudSnapshot, createMazeGameState, stepMazeSimulation } from './game/engine';
import { createCamera2D, renderMazeScene } from './game/renderer';
import { loadMazeRecords, MazeRecords, saveFloorClearRecord } from './game/storage';
import { MAZE_SIZES, MAZE_THEMES, SIZE_ORDER, THEME_ORDER } from './game/themes';
import { HudSnapshot, MazeGameState, MazeMode, MazeSizeId, MazeThemeId } from './game/types';

function formatClock(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = Math.floor(s % 60);
  const tenths = Math.floor((s * 10) % 10);
  return `${mins}:${String(rem).padStart(2, '0')}.${tenths}`;
}

export default function App() {
  const [mode, setMode] = useState<MazeMode>('torchlight');
  const [sizeId, setSizeId] = useState<MazeSizeId>('medium');
  const [themeId, setThemeId] = useState<MazeThemeId>('amber');
  const [muted, setMuted] = useState(false);
  const [showMinimap, setShowMinimap] = useState(true);
  const [records, setRecords] = useState<MazeRecords>(() => loadMazeRecords());
  const [newBestBanner, setNewBestBanner] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const stateRef = useRef<MazeGameState>(
    createMazeGameState({ sizeId: 'medium', mode: 'torchlight', themeId: 'amber', floor: 1 }),
  );
  const camRef = useRef(createCamera2D());

  const [hud, setHud] = useState<HudSnapshot>(() => buildHudSnapshot(stateRef.current));

  const keysHeldRef = useRef<Set<string>>(new Set());
  const queuedDashRef = useRef(false);
  const queuedSonarRef = useRef(false);
  const showMinimapRef = useRef(showMinimap);
  showMinimapRef.current = showMinimap;

  const pointerJoystickRef = useRef<{
    active: boolean;
    pointerId: number | null;
    ox: number;
    oy: number;
    cx: number;
    cy: number;
  }>({ active: false, pointerId: null, ox: 0, oy: 0, cx: 0, cy: 0 });

  const handledEndRef = useRef(false);

  const startMaze = useCallback(
    (opts: {
      nextMode?: MazeMode;
      nextSize?: MazeSizeId;
      nextTheme?: MazeThemeId;
      floor?: number;
      totalScore?: number;
    }) => {
      const m = opts.nextMode ?? mode;
      const sz = opts.nextSize ?? sizeId;
      const th = opts.nextTheme ?? themeId;
      const fl = opts.floor ?? 1;
      const sc = opts.totalScore ?? 0;

      setMode(m);
      setSizeId(sz);
      setThemeId(th);
      setNewBestBanner(false);
      handledEndRef.current = false;

      const fresh = createMazeGameState({
        mode: m,
        sizeId: sz,
        themeId: th,
        floor: fl,
        totalScore: sc,
      });
      stateRef.current = fresh;
      camRef.current = createCamera2D();
      setHud(buildHudSnapshot(fresh));
    },
    [mode, sizeId, themeId],
  );

  const handleNextFloor = useCallback(() => {
    const cur = stateRef.current;
    startMaze({
      nextMode: cur.mode,
      nextSize: cur.sizeId,
      nextTheme: cur.themeId,
      floor: cur.floor + 1,
      totalScore: cur.totalScore,
    });
  }, [startMaze]);

  const handleRestartFloor = useCallback(() => {
    const cur = stateRef.current;
    startMaze({
      nextMode: cur.mode,
      nextSize: cur.sizeId,
      nextTheme: cur.themeId,
      floor: cur.floor,
      totalScore: cur.status === 'won' ? Math.max(0, cur.totalScore - cur.floorScore) : cur.totalScore,
    });
  }, [startMaze]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      mazeAudio.muted = next;
      return next;
    });
  }, []);

  const handleSwitchTheme = useCallback((nextTheme: MazeThemeId) => {
    setThemeId(nextTheme);
    stateRef.current.themeId = nextTheme;
    // Update warp pad colors dynamically when switching themes live!
    const t = MAZE_THEMES[nextTheme];
    for (const w of stateRef.current.warps) {
      w.color = w.pairId % 2 === 0 ? t.warpA : t.warpB;
    }
    setHud(buildHudSnapshot(stateRef.current));
  }, []);

  // Keyboard Listeners (WASD / Arrows + Space/Shift Dash + H Sonar + M Minimap + R Restart)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      if (
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space'
      ) {
        e.preventDefault();
      }

      if (!e.repeat) {
        if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
          queuedDashRef.current = true;
        } else if (code === 'KeyH') {
          queuedSonarRef.current = true;
        } else if (code === 'KeyM') {
          setShowMinimap((v) => !v);
        } else if (code === 'KeyR') {
          handleRestartFloor();
        } else if (code === 'Enter' && stateRef.current.status === 'won') {
          handleNextFloor();
        }
      }
      keysHeldRef.current.add(code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
    };

    const onBlur = () => {
      keysHeldRef.current.clear();
      pointerJoystickRef.current.active = false;
      pointerJoystickRef.current.pointerId = null;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [handleNextFloor, handleRestartFloor]);

  // Main 60+ FPS Canvas Simulation & Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cssW = container.clientWidth || 900;
    let cssH = container.clientHeight || 600;
    const syncCanvasSize = () => {
      cssW = Math.max(240, container.clientWidth);
      cssH = Math.max(240, container.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    syncCanvasSize();
    const ro = new ResizeObserver(syncCanvasSize);
    ro.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let lastHudSync = 0;

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const st = stateRef.current;
      const keys = keysHeldRef.current;

      // Aggregate Keyboard + Pointer Virtual Joystick Input
      let ix = 0;
      let iy = 0;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) iy -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) iy += 1;

      const joy = pointerJoystickRef.current;
      if (joy.active && ix === 0 && iy === 0) {
        const dx = joy.cx - joy.ox;
        const dy = joy.cy - joy.oy;
        const d = Math.hypot(dx, dy);
        if (d > 8) {
          const norm = Math.min(1, d / 44);
          ix = (dx / d) * norm;
          iy = (dy / d) * norm;
        }
      }

      const soundEvents = stepMazeSimulation(
        st,
        {
          x: ix,
          y: iy,
          dashPressed: queuedDashRef.current,
          sonarPressed: queuedSonarRef.current,
        },
        dt,
      );
      queuedDashRef.current = false;
      queuedSonarRef.current = false;

      if (soundEvents.length > 0) {
        mazeAudio.playEvents(soundEvents);
      }

      // Persist record on first win frame
      if (st.status === 'won' && !handledEndRef.current) {
        handledEndRef.current = true;
        const saved = saveFloorClearRecord({
          mode: st.mode,
          sizeId: st.sizeId,
          floor: st.floor,
          elapsedSec: st.elapsedSec,
          totalScore: st.totalScore,
        });
        setRecords(saved.records);
        setNewBestBanner(saved.isNewBestTime);
        setHud(buildHudSnapshot(st));
      } else if (st.status === 'lost' && !handledEndRef.current) {
        handledEndRef.current = true;
        setHud(buildHudSnapshot(st));
      }

      renderMazeScene({
        ctx,
        width: cssW,
        height: cssH,
        state: st,
        cam: camRef.current,
        dt,
        showMinimap: showMinimapRef.current,
        pointerJoystick: joy,
      });

      if (now - lastHudSync > 85) {
        lastHudSync = now;
        setHud(buildHudSnapshot(st));
      }
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  // Touch & Mouse Drag Virtual Joystick directly on canvas (works smoothly on mobile & desktop!)
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (stateRef.current.status !== 'playing') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerJoystickRef.current = {
      active: true,
      pointerId: e.pointerId,
      ox: x,
      oy: y,
      cx: x,
      cy: y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const joy = pointerJoystickRef.current;
    if (!joy.active || joy.pointerId !== e.pointerId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    joy.cx = e.clientX - rect.left;
    joy.cy = e.clientY - rect.top;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const joy = pointerJoystickRef.current;
    if (joy.pointerId === e.pointerId) {
      joy.active = false;
      joy.pointerId = null;
    }
  };

  const activeTheme = MAZE_THEMES[themeId];
  const bestTimeKey = `${mode}:${sizeId}`;
  const bestTimeVal = records.bestTimes[bestTimeKey];

  return (
    <div
      className="maze-shell"
      style={{ '--maze-accent': activeTheme.accentHex } as React.CSSProperties}
    >
      {/* Sleek Single-Row Top HUD Bar */}
      <header className="maze-topbar">
        <div className="topbar-left">
          <div className="brand-badge">
            <Compass size={16} />
          </div>
          <div className="brand-copy">
            <span className="brand-title">LUMINA MAZE</span>
            <span className="brand-sub">FLOOR {hud.floor}</span>
          </div>

          <div className="pill-group" role="group" aria-label="Game mode">
            <button
              type="button"
              className={mode === 'torchlight' ? 'is-active' : ''}
              onClick={() => startMaze({ nextMode: 'torchlight', floor: 1, totalScore: 0 })}
              title="Explore with dynamic torchlight & fog of war"
            >
              <Flame size={13} />
              <span>Torch</span>
            </button>
            <button
              type="button"
              className={mode === 'classic' ? 'is-active' : ''}
              onClick={() => startMaze({ nextMode: 'classic', floor: 1, totalScore: 0 })}
              title="Full maze visible — classic speedrun"
            >
              <Compass size={13} />
              <span>Classic</span>
            </button>
            <button
              type="button"
              className={mode === 'rush' ? 'is-active' : ''}
              onClick={() => startMaze({ nextMode: 'rush', floor: 1, totalScore: 0 })}
              title="Beat the countdown & collect +6s time shards"
            >
              <Timer size={13} />
              <span>Rush</span>
            </button>
          </div>

          <div className="pill-group size-pills" role="group" aria-label="Maze size">
            {SIZE_ORDER.map((id) => (
              <button
                key={id}
                type="button"
                className={sizeId === id ? 'is-active' : ''}
                onClick={() => startMaze({ nextSize: id, floor: 1, totalScore: 0 })}
              >
                {MAZE_SIZES[id].label}
              </button>
            ))}
          </div>
        </div>

        {/* Live Telemetry Chips */}
        <div className="topbar-stats">
          <div
            className={`stat-chip ${hud.exitUnlocked ? 'is-unlocked' : ''}`}
            title="Collect golden keys to unlock the exit portal"
          >
            <KeyRound size={13} />
            <span>
              {hud.keysCollected}/{hud.keysTotal}
            </span>
          </div>

          <div className="stat-chip chip-gem" title="Bonus Energy Gems">
            <Gem size={13} />
            <span>
              {hud.gemsCollected}/{hud.gemsTotal}
            </span>
          </div>

          <div
            className={`stat-chip chip-time ${mode === 'rush' && hud.timeLeftSec < 12 ? 'is-danger' : ''}`}
            title={mode === 'rush' ? 'Time remaining' : `Par time: ${formatClock(hud.parTimeSec)}`}
          >
            <Timer size={13} />
            <span>{formatClock(mode === 'rush' ? hud.timeLeftSec : hud.elapsedSec)}</span>
          </div>

          <div className="stat-chip chip-shields" title="Shield charges against Sentinel Drones">
            {Array.from({ length: hud.maxShields }).map((_, idx) => (
              <Shield
                key={idx}
                size={13}
                className={idx < hud.shields ? 'shield-on' : 'shield-off'}
              />
            ))}
          </div>
        </div>

        {/* Right Controls: Theme Swatches + Utility Actions */}
        <div className="topbar-right">
          <div className="theme-swatches" role="group" aria-label="Visual Theme">
            {THEME_ORDER.map((tid) => (
              <button
                key={tid}
                type="button"
                className={`theme-dot ${themeId === tid ? 'is-active' : ''}`}
                style={{ backgroundColor: MAZE_THEMES[tid].accentHex }}
                title={MAZE_THEMES[tid].name}
                onClick={() => handleSwitchTheme(tid)}
              />
            ))}
          </div>

          <button
            type="button"
            className={`icon-btn ${showMinimap ? 'is-on' : ''}`}
            onClick={() => setShowMinimap((v) => !v)}
            title="Toggle Minimap (M)"
          >
            <MapIcon size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={handleRestartFloor}
            title="New Maze on Current Floor (R)"
          >
            <RefreshCw size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={handleToggleMute}
            title={muted ? 'Unmute audio' : 'Mute audio'}
          >
            {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>
        </div>
      </header>

      {/* Full-Viewport 2D Maze Stage */}
      <main className="maze-stage" ref={containerRef}>
        <canvas
          ref={canvasRef}
          className="maze-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        />

        {/* Floating Objective Hint Pill */}
        <div className="objective-banner">
          <span className={`obj-dot ${hud.exitUnlocked ? 'is-open' : ''}`} />
          {hud.exitUnlocked ? (
            <span>Portal Unlocked — Reach the glowing cyan exit!</span>
          ) : (
            <span>
              Find {hud.keysTotal - hud.keysCollected} golden{' '}
              {hud.keysTotal - hud.keysCollected === 1 ? 'key' : 'keys'} to unlock the exit
            </span>
          )}
          {mode === 'torchlight' && (
            <span className="obj-explored">{hud.exploredPct}% mapped</span>
          )}
        </div>

        {/* Bottom-Left Compact Ability & Controls Bar */}
        <div className="bottom-controls-dock">
          <button
            type="button"
            className={`ability-btn ${hud.dashReadyPct >= 1 ? 'is-ready' : ''}`}
            onClick={() => {
              queuedDashRef.current = true;
            }}
            title="Phase Dash through danger (Space / Shift)"
          >
            <span
              className="ability-fill"
              style={{ width: `${Math.round(hud.dashReadyPct * 100)}%` }}
            />
            <Zap size={14} />
            <span>Dash</span>
            <kbd>Space</kbd>
          </button>

          <button
            type="button"
            className={`ability-btn btn-sonar ${hud.sonarReadyPct >= 1 ? 'is-ready' : ''}`}
            onClick={() => {
              queuedSonarRef.current = true;
            }}
            title="Emit Sonar Pulse along shortest path to next Key or Exit (H)"
          >
            <span
              className="ability-fill"
              style={{ width: `${Math.round(hud.sonarReadyPct * 100)}%` }}
            />
            <Radar size={14} />
            <span>Sonar</span>
            <kbd>H</kbd>
          </button>

          <div className="controls-hint-chip">
            <kbd>WASD</kbd>/<kbd>Arrows</kbd> or <strong>Drag</strong> to move
          </div>
        </div>

        {/* Victory / Defeat Result Modal */}
        {hud.status !== 'playing' && (
          <div className="result-backdrop">
            <div className="result-card">
              <div className={`result-badge ${hud.status === 'won' ? 'is-win' : 'is-loss'}`}>
                {hud.status === 'won' ? <Trophy size={26} /> : <RotateCcw size={26} />}
              </div>

              <h2>{hud.status === 'won' ? `Floor ${hud.floor} Cleared!` : 'Labyrinth Claimed You'}</h2>
              <p className="result-subtitle">
                {hud.status === 'won'
                  ? newBestBanner
                    ? 'New Personal Best Time on this configuration!'
                    : `${MAZE_SIZES[sizeId].label} ${mode.toUpperCase()} · Total Score ${hud.totalScore.toLocaleString()}`
                  : mode === 'rush' && hud.timeLeftSec <= 0
                    ? 'Time ran out before reaching the exit portal.'
                    : 'Your shields were depleted by patrolling Sentinels.'}
              </p>

              {hud.status === 'won' && (
                <div className="stars-row" aria-label={`${hud.starsEarned} of 3 stars`}>
                  {[1, 2, 3].map((n) => (
                    <Star
                      key={n}
                      size={28}
                      className={n <= hud.starsEarned ? 'star-lit' : 'star-dim'}
                      fill={n <= hud.starsEarned ? 'currentColor' : 'none'}
                    />
                  ))}
                </div>
              )}

              <div className="result-metrics">
                <div className="metric-box">
                  <span className="metric-label">Time</span>
                  <strong>{formatClock(hud.elapsedSec)}</strong>
                </div>
                <div className="metric-box">
                  <span className="metric-label">Gems</span>
                  <strong>
                    {hud.gemsCollected}/{hud.gemsTotal}
                  </strong>
                </div>
                <div className="metric-box">
                  <span className="metric-label">Best Time</span>
                  <strong>{bestTimeVal !== undefined ? formatClock(bestTimeVal) : '--'}</strong>
                </div>
                <div className="metric-box">
                  <span className="metric-label">Score</span>
                  <strong>{hud.totalScore.toLocaleString()}</strong>
                </div>
              </div>

              <div className="result-actions">
                {hud.status === 'won' ? (
                  <button type="button" className="primary-cta" onClick={handleNextFloor}>
                    <Play size={16} />
                    <span>Descend to Floor {hud.floor + 1}</span>
                  </button>
                ) : (
                  <button type="button" className="primary-cta" onClick={handleRestartFloor}>
                    <RefreshCw size={16} />
                    <span>Retry Floor {hud.floor}</span>
                  </button>
                )}

                <button
                  type="button"
                  className="secondary-cta"
                  onClick={() => startMaze({ floor: 1, totalScore: 0 })}
                >
                  <Sparkles size={15} />
                  <span>Fresh Run (Floor 1)</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
