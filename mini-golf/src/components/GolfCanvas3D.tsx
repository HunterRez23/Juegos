import React, { useCallback, useEffect, useRef } from 'react';
import { AiPuttPlan, computeAiPutt } from '../game/ai';
import { golfAudio } from '../game/audio';
import {
  computeGolfAimPreview,
  isBallRolling,
  sampleDeck,
  stepGolfPhysics,
  strikeGolfBall,
} from '../game/physics';
import { getHoleScoreCallout } from '../game/progression';
import { MiniGolfScene3D } from '../game/scene3d';
import {
  BallSkinDef,
  CameraViewMode,
  HoleDef,
  MatchState,
  OnlineRole,
  TrailStyleDef,
} from '../game/types';

export interface RemotePuttCmd {
  angle: number;
  power: number;
  ballX: number;
  ballZ: number;
}

interface GolfCanvas3DProps {
  hole: HoleDef;
  match: MatchState;
  matchRef: React.MutableRefObject<MatchState>;
  playerSkin: BallSkinDef;
  trailStyle: TrailStyleDef;
  cameraMode: CameraViewMode;
  onlineRole: OnlineRole | null;
  remoteAimRef: React.MutableRefObject<{ angle: number; power: number } | null>;
  remotePuttRef: React.MutableRefObject<RemotePuttCmd | null>;
  onSendAim: (angle: number, power: number) => void;
  onSendPutt: (cmd: RemotePuttCmd) => void;
  onMatchUpdate: (updater: (prev: MatchState) => MatchState) => void;
  onEarnCoins: (coins: number, isHoleInOne: boolean) => void;
}

const MAX_STROKES_PER_HOLE = 10;

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export const GolfCanvas3D: React.FC<GolfCanvas3DProps> = ({
  hole,
  match,
  matchRef,
  playerSkin,
  trailStyle,
  cameraMode,
  onlineRole,
  remoteAimRef,
  remotePuttRef,
  onSendAim,
  onSendPutt,
  onMatchUpdate,
  onEarnCoins,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<MiniGolfScene3D | null>(null);

  const holeRef = useRef(hole);
  holeRef.current = hole;
  const skinRef = useRef(playerSkin);
  skinRef.current = playerSkin;
  const trailRef = useRef(trailStyle);
  trailRef.current = trailStyle;
  const camModeRef = useRef(cameraMode);
  camModeRef.current = cameraMode;
  const onlineRoleRef = useRef(onlineRole);
  onlineRoleRef.current = onlineRole;
  const onSendAimRef = useRef(onSendAim);
  onSendAimRef.current = onSendAim;
  const onSendPuttRef = useRef(onSendPutt);
  onSendPuttRef.current = onSendPutt;

  // Aim & putt animation refs (zero React re-renders during smooth aiming!)
  const aimAngleRef = useRef(-Math.PI / 2);
  const pullPowerRef = useRef(0);
  const swingAnimRef = useRef<{
    angle: number;
    power: number;
    progress: number;
    hasStruck: boolean;
  } | null>(null);

  // Slingshot drag & camera orbit pointer states
  const isSlingshotRef = useRef(false);
  const slingshotAnchorRef = useRef<{ x: number; y: number } | null>(null);
  const isOrbitingRef = useRef(false);
  const orbitLastRef = useRef<{ x: number; y: number } | null>(null);
  const keysHeldRef = useRef<Set<string>>(new Set());
  const spaceChargingRef = useRef(false);
  const spaceDirRef = useRef(1);

  // AI turn state
  const aiPlanRef = useRef<AiPuttPlan | null>(null);
  const aiTimerRef = useRef(0);

  // Direct DOM refs for right-side PUTT power slider
  const powerBarRef = useRef<HTMLDivElement | null>(null);
  const powerDraggingRef = useRef(false);
  const powerFillRef = useRef<HTMLDivElement | null>(null);
  const powerKnobRef = useRef<HTMLDivElement | null>(null);
  const powerPctRef = useRef<HTMLSpanElement | null>(null);

  const setPowerUi = useCallback((p01: number) => {
    const pct = Math.max(0, Math.min(100, Math.round(p01 * 100)));
    if (powerFillRef.current) powerFillRef.current.style.height = `${pct}%`;
    if (powerKnobRef.current) powerKnobRef.current.style.bottom = `${pct}%`;
    if (powerPctRef.current) powerPctRef.current.textContent = `${pct}%`;
  }, []);

  const isLocalTurn = useCallback((m: MatchState): boolean => {
    const active = m.players[m.activePlayerIndex];
    if (!active || active.isAi) return false;
    if (m.mode === 'online') {
      return onlineRoleRef.current !== null && m.activePlayerIndex === onlineRoleRef.current - 1;
    }
    return true;
  }, []);

  // Load new 3D hole diorama whenever worldId or holeIndex changes
  useEffect(() => {
    const s3d = sceneRef.current;
    if (s3d) {
      s3d.loadHole(hole);
    }
    const initAim = Math.atan2(hole.cup.z - hole.tee.z, hole.cup.x - hole.tee.x);
    aimAngleRef.current = initAim;
    pullPowerRef.current = 0;
    swingAnimRef.current = null;
    aiPlanRef.current = null;
    aiTimerRef.current = 0;
    setPowerUi(0);
  }, [hole, setPowerUi]);

  // Align camera smoothly behind active player's ball when turn switches
  useEffect(() => {
    const active = match.players[match.activePlayerIndex];
    if (!active || !sceneRef.current) return;
    const toCup = Math.atan2(
      hole.cup.z - active.ball.z,
      hole.cup.x - active.ball.x,
    );
    aimAngleRef.current = toCup;
    sceneRef.current.camYaw = normalizeAngle(toCup + Math.PI);
    pullPowerRef.current = 0;
    setPowerUi(0);
  }, [match.activePlayerIndex, hole.cup.x, hole.cup.z, match.holeIndex, setPowerUi]);

  const firePutt = useCallback(
    (angle: number, power: number, fromRemote = false) => {
      if (swingAnimRef.current) return;
      const m = matchRef.current;
      if (m.phase !== 'aiming' && m.phase !== 'aiThinking') return;

      const clamped = Math.max(0.06, Math.min(1, power));
      aimAngleRef.current = angle;
      isSlingshotRef.current = false;

      if (m.mode === 'online' && !fromRemote && isLocalTurn(m)) {
        const active = m.players[m.activePlayerIndex];
        if (active) {
          onSendPuttRef.current({
            angle,
            power: clamped,
            ballX: active.ball.x,
            ballZ: active.ball.z,
          });
        }
      }

      swingAnimRef.current = {
        angle,
        power: clamped,
        progress: 0,
        hasStruck: false,
      };
    },
    [isLocalTurn, matchRef],
  );

  // Trigger AI planning cleanly on AI's turn
  useEffect(() => {
    const active = match.players[match.activePlayerIndex];
    if (match.phase === 'aiming' && active && active.isAi) {
      aiTimerRef.current = 0;
      aiPlanRef.current = computeAiPutt(
        holeRef.current,
        active.ball,
        match.aiDifficulty,
        performance.now() / 1000,
      );
      onMatchUpdate((prev) => ({
        ...prev,
        phase: 'aiThinking',
        statusText: `${active.name} is reading the green...`,
        statusTone: 'neutral',
      }));
    }
  }, [match.phase, match.activePlayerIndex, match.aiDifficulty, match.players, onMatchUpdate]);

  // Keyboard aim, orbit, and Spacebar charge-putt
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      keysHeldRef.current.add(e.code);

      if (e.code === 'Escape') {
        isSlingshotRef.current = false;
        spaceChargingRef.current = false;
        pullPowerRef.current = 0;
        setPowerUi(0);
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        const m = matchRef.current;
        if (!e.repeat && m.phase === 'aiming' && isLocalTurn(m) && !swingAnimRef.current) {
          golfAudio.unlock();
          spaceChargingRef.current = true;
          spaceDirRef.current = 1;
          pullPowerRef.current = 0.08;
          setPowerUi(0.08);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
      if (e.code === 'Space' && spaceChargingRef.current) {
        spaceChargingRef.current = false;
        const pwr = pullPowerRef.current;
        if (pwr >= 0.06 && matchRef.current.phase === 'aiming') {
          firePutt(aimAngleRef.current, pwr);
        } else {
          pullPowerRef.current = 0;
          setPowerUi(0);
        }
      }
    };

    const onBlur = () => {
      keysHeldRef.current.clear();
      isSlingshotRef.current = false;
      isOrbitingRef.current = false;
      spaceChargingRef.current = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [firePutt, isLocalTurn, matchRef, setPowerUi]);

  // Main Three.js Simulation & Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const s3d = new MiniGolfScene3D(canvas);
    sceneRef.current = s3d;
    s3d.loadHole(holeRef.current);

    const resize = () => {
      const rect = container.getBoundingClientRect();
      s3d.resize(rect.width, rect.height);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let accum = 0;
    const FIXED_DT = 1 / 60;

    const finishPlayerTurn = () => {
      const m = matchRef.current;
      const curHole = holeRef.current;
      const players = m.players;
      const active = players[m.activePlayerIndex];
      if (!active) return;

      const hitCap = !active.ball.inCup && active.currentStrokes >= MAX_STROKES_PER_HOLE;
      if (active.ball.inCup || hitCap) {
        active.finishedHole = true;
        active.holeStrokes[m.holeIndex] = active.currentStrokes;
        const callout = getHoleScoreCallout(active.currentStrokes, curHole.par);

        if (!active.isAi && m.activePlayerIndex === 0) {
          onEarnCoins(callout.coins, active.currentStrokes === 1);
        }
        if (active.ball.inCup) {
          golfAudio.playCelebration(active.currentStrokes <= curHole.par - 1);
        }

        // Check if EVERY player finished this hole
        const allDone = players.every((p) => p.finishedHole);
        if (allDone) {
          const isFinalHole = m.holeIndex >= 8;
          onMatchUpdate((prev) => ({
            ...prev,
            phase: isFinalHole ? 'courseComplete' : 'holeComplete',
            lastCallout: hitCap ? 'STROKE LIMIT (+10)' : callout.label,
            statusText: isFinalHole
              ? `Course Complete! Final Scorecard Ready`
              : `${active.name}: ${hitCap ? 'Max 10 Strokes' : callout.label} (${active.currentStrokes})`,
            statusTone: callout.tone,
          }));
          return;
        }
      }

      // Advance to next unfinished player (furthest from cup OR round-robin cleanly!)
      let nextIdx = m.activePlayerIndex;
      for (let step = 1; step <= players.length; step += 1) {
        const cand = (m.activePlayerIndex + step) % players.length;
        if (!players[cand].finishedHole) {
          nextIdx = cand;
          break;
        }
      }
      const nextPlayer = players[nextIdx];
      onMatchUpdate((prev) => ({
        ...prev,
        activePlayerIndex: nextIdx,
        phase: 'aiming',
        lastCallout: active.ball.inCup
          ? getHoleScoreCallout(active.currentStrokes, curHole.par).label
          : null,
        statusText: `${nextPlayer.name}'s turn · Stroke #${nextPlayer.currentStrokes + 1} (Par ${curHole.par})`,
        statusTone: active.ball.inCup ? 'good' : 'neutral',
      }));
    };

    const frame = (now: number) => {
      const rawDt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const timeSec = now / 1000;
      const m = matchRef.current;
      const curHole = holeRef.current;
      const active = m.players[m.activePlayerIndex];
      const localTurnNow = isLocalTurn(m);

      // 1. Online 1v1 Live Aim & Remote Putt Consumption
      if (m.mode === 'online' && m.phase === 'aiming' && !swingAnimRef.current) {
        if (localTurnNow) {
          onSendAimRef.current(aimAngleRef.current, pullPowerRef.current);
        } else {
          if (remoteAimRef.current) {
            aimAngleRef.current = remoteAimRef.current.angle;
            pullPowerRef.current = remoteAimRef.current.power;
            setPowerUi(remoteAimRef.current.power);
          }
          if (remotePuttRef.current && active) {
            const cmd = remotePuttRef.current;
            remotePuttRef.current = null;
            remoteAimRef.current = null;
            const d = sampleDeck(curHole, cmd.ballX, cmd.ballZ);
            active.ball.x = cmd.ballX;
            active.ball.z = cmd.ballZ;
            active.ball.y = d.onDeck ? d.y : active.ball.y;
            firePutt(cmd.angle, cmd.power, true);
          }
        }
      }

      // 2. Smooth Keyboard Aim & Camera Orbit
      const keys = keysHeldRef.current;
      if (keys.has('KeyQ')) s3d.camYaw -= rawDt * 1.9;
      if (keys.has('KeyE')) s3d.camYaw += rawDt * 1.9;
      if (m.phase === 'aiming' && localTurnNow && !swingAnimRef.current) {
        const fine = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 0.45 : 1.55;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) {
          aimAngleRef.current = normalizeAngle(aimAngleRef.current - rawDt * fine);
          s3d.camYaw = normalizeAngle(aimAngleRef.current + Math.PI);
        }
        if (keys.has('KeyD') || keys.has('ArrowRight')) {
          aimAngleRef.current = normalizeAngle(aimAngleRef.current + rawDt * fine);
          s3d.camYaw = normalizeAngle(aimAngleRef.current + Math.PI);
        }
      }

      // Spacebar oscillator charge
      if (spaceChargingRef.current && m.phase === 'aiming' && !swingAnimRef.current) {
        pullPowerRef.current += spaceDirRef.current * rawDt * 1.05;
        if (pullPowerRef.current >= 1) {
          pullPowerRef.current = 1;
          spaceDirRef.current = -1;
        } else if (pullPowerRef.current <= 0.08) {
          pullPowerRef.current = 0.08;
          spaceDirRef.current = 1;
        }
        setPowerUi(pullPowerRef.current);
      }

      // 3. AI smooth turn animation
      if (m.phase === 'aiThinking' && aiPlanRef.current && !swingAnimRef.current) {
        const plan = aiPlanRef.current;
        aiTimerRef.current += rawDt;
        const diff = normalizeAngle(plan.angle - aimAngleRef.current);
        aimAngleRef.current = normalizeAngle(aimAngleRef.current + diff * Math.min(1, rawDt * 7));
        s3d.camYaw = normalizeAngle(aimAngleRef.current + Math.PI);

        if (aiTimerRef.current > 0.55) {
          const p = Math.min(1, (aiTimerRef.current - 0.55) / 0.42);
          pullPowerRef.current = plan.power * p;
          setPowerUi(pullPowerRef.current);
        }
        if (aiTimerRef.current >= 1.05) {
          const toShoot = plan;
          aiPlanRef.current = null;
          firePutt(toShoot.angle, toShoot.power, false);
        }
      }

      // 4. Putter Swing Forward Animation -> Strike Ball!
      let putterSwing = 0;
      const swing = swingAnimRef.current;
      if (swing && active) {
        swing.progress = Math.min(1, swing.progress + rawDt / 0.12);
        putterSwing = swing.progress * swing.progress;
        if (!swing.hasStruck && swing.progress >= 0.72) {
          swing.hasStruck = true;
          const ev = strikeGolfBall(active.ball, swing.angle, swing.power);
          golfAudio.playEvents([ev]);
          active.currentStrokes += 1;
          pullPowerRef.current = 0;
          setPowerUi(0);
          onMatchUpdate((prev) => ({
            ...prev,
            phase: 'rolling',
            lastCallout: null,
            statusText: `${active.name} · Stroke #${active.currentStrokes}`,
            statusTone: 'neutral',
          }));
        }
        if (swing.progress >= 1) {
          swingAnimRef.current = null;
        }
      }

      // 5. Fixed-Timestep 720 Hz Golf Ball Physics
      if (m.phase === 'rolling' && active) {
        accum += rawDt;
        let steps = 0;
        let waterPenaltyApplied = false;
        while (accum >= FIXED_DT && steps < 4) {
          const evs = stepGolfPhysics(curHole, active.ball, FIXED_DT, timeSec);
          if (evs.length > 0) {
            golfAudio.playEvents(evs);
            s3d.spawnEventVfx(evs);
            if (evs.some((e) => e.type === 'water') && !waterPenaltyApplied) {
              waterPenaltyApplied = true;
              active.currentStrokes += 1;
              onMatchUpdate((prev) => ({
                ...prev,
                statusText: 'Water Hazard! +1 Penalty Stroke — resetting ball...',
                statusTone: 'warn',
              }));
            }
          }
          accum -= FIXED_DT;
          steps += 1;
        }

        if (!isBallRolling(active.ball)) {
          finishPlayerTurn();
        }
      } else {
        accum = 0;
      }

      // 6. Live 1-Bounce Dotted Aim Guide & 3D Render
      const showAim =
        (m.phase === 'aiming' || m.phase === 'aiThinking' || swingAnimRef.current !== null) &&
        Boolean(active) &&
        !active.ball.inCup;

      const aimPoints =
        showAim && active
          ? computeGolfAimPreview(
              curHole,
              active.ball,
              aimAngleRef.current,
              Math.max(0.18, pullPowerRef.current),
            )
          : [];

      s3d.renderFrame({
        hole: curHole,
        players: m.players,
        activePlayerIndex: m.activePlayerIndex,
        playerSkin: skinRef.current,
        trailStyle: trailRef.current,
        cameraMode: camModeRef.current,
        showAim,
        aimAngle: aimAngleRef.current,
        pullPower: pullPowerRef.current,
        putterSwing,
        aimPoints,
        isRolling: m.phase === 'rolling',
        dt: rawDt,
        timeSec,
      });

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      s3d.dispose();
      sceneRef.current = null;
    };
  }, [
    firePutt,
    isLocalTurn,
    matchRef,
    onEarnCoins,
    onMatchUpdate,
    remoteAimRef,
    remotePuttRef,
    setPowerUi,
  ]);

  // Canvas Pointer Controls:
  // - Right-Click Drag: Orbit 360° camera freely!
  // - Left-Click / Touch Drag-Back: Intuitive Slingshot Aim + Power (release to putt, pull back to start to cancel!)
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    golfAudio.unlock();
    e.currentTarget.setPointerCapture(e.pointerId);

    if (e.button === 2) {
      isOrbitingRef.current = true;
      orbitLastRef.current = { x: e.clientX, y: e.clientY };
      return;
    }

    const m = matchRef.current;
    if (m.phase === 'aiming' && isLocalTurn(m) && !swingAnimRef.current) {
      isSlingshotRef.current = true;
      slingshotAnchorRef.current = { x: e.clientX, y: e.clientY };
      pullPowerRef.current = 0;
      setPowerUi(0);
    } else {
      // Allow orbiting with left-drag while watching roll or rival turn!
      isOrbitingRef.current = true;
      orbitLastRef.current = { x: e.clientX, y: e.clientY };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s3d = sceneRef.current;
    if (!s3d) return;

    if (isOrbitingRef.current && orbitLastRef.current) {
      const dx = e.clientX - orbitLastRef.current.x;
      const dy = e.clientY - orbitLastRef.current.y;
      orbitLastRef.current = { x: e.clientX, y: e.clientY };
      s3d.camYaw += dx * 0.0065;
      s3d.camPitch = Math.max(0.24, Math.min(1.28, s3d.camPitch + dy * 0.0048));
      return;
    }

    if (isSlingshotRef.current && slingshotAnchorRef.current) {
      const dx = e.clientX - slingshotAnchorRef.current.x;
      const dy = e.clientY - slingshotAnchorRef.current.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 10) {
        pullPowerRef.current = 0;
        setPowerUi(0);
        return;
      }

      // Convert screen pull-back vector cleanly into camera-aligned XZ world aim angle!
      // Pulling DOWN on screen aims FORWARD along camera look direction (camYaw + PI).
      // Pulling RIGHT on screen aims LEFT!
      const screenPullAngle = Math.atan2(-dy, -dx); // direction opposite pull!
      const forwardYaw =
        camModeRef.current === 'overview'
          ? -Math.PI / 2
          : normalizeAngle(s3d.camYaw + Math.PI);
      // Screen-up (-PI/2) aligns with forwardYaw!
      aimAngleRef.current = normalizeAngle(forwardYaw + (screenPullAngle + Math.PI / 2));

      const pwr = Math.min(1, (dist - 10) / 165);
      pullPowerRef.current = pwr;
      setPowerUi(pwr);
    }
  };

  const handlePointerUp = () => {
    if (isOrbitingRef.current) {
      isOrbitingRef.current = false;
      orbitLastRef.current = null;
    }
    if (isSlingshotRef.current) {
      isSlingshotRef.current = false;
      slingshotAnchorRef.current = null;
      const pwr = pullPowerRef.current;
      if (pwr >= 0.06 && matchRef.current.phase === 'aiming') {
        firePutt(aimAngleRef.current, pwr);
      } else {
        pullPowerRef.current = 0;
        setPowerUi(0);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const s3d = sceneRef.current;
    if (!s3d) return;
    s3d.camDist = Math.max(3.4, Math.min(13.5, s3d.camDist + e.deltaY * 0.005));
  };

  // Vertical PUTT Power Bar drag handlers (optional alternative to slingshot!)
  const updatePowerFromBar = (clientY: number) => {
    const bar = powerBarRef.current;
    if (!bar) return;
    const rect = bar.getBoundingClientRect();
    const ratio = 1 - (clientY - rect.top) / rect.height;
    const clamped = Math.max(0, Math.min(1, ratio));
    pullPowerRef.current = clamped;
    setPowerUi(clamped);
  };

  const canPuttNow = match.phase === 'aiming' && isLocalTurn(match);

  return (
    <div ref={containerRef} className="golf-stage-wrap">
      <canvas
        ref={canvasRef}
        className="golf-canvas"
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
      />

      {/* Sleek Vertical Power Gauge / Pull-to-Putt Slider */}
      <div className={`power-rail-shell ${canPuttNow ? '' : 'is-disabled'}`}>
        <span className="power-kicker">PUTT</span>
        <div
          ref={powerBarRef}
          className="power-track"
          onPointerDown={(e) => {
            if (!canPuttNow) return;
            golfAudio.unlock();
            e.currentTarget.setPointerCapture(e.pointerId);
            powerDraggingRef.current = true;
            updatePowerFromBar(e.clientY);
          }}
          onPointerMove={(e) => {
            if (!powerDraggingRef.current) return;
            updatePowerFromBar(e.clientY);
          }}
          onPointerUp={() => {
            if (!powerDraggingRef.current) return;
            powerDraggingRef.current = false;
            const pwr = pullPowerRef.current;
            if (pwr >= 0.06 && canPuttNow) {
              firePutt(aimAngleRef.current, pwr);
            } else {
              pullPowerRef.current = 0;
              setPowerUi(0);
            }
          }}
        >
          <div ref={powerFillRef} className="power-fill" />
          <div ref={powerKnobRef} className="power-knob" />
        </div>
        <span ref={powerPctRef} className="power-pct mono">
          0%
        </span>
      </div>
    </div>
  );
};
