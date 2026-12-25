import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AiShotPlan, computeAiShot } from '../game/ai';
import { computeAimPrediction } from '../game/aiming';
import { billiardAudio } from '../game/audio';
import { rollBarBrawlTrigger } from '../game/brawl';
import { isLocalPlayerTurn, OnlineTableBridge } from '../game/online';
import { CueSkinDef } from '../game/progression';
import {
  areBallsMoving,
  createEmptyShotTelemetry,
  findNearestValidSpot,
  isValidCueBallPlacement,
  stepPoolPhysics,
  strikeCueBall,
} from '../game/physics';
import { PoolRenderer, VisualFxParticle } from '../game/renderer';
import {
  evaluateTurnOutcome,
  getLegalTargetIds,
  getLowestRemainingBallId,
  isPlayerOnEightBall,
} from '../game/rules';
import {
  BALL_R,
  FOOT_SPOT_X,
  FOOT_SPOT_Y,
  getTableTheme,
  HEAD_STRING_X,
  PLAY_H,
  PLAY_W,
  POCKETS,
  RAIL_FRAME_PAD,
} from '../game/table';
import {
  AimGuideLevel,
  BallState,
  CueSpin,
  PoolMatchState,
  ShotTelemetry,
  TableThemeId,
  Vec2,
} from '../game/types';

interface PoolTableCanvasProps {
  ballsRef: React.MutableRefObject<BallState[]>;
  match: PoolMatchState;
  spin: CueSpin;
  themeId: TableThemeId;
  cueSkin: CueSkinDef;
  aimGuideLevel: AimGuideLevel;
  rackVersion: number;
  aimAngleRef: React.MutableRefObject<number>;
  telemetryRef: React.MutableRefObject<ShotTelemetry>;
  shotLegalTargetsRef: React.MutableRefObject<number[]>;
  shotWasOnEightRef: React.MutableRefObject<boolean>;
  aiPlanRef: React.MutableRefObject<AiShotPlan | null>;
  online: OnlineTableBridge;
  onSyncBallsUi: (balls: BallState[]) => void;
  onMatchUpdate: (updater: (prev: PoolMatchState) => PoolMatchState) => void;
  onResetSpin: () => void;
  onEarnCash: (
    amount: number,
    reason: string,
    stats?: { pots?: number; rackWins?: number; brawlWins?: number },
  ) => void;
}

interface PendingStroke {
  angle: number;
  power: number;
  spin: CueSpin;
  calledPocketOverride?: number | null;
  progress: number; // 0 -> 1 forward acceleration into ball
  startPull: number;
  hasStruck: boolean;
  fadeProgress: number; // 0 -> 1 smooth fade away after strike
}

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export const PoolTableCanvas: React.FC<PoolTableCanvasProps> = ({
  ballsRef,
  match,
  spin,
  themeId,
  cueSkin,
  aimGuideLevel,
  rackVersion,
  aimAngleRef,
  telemetryRef,
  shotLegalTargetsRef,
  shotWasOnEightRef,
  aiPlanRef,
  online,
  onSyncBallsUi,
  onMatchUpdate,
  onResetSpin,
  onEarnCash,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<PoolRenderer | null>(null);
  const transformRef = useRef({ scale: 1, offsetX: 0, offsetY: 0 });

  const matchRef = useRef(match);
  const spinRef = useRef(spin);
  const aimGuideLevelRef = useRef(aimGuideLevel);
  const cueSkinRef = useRef(cueSkin);
  cueSkinRef.current = cueSkin;
  const onlineRef = useRef(online);
  onlineRef.current = online;
  const activeLocalShotSeqRef = useRef<number>(0);

  // Smoothly interpolated visual angle synchronized with shared aimAngleRef
  const visualAngleRef = useRef(aimAngleRef.current);

  // Interaction state:
  // - On the break shot, grab & drag the cue ball directly to position it anywhere behind the head string!
  // - Left-Click & Drag on table rotates aim with velocity-scaled sniper precision & LOCKS on release!
  // - Right-Click & Pull Back on table (or right-side Power Slider or Spacebar) draws & fires with ZERO aim drift!
  const isDraggingBreakCueRef = useRef(false);
  const isAimDraggingRef = useRef(false);
  const aimDragMovedRef = useRef(false);
  const aimPrevPtRef = useRef<Vec2 | null>(null);
  const [hoveringBreakCue, setHoveringBreakCue] = useState(false);

  const isPullingRef = useRef(false);
  const pullAnchorRef = useRef<Vec2 | null>(null);
  const pullPowerRef = useRef(0);
  const shiftHeldRef = useRef(false);
  const spaceChargingRef = useRef(false);
  const spaceDirRef = useRef(1);

  // Smooth two-phase cue strike & follow-through animation + subtle FX particles
  const pendingStrokeRef = useRef<PendingStroke | null>(null);
  const particlesRef = useRef<VisualFxParticle[]>([]);

  // Ball-in-hand live cursor preview
  const bihPreviewRef = useRef<Vec2>({ x: HEAD_STRING_X - 20, y: PLAY_H / 2 });

  // AI animation timer
  const aiTimerRef = useRef(0);

  // Power bar DOM refs (updated directly without triggering React re-renders during drag!)
  const powerFillElRef = useRef<HTMLDivElement | null>(null);
  const powerKnobElRef = useRef<HTMLDivElement | null>(null);
  const powerLabelElRef = useRef<HTMLSpanElement | null>(null);
  const [powerBarInteractive, setPowerBarInteractive] = useState(true);

  const setPowerUi = useCallback((power01: number) => {
    const pct = Math.max(0, Math.min(100, Math.round(power01 * 100)));
    if (powerFillElRef.current) powerFillElRef.current.style.height = `${pct}%`;
    if (powerKnobElRef.current) powerKnobElRef.current.style.top = `${pct}%`;
    if (powerLabelElRef.current) powerLabelElRef.current.textContent = `${pct}%`;
  }, []);

  useEffect(() => {
    matchRef.current = match;
    const humanCanShoot =
      match.phase === 'aiming' &&
      isLocalPlayerTurn(match, onlineRef.current.role);
    setPowerBarInteractive(humanCanShoot);
  }, [match, online.role]);

  useEffect(() => {
    spinRef.current = spin;
  }, [spin]);

  useEffect(() => {
    aimGuideLevelRef.current = aimGuideLevel;
  }, [aimGuideLevel]);

  // Reset cleanly on fresh rack (skip initial mount if switching mid-game from 3D!)
  const prevRackVersionRef = useRef(rackVersion);
  useEffect(() => {
    if (prevRackVersionRef.current === rackVersion) return;
    prevRackVersionRef.current = rackVersion;
    aimAngleRef.current = 0;
    visualAngleRef.current = 0;
    pullPowerRef.current = 0;
    isDraggingBreakCueRef.current = false;
    isAimDraggingRef.current = false;
    isPullingRef.current = false;
    setHoveringBreakCue(false);
    pendingStrokeRef.current = null;
    particlesRef.current = [];
    aiPlanRef.current = null;
    aiTimerRef.current = 0;
    bihPreviewRef.current = { x: HEAD_STRING_X - 20, y: PLAY_H / 2 };
    setPowerUi(0);
  }, [rackVersion, setPowerUi, aimAngleRef, aiPlanRef]);

  useEffect(() => {
    if (rendererRef.current) {
      rendererRef.current.setTheme(getTableTheme(themeId));
    }
  }, [themeId]);

  useEffect(() => {
    if (rendererRef.current) {
      rendererRef.current.setCueSkin(cueSkin);
    }
  }, [cueSkin]);

  const clientToSlate = useCallback((clientX: number, clientY: number): Vec2 | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const { scale, offsetX, offsetY } = transformRef.current;
    if (scale <= 0) return null;
    return {
      x: (clientX - rect.left - offsetX) / scale - RAIL_FRAME_PAD,
      y: (clientY - rect.top - offsetY) / scale - RAIL_FRAME_PAD,
    };
  }, []);

  const spawnChalkPuff = useCallback((x: number, y: number, angle: number, power: number) => {
    const count = 6 + Math.round(power * 6);
    for (let i = 0; i < count; i += 1) {
      const spread = angle + Math.PI + (Math.random() - 0.5) * 1.4;
      const spd = 25 + Math.random() * 85 * power;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(spread) * spd,
        vy: Math.sin(spread) * spd,
        radius: 1.6 + Math.random() * 1.8,
        life: 0.28 + Math.random() * 0.16,
        maxLife: 0.44,
        color: Math.random() < 0.55 ? '#bae6fd' : '#f8fafc',
        kind: 'chalk',
      });
    }
  }, []);

  const spawnImpactRing = useCallback((x: number, y: number, intensity: number) => {
    particlesRef.current.push({
      x,
      y,
      vx: 0,
      vy: 0,
      radius: BALL_R * 0.65,
      life: 0.18 + intensity * 0.1,
      maxLife: 0.28,
      color: '#f8fafc',
      kind: 'ring',
    });
  }, []);

  /**
   * Begins the smooth physical cue forward-stroke animation (~85ms acceleration into cue ball),
   * striking the cue ball on exact tip contact and following through smoothly!
   */
  const beginCueStroke = useCallback(
    (
      angle: number,
      power: number,
      shotSpin: CueSpin,
      calledPocketOverride?: number | null,
      fromRemote = false,
    ) => {
      if (pendingStrokeRef.current) return;
      const clamped = Math.max(0.06, Math.min(1, power));
      aimAngleRef.current = angle;
      visualAngleRef.current = angle;
      isAimDraggingRef.current = false;
      isPullingRef.current = false;

      const m = matchRef.current;
      const onl = onlineRef.current;
      if (m.mode === 'online') {
        if (!fromRemote && isLocalPlayerTurn(m, onl.role)) {
          const cue = ballsRef.current.find((b) => b.id === 0);
          onl.isRemoteShotRef.current = false;
          activeLocalShotSeqRef.current = onl.onSendShot({
            angle,
            power: clamped,
            spin: { ...shotSpin },
            calledPocketId:
              calledPocketOverride !== undefined ? calledPocketOverride : m.calledPocketId,
            cueX: cue ? cue.x : HEAD_STRING_X - 20,
            cueY: cue ? cue.y : PLAY_H / 2,
          });
        } else if (fromRemote) {
          onl.isRemoteShotRef.current = true;
        }
      }

      pendingStrokeRef.current = {
        angle,
        power: clamped,
        spin: { ...shotSpin },
        calledPocketOverride,
        progress: 0,
        startPull: Math.max(clamped, pullPowerRef.current),
        hasStruck: false,
        fadeProgress: 0,
      };
    },
    [aimAngleRef, ballsRef],
  );

  // Keyboard sniper aiming (Q/E, Arrows, Shift fine-aim, Space charge & shoot, Esc cancel)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') shiftHeldRef.current = true;

      const m = matchRef.current;
      const isHumanTurn =
        m.phase === 'aiming' &&
        !isDraggingBreakCueRef.current &&
        !pendingStrokeRef.current &&
        isLocalPlayerTurn(m, onlineRef.current.role);
      if (!isHumanTurn) return;

      if (e.key === 'Escape' && (isPullingRef.current || spaceChargingRef.current)) {
        isPullingRef.current = false;
        spaceChargingRef.current = false;
        pullPowerRef.current = 0;
        setPowerUi(0);
      } else if (e.key === 'q' || e.key === 'Q' || e.key === 'ArrowLeft') {
        e.preventDefault();
        aimAngleRef.current = normalizeAngle(
          aimAngleRef.current - (shiftHeldRef.current ? 0.0018 : 0.009),
        );
      } else if (e.key === 'e' || e.key === 'E' || e.key === 'ArrowRight') {
        e.preventDefault();
        aimAngleRef.current = normalizeAngle(
          aimAngleRef.current + (shiftHeldRef.current ? 0.0018 : 0.009),
        );
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) {
          spaceChargingRef.current = true;
          spaceDirRef.current = 1;
          pullPowerRef.current = 0.08;
          setPowerUi(0.08);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') shiftHeldRef.current = false;
      if (e.code === 'Space' && spaceChargingRef.current) {
        spaceChargingRef.current = false;
        const power = pullPowerRef.current;
        if (power >= 0.06 && matchRef.current.phase === 'aiming') {
          beginCueStroke(aimAngleRef.current, power, spinRef.current);
        } else {
          pullPowerRef.current = 0;
          setPowerUi(0);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [beginCueStroke, setPowerUi]);

  // Trigger AI shot planning when it becomes Player 2's turn in AI mode
  useEffect(() => {
    if (match.mode === 'ai' && match.currentPlayer === 2 && match.phase === 'aiming') {
      aiTimerRef.current = 0;
      const legal = getLegalTargetIds(
        ballsRef.current,
        match.variant,
        2,
        match.groups,
        match.isBreakShot,
      );
      const plan = computeAiShot({
        balls: ballsRef.current,
        variant: match.variant,
        legalTargetIds: legal,
        difficulty: match.aiDifficulty,
        isBreakShot: match.isBreakShot,
        ballInHand: match.ballInHand,
        behindHeadString: match.behindHeadString,
      });
      aiPlanRef.current = plan;
      onMatchUpdate((prev) => ({
        ...prev,
        phase: 'aiThinking',
        statusBanner: `${prev.playerNames[1]} is lining up a shot...`,
        statusTone: 'neutral',
      }));
    }
  }, [
    match.mode,
    match.currentPlayer,
    match.phase,
    match.variant,
    match.groups,
    match.isBreakShot,
    match.aiDifficulty,
    match.ballInHand,
    match.behindHeadString,
    ballsRef,
    onMatchUpdate,
  ]);

  // Main 60-144Hz Simulation & Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!rendererRef.current) {
      rendererRef.current = new PoolRenderer(getTableTheme(themeId));
    }
    rendererRef.current.setCueSkin(cueSkinRef.current);

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let accum = 0;
    const FIXED_DT = 1 / 60;

    const frame = (now: number) => {
      const rawDt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const m = matchRef.current;
      const balls = ballsRef.current;
      const onl = onlineRef.current;
      const localTurnNow = isLocalPlayerTurn(m, onl.role);

      // Online 1v1 Live Sync: stream active shooter's aim & consume incoming remote shots/aim/turnSync!
      if (m.mode === 'online') {
        if (localTurnNow && m.phase === 'aiming' && !pendingStrokeRef.current) {
          onl.onSendAim(aimAngleRef.current, pullPowerRef.current, spinRef.current);
        } else if (!localTurnNow) {
          const rAim = onl.remoteAimRef.current;
          if (rAim && m.phase === 'aiming' && !pendingStrokeRef.current) {
            aimAngleRef.current = rAim.angle;
            pullPowerRef.current = rAim.pullPower;
            setPowerUi(rAim.pullPower);
          }
          const rShot = onl.remoteShotQueueRef.current;
          if (rShot && m.phase === 'aiming' && !pendingStrokeRef.current) {
            onl.remoteShotQueueRef.current = null;
            onl.remoteAimRef.current = null;
            const cue = balls.find((b) => b.id === 0);
            if (cue) {
              cue.x = rShot.cueX;
              cue.y = rShot.cueY;
              cue.pocketed = false;
              cue.dropping = false;
            }
            beginCueStroke(rShot.angle, rShot.power, rShot.spin, rShot.calledPocketId, true);
          }
        }
      }

      // Silky-smooth exponential visual interpolation for cue rotation (zero mouse jitter!)
      const angleDelta = normalizeAngle(aimAngleRef.current - visualAngleRef.current);
      visualAngleRef.current = normalizeAngle(
        visualAngleRef.current + angleDelta * Math.min(1, 1 - Math.exp(-36 * rawDt)),
      );

      // Update FX particles (chalk puffs & collision micro-rings)
      const fx = particlesRef.current;
      for (let i = fx.length - 1; i >= 0; i -= 1) {
        const p = fx[i];
        p.life -= rawDt;
        if (p.life <= 0) {
          fx.splice(i, 1);
          continue;
        }
        p.x += p.vx * rawDt;
        p.y += p.vy * rawDt;
        p.vx *= 0.91;
        p.vy *= 0.91;
      }

      // Spacebar oscillator charge
      if (spaceChargingRef.current && m.phase === 'aiming' && !pendingStrokeRef.current) {
        pullPowerRef.current += spaceDirRef.current * rawDt * 1.1;
        if (pullPowerRef.current >= 1) {
          pullPowerRef.current = 1;
          spaceDirRef.current = -1;
        } else if (pullPowerRef.current <= 0.08) {
          pullPowerRef.current = 0.08;
          spaceDirRef.current = 1;
        }
        setPowerUi(pullPowerRef.current);
      }

      // AI smooth lining-up & backswing sequence
      if (m.phase === 'aiThinking' && aiPlanRef.current && !pendingStrokeRef.current) {
        const plan = aiPlanRef.current;
        const cue = balls.find((b) => b.id === 0);
        if (cue && m.ballInHand && plan.cueBallPlacement) {
          cue.pocketed = false;
          cue.dropping = false;
          cue.x = plan.cueBallPlacement.x;
          cue.y = plan.cueBallPlacement.y;
          onMatchUpdate((prev) => ({ ...prev, ballInHand: false, behindHeadString: false }));
        }

        aiTimerRef.current += rawDt;
        const diff = normalizeAngle(plan.angle - aimAngleRef.current);
        aimAngleRef.current = normalizeAngle(aimAngleRef.current + diff * Math.min(1, rawDt * 7.5));

        if (aiTimerRef.current > 0.65) {
          const strokeT = Math.min(1, (aiTimerRef.current - 0.65) / 0.45);
          // Smooth ease-out cue draw
          const eased = 1 - Math.pow(1 - strokeT, 2);
          pullPowerRef.current = plan.power * eased;
          setPowerUi(pullPowerRef.current);
        }

        if (aiTimerRef.current >= 1.15) {
          const toFire = plan;
          aiPlanRef.current = null;
          beginCueStroke(toFire.angle, toFire.power, toFire.spin, toFire.calledPocketId);
        }
      }

      // Smooth 2-phase physical cue forward stroke + strike + follow-through fade
      let cueStrokeOffsetPx = 0;
      let cueOpacity = 1;
      const stroke = pendingStrokeRef.current;
      if (stroke) {
        if (!stroke.hasStruck) {
          stroke.progress = Math.min(1, stroke.progress + rawDt / 0.085);
          // Accelerate forward quadratically into the cue ball!
          const easeIn = stroke.progress * stroke.progress;
          pullPowerRef.current = stroke.startPull * (1 - easeIn);
          cueStrokeOffsetPx = -7 * easeIn;

          if (stroke.progress >= 1) {
            stroke.hasStruck = true;
            pullPowerRef.current = 0;
            setPowerUi(0);

            const legalTargets = getLegalTargetIds(
              balls,
              m.variant,
              m.currentPlayer,
              m.groups,
              m.isBreakShot,
            );
            const onEight =
              m.variant === '8ball' &&
              isPlayerOnEightBall(balls, m.groups[m.currentPlayer - 1]);
            shotLegalTargetsRef.current = legalTargets;
            shotWasOnEightRef.current = onEight;
            telemetryRef.current = createEmptyShotTelemetry();

            const cueBall = balls.find((b) => b.id === 0);
            if (cueBall) {
              spawnChalkPuff(
                cueBall.x - Math.cos(stroke.angle) * BALL_R,
                cueBall.y - Math.sin(stroke.angle) * BALL_R,
                stroke.angle,
                stroke.power,
              );
            }

            const cueEv = strikeCueBall(balls, stroke.angle, stroke.power, stroke.spin);
            billiardAudio.playEvents([cueEv]);

            onMatchUpdate((prev) => ({
              ...prev,
              phase: 'shooting',
              ballInHand: false,
              behindHeadString: false,
              calledPocketId:
                stroke.calledPocketOverride !== undefined
                  ? stroke.calledPocketOverride
                  : prev.calledPocketId,
              shotCount: prev.shotCount + 1,
            }));
          }
        } else {
          // Gentle 220ms follow-through and fade-out after impact
          stroke.fadeProgress = Math.min(1, stroke.fadeProgress + rawDt / 0.24);
          cueStrokeOffsetPx = -7 - Math.sin(stroke.fadeProgress * Math.PI * 0.5) * 14;
          cueOpacity = Math.max(0, 1 - stroke.fadeProgress);
          if (stroke.fadeProgress >= 1) {
            pendingStrokeRef.current = null;
          }
        }
      }

      // Physics simulation step during active shot
      if (m.phase === 'shooting') {
        accum += rawDt;
        while (accum >= FIXED_DT) {
          const prevFirst = telemetryRef.current.firstContactBallId;
          const soundEvents = stepPoolPhysics(balls, FIXED_DT, telemetryRef.current);
          if (soundEvents.length > 0) {
            billiardAudio.playEvents(soundEvents);
            // Emit subtle impact ring on first crisp contact!
            if (prevFirst === null && telemetryRef.current.firstContactBallId !== null) {
              const hitB = balls.find((b) => b.id === telemetryRef.current.firstContactBallId);
              const ballSound = soundEvents.find((e) => e.type === 'ball');
              if (hitB && ballSound && ballSound.intensity > 0.25) {
                spawnImpactRing(hitB.x, hitB.y, ballSound.intensity);
              }
            }
          }
          accum -= FIXED_DT;
        }

        if (!areBallsMoving(balls)) {
          // Online 1v1 remote watcher: wait cleanly for active shooter's authoritative turnSync snapshot!
          if (m.mode === 'online' && onl.isRemoteShotRef.current) {
            const sync = onl.pendingTurnSyncRef.current;
            if (sync) {
              onl.pendingTurnSyncRef.current = null;
              onl.isRemoteShotRef.current = false;
              onl.onConsumeTurnSync(sync);
            }
          } else {
            const tel = telemetryRef.current;
            const cue = balls.find((b) => b.id === 0)!;

            if (m.mode === 'practice') {
              if (tel.cueBallScratched || cue.pocketed) {
                const spot = findNearestValidSpot(balls, HEAD_STRING_X - 20, PLAY_H / 2, false);
                cue.pocketed = false;
                cue.dropping = false;
                cue.x = spot.x;
                cue.y = spot.y;
                bihPreviewRef.current = { x: spot.x, y: spot.y };
              }
              onSyncBallsUi([...balls]);
              onResetSpin();
              const nextStreak =
                tel.pocketedIds.length > 0 && !tel.cueBallScratched ? m.hotStreak + 1 : 0;
              if (tel.pocketedIds.length > 0 && !tel.cueBallScratched) {
                onEarnCash(
                  tel.pocketedIds.length * 15,
                  `Pocketed #${tel.pocketedIds.join(', #')}`,
                  { pots: tel.pocketedIds.length },
                );
              }
              const brawlSpark = rollBarBrawlTrigger({
                barVibe: m.barVibe,
                isGameOver: false,
                playerWonMatch: false,
                isBreakShot: m.isBreakShot,
                foul: tel.cueBallScratched,
                pocketedCount: tel.pocketedIds.length,
                hotStreak: nextStreak,
                shotCount: m.shotCount,
                lastBrawlShotCount: m.lastBrawlShotCount,
              });
              onMatchUpdate((prev) => ({
                ...prev,
                isBreakShot: false,
                ballInHand: tel.cueBallScratched,
                behindHeadString: false,
                hotStreak: nextStreak,
                phase: brawlSpark ? 'brawling' : 'aiming',
                brawlTrigger: brawlSpark,
                brawlPrePhase: brawlSpark ? 'aiming' : null,
                lastBrawlShotCount: brawlSpark ? prev.shotCount : prev.lastBrawlShotCount,
                statusBanner: brawlSpark
                  ? 'BAR BRAWL! Cutting to 3D first-person!'
                  : tel.cueBallScratched
                  ? 'Scratch — drag cue ball anywhere & let go, or aim & shoot'
                  : tel.pocketedIds.length > 0
                  ? `Pocketed #${tel.pocketedIds.join(', #')} · Keep shooting`
                  : 'Practice Mode · Drag on table to aim, then pull Power or Right-Click to shoot',
                statusTone: brawlSpark
                  ? 'foul'
                  : tel.cueBallScratched
                  ? 'foul'
                  : tel.pocketedIds.length > 0
                  ? 'good'
                  : 'neutral',
              }));
            } else {
              const outcome = evaluateTurnOutcome({
                balls,
                variant: m.variant,
                currentPlayer: m.currentPlayer,
                groups: m.groups,
                isBreakShot: m.isBreakShot,
                calledPocketId: m.calledPocketId,
                legalTargetsAtShotStart: shotLegalTargetsRef.current,
                wasOnEightBallAtStart: shotWasOnEightRef.current,
                telemetry: tel,
                playerNames: m.playerNames,
              });

              for (const respotId of outcome.respottedBalls) {
                const rb = balls.find((b) => b.id === respotId);
                if (rb) {
                  const spot = findNearestValidSpot(balls, FOOT_SPOT_X, FOOT_SPOT_Y, false);
                  rb.pocketed = false;
                  rb.dropping = false;
                  rb.dropProgress = 0;
                  rb.x = spot.x;
                  rb.y = spot.y;
                  rb.vx = 0;
                  rb.vy = 0;
                }
              }

              if (tel.cueBallScratched || cue.pocketed) {
                const spot = findNearestValidSpot(
                  balls,
                  HEAD_STRING_X - 24,
                  PLAY_H / 2,
                  outcome.behindHeadString,
                );
                cue.pocketed = false;
                cue.dropping = false;
                cue.dropProgress = 0;
                cue.x = spot.x;
                cue.y = spot.y;
                cue.vx = 0;
                cue.vy = 0;
                bihPreviewRef.current = { x: spot.x, y: spot.y };
              } else if (outcome.ballInHand) {
                bihPreviewRef.current = { x: cue.x, y: cue.y };
              }

              onSyncBallsUi([...balls]);
              onResetSpin();

              const nextStreak =
                !outcome.foul && tel.pocketedIds.length > 0 && outcome.keepTurn
                  ? m.hotStreak + 1
                  : 0;
              const localPlayerSeat = m.mode === 'online' ? onl.role ?? 1 : 1;
              const wasLocalShooter =
                m.mode === 'online'
                  ? m.currentPlayer === localPlayerSeat
                  : m.mode !== 'ai' || m.currentPlayer === 1;
              if (outcome.winner === localPlayerSeat) {
                const winReward = m.isBreakShot ? 160 : 120;
                onEarnCash(
                  winReward,
                  m.isBreakShot ? 'Golden Break Victory!' : 'Rack Victory!',
                  { pots: tel.pocketedIds.length, rackWins: 1 },
                );
              } else if (wasLocalShooter && !outcome.foul && tel.pocketedIds.length > 0) {
                onEarnCash(
                  tel.pocketedIds.length * 15,
                  `Pocketed #${tel.pocketedIds.join(', #')}`,
                  { pots: tel.pocketedIds.length },
                );
              }
              const brawlSpark =
                m.mode === 'online'
                  ? null
                  : rollBarBrawlTrigger({
                      barVibe: m.barVibe,
                      isGameOver: outcome.winner !== null,
                      playerWonMatch: outcome.winner === 1,
                      isBreakShot: m.isBreakShot,
                      foul: outcome.foul,
                      pocketedCount: tel.pocketedIds.length,
                      hotStreak: nextStreak,
                      shotCount: m.shotCount,
                      lastBrawlShotCount: m.lastBrawlShotCount,
                    });

              const nextMatch: PoolMatchState = {
                ...m,
                currentPlayer: outcome.nextPlayer,
                groups: outcome.assignedGroups,
                isBreakShot: false,
                ballInHand: outcome.winner ? false : outcome.ballInHand,
                behindHeadString: outcome.behindHeadString,
                calledPocketId: null,
                hotStreak: nextStreak,
                phase: brawlSpark ? 'brawling' : outcome.winner ? 'gameOver' : 'aiming',
                brawlTrigger: brawlSpark,
                brawlPrePhase: brawlSpark ? (outcome.winner ? 'gameOver' : 'aiming') : null,
                lastBrawlShotCount: brawlSpark ? m.shotCount : m.lastBrawlShotCount,
                brawlLastResult: outcome.winner && !brawlSpark ? null : m.brawlLastResult,
                winner: outcome.winner,
                winReason: outcome.winReason,
                statusBanner: brawlSpark
                  ? 'BAR BRAWL! Cutting to 3D first-person!'
                  : outcome.headline,
                statusTone: brawlSpark
                  ? 'foul'
                  : outcome.winner
                  ? 'win'
                  : outcome.foul
                  ? 'foul'
                  : outcome.keepTurn
                  ? 'good'
                  : 'neutral',
                p1Wins: m.p1Wins + (outcome.winner === 1 ? 1 : 0),
                p2Wins: m.p2Wins + (outcome.winner === 2 ? 1 : 0),
              };
              onMatchUpdate(() => nextMatch);
              if (m.mode === 'online') {
                onl.onSendTurnSync(activeLocalShotSeqRef.current, balls, nextMatch);
              }
            }
          }
        }
      } else {
        accum = 0;
      }

      const draggingCue = isDraggingBreakCueRef.current;
      const canMoveCueNow =
        (m.isBreakShot || m.ballInHand) &&
        m.phase === 'aiming' &&
        localTurnNow;
      const bihActive = draggingCue && canMoveCueNow;
      const bihBehindLine = m.isBreakShot ? true : m.behindHeadString;
      const bihValid = bihActive
        ? isValidCueBallPlacement(
            balls,
            bihPreviewRef.current.x,
            bihPreviewRef.current.y,
            bihBehindLine,
          )
        : true;

      const breakMoveHint =
        canMoveCueNow && !draggingCue && !pendingStrokeRef.current;

      const showCue =
        (m.phase === 'aiming' || m.phase === 'aiThinking' || pendingStrokeRef.current !== null) &&
        !draggingCue;

      const legalTargets = getLegalTargetIds(
        balls,
        m.variant,
        m.currentPlayer,
        m.groups,
        m.isBreakShot,
      );
      const aimGuide =
        showCue && m.phase !== 'shooting' && !pendingStrokeRef.current?.hasStruck
          ? computeAimPrediction({
              balls,
              angle: visualAngleRef.current,
              spin: spinRef.current,
              legalTargetIds: m.mode === 'practice' ? [] : legalTargets,
              guideLength: aimGuideLevelRef.current === 'short' ? 145 : 540,
            })
          : null;

      const onEightNow =
        m.variant === '8ball' &&
        m.mode !== 'practice' &&
        m.phase === 'aiming' &&
        isPlayerOnEightBall(balls, m.groups[m.currentPlayer - 1]);

      const highlightTargetId =
        m.variant === '9ball' ? getLowestRemainingBallId(balls) : null;

      const rect = container.getBoundingClientRect();
      const xform = rendererRef.current!.render({
        ctx,
        width: rect.width,
        height: rect.height,
        balls,
        cue: {
          visible: showCue,
          angle: visualAngleRef.current,
          pullPower: pullPowerRef.current,
          strokeOffsetPx: cueStrokeOffsetPx,
          opacity: cueOpacity,
          aimGuide,
          aimGuideLevel:
            m.phase === 'aiThinking' || (m.mode === 'online' && !localTurnNow)
              ? 'short'
              : aimGuideLevelRef.current,
        },
        ballInHand: {
          active: bihActive,
          behindHeadString: bihBehindLine,
          previewX: bihPreviewRef.current.x,
          previewY: bihPreviewRef.current.y,
          valid: bihValid,
          breakMoveHint,
        },
        highlightTargetId,
        calledPocketId: m.calledPocketId,
        showPocketCallPrompt: onEightNow && m.calledPocketId === null,
        particles: fx,
        timeSec: now / 1000,
      });
      transformRef.current = xform;

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [
    ballsRef,
    beginCueStroke,
    onEarnCash,
    onMatchUpdate,
    onResetSpin,
    onSyncBallsUi,
    setPowerUi,
    spawnChalkPuff,
    spawnImpactRing,
    themeId,
  ]);

  const isHumanTurn =
    match.phase === 'aiming' &&
    !pendingStrokeRef.current &&
    isLocalPlayerTurn(match, online.role);

  const canMoveCueBall = isHumanTurn && (match.isBreakShot || match.ballInHand);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isHumanTurn) return;
    const pt = clientToSlate(e.clientX, e.clientY);
    if (!pt) return;

    // 0. Dragging cue ball directly (works identically on Break Shot AND Ball-in-Hand — release to let go!)
    if (isDraggingBreakCueRef.current) {
      const behindLine = match.isBreakShot ? true : match.behindHeadString;
      const maxX = behindLine ? HEAD_STRING_X - BALL_R * 0.2 : PLAY_W - BALL_R - 2;
      const clampedX = Math.max(BALL_R + 2, Math.min(maxX, pt.x));
      const clampedY = Math.max(BALL_R + 2, Math.min(PLAY_H - BALL_R - 2, pt.y));
      bihPreviewRef.current = { x: clampedX, y: clampedY };
      const cue = ballsRef.current.find((b) => b.id === 0);
      if (cue && isValidCueBallPlacement(ballsRef.current, clampedX, clampedY, behindLine)) {
        cue.x = clampedX;
        cue.y = clampedY;
        if (match.mode === 'online') {
          online.onSendCuePos(cue.x, cue.y);
        }
      }
      return;
    }

    // Hover feedback when pointer is over the movable cue ball (Break Shot or Ball-in-Hand)
    if (canMoveCueBall && !isAimDraggingRef.current && !isPullingRef.current) {
      const cue = ballsRef.current.find((b) => b.id === 0);
      const overCue = Boolean(cue && Math.hypot(pt.x - cue.x, pt.y - cue.y) <= BALL_R + 10);
      if (overCue !== hoveringBreakCue) {
        setHoveringBreakCue(overCue);
      }
    } else if (hoveringBreakCue) {
      setHoveringBreakCue(false);
    }

    // 2. Right-Click Power Pull-Back (keeps locked aim angle 100% frozen!)
    if (isPullingRef.current && pullAnchorRef.current) {
      const dx = pt.x - pullAnchorRef.current.x;
      const dy = pt.y - pullAnchorRef.current.y;
      const backX = -Math.cos(aimAngleRef.current);
      const backY = -Math.sin(aimAngleRef.current);
      const pulled = dx * backX + dy * backY;
      const power = Math.max(0, Math.min(1, pulled / 185));
      pullPowerRef.current = power;
      setPowerUi(power);
      return;
    }

    // 3. Left-Click Drag Smooth Rotational Aim (velocity-scaled precision — never skips past pockets!)
    if (isAimDraggingRef.current && aimPrevPtRef.current) {
      const cue = ballsRef.current.find((b) => b.id === 0);
      if (!cue || cue.pocketed) return;

      const prev = aimPrevPtRef.current;
      const moveDist = Math.hypot(pt.x - prev.x, pt.y - prev.y);
      if (moveDist > 2) aimDragMovedRef.current = true;

      const prevAngle = Math.atan2(prev.y - cue.y, prev.x - cue.x);
      const currAngle = Math.atan2(pt.y - cue.y, pt.x - cue.x);
      let dAng = normalizeAngle(currAngle - prevAngle);

      // Adaptive velocity-scaled precision: slow careful movement gives silky sniper micro-control!
      const speedScale = shiftHeldRef.current
        ? 0.12
        : moveDist < 3.5
        ? 0.24
        : moveDist < 9
        ? 0.52
        : 1.0;

      dAng *= speedScale;
      aimAngleRef.current = normalizeAngle(aimAngleRef.current + dAng);
      aimPrevPtRef.current = pt;
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isHumanTurn) return;
    const pt = clientToSlate(e.clientX, e.clientY);
    if (!pt) return;

    // Right-Click on table -> Lock-aim Pull-Back Power Draw (release to strike!)
    if (e.button === 2) {
      if (isDraggingBreakCueRef.current) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      isAimDraggingRef.current = false;
      isPullingRef.current = true;
      pullAnchorRef.current = pt;
      pullPowerRef.current = 0;
      setPowerUi(0);
      return;
    }

    if (e.button !== 0) return;

    // 1. On Break Shot OR Ball-in-Hand, clicking directly on the cue ball grabs it to drag & release cleanly!
    if (canMoveCueBall) {
      const cue = ballsRef.current.find((b) => b.id === 0);
      if (cue && !cue.pocketed && Math.hypot(pt.x - cue.x, pt.y - cue.y) <= BALL_R + 10) {
        e.currentTarget.setPointerCapture(e.pointerId);
        isDraggingBreakCueRef.current = true;
        bihPreviewRef.current = { x: cue.x, y: cue.y };
        return;
      }
    }

    // 2. Clicking directly on a pocket when on the 8-Ball calls that pocket
    const onEight =
      match.variant === '8ball' &&
      match.mode !== 'practice' &&
      isPlayerOnEightBall(ballsRef.current, match.groups[match.currentPlayer - 1]);
    if (onEight) {
      for (const p of POCKETS) {
        if (Math.hypot(pt.x - p.x, pt.y - p.y) < p.visualRadius + 16) {
          if (match.mode === 'online') {
            online.onSendCallPocket(p.id);
          }
          onMatchUpdate((prev) => ({
            ...prev,
            calledPocketId: p.id,
            statusBanner: `Called ${p.label} pocket for the 8-Ball`,
            statusTone: 'good',
          }));
          return;
        }
      }
    }

    // 3. Left-Click & Drag to Aim (releasing locks aim solidly so you can adjust Spin or Power!)
    e.currentTarget.setPointerCapture(e.pointerId);
    isAimDraggingRef.current = true;
    aimDragMovedRef.current = false;
    aimPrevPtRef.current = pt;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // Finish cue ball drag placement (Break Shot or Ball-in-Hand)
    if (isDraggingBreakCueRef.current) {
      isDraggingBreakCueRef.current = false;
      if (match.isBreakShot) {
        const cue = ballsRef.current.find((b) => b.id === 0);
        const apex = ballsRef.current.find((b) => b.id === 1 && !b.pocketed);
        if (cue && apex) {
          // Auto-point aim cleanly toward the rack apex from the new break spot!
          aimAngleRef.current = Math.atan2(apex.y - cue.y, apex.x - cue.x);
        }
      }
      return;
    }

    // Finish Right-Click power pull-back shot
    if (isPullingRef.current) {
      isPullingRef.current = false;
      const power = pullPowerRef.current;
      if (power >= 0.05 && matchRef.current.phase === 'aiming') {
        beginCueStroke(aimAngleRef.current, power, spinRef.current);
      } else {
        pullPowerRef.current = 0;
        setPowerUi(0);
      }
      return;
    }

    // Finish Left-Click drag aim -> if it was a quick click on a ball/spot, smoothly aim right at it!
    if (isAimDraggingRef.current) {
      isAimDraggingRef.current = false;
      if (!aimDragMovedRef.current) {
        const pt = clientToSlate(e.clientX, e.clientY);
        const cue = ballsRef.current.find((b) => b.id === 0);
        if (pt && cue && !cue.pocketed) {
          const d = Math.hypot(pt.x - cue.x, pt.y - cue.y);
          if (d > BALL_R) {
            aimAngleRef.current = Math.atan2(pt.y - cue.y, pt.x - cue.x);
          }
        }
      }
      aimPrevPtRef.current = null;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!isHumanTurn || isDraggingBreakCueRef.current || isPullingRef.current) return;
    // Ultra-fine 0.14 deg micro-nudge per scroll tick (0.04 deg with Shift)
    const step = (shiftHeldRef.current ? 0.0007 : 0.0024) * (e.deltaY > 0 ? 1 : -1);
    aimAngleRef.current = normalizeAngle(aimAngleRef.current + step);
  };

  // Right-side tactile Power Cue Bar (pulls cue stick back while keeping locked aim 100% frozen!)
  const powerBarRef = useRef<HTMLDivElement | null>(null);
  const powerBarDragging = useRef(false);

  const updatePowerBar = (clientY: number) => {
    const el = powerBarRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    pullPowerRef.current = ratio;
    setPowerUi(ratio);
  };

  const handlePowerBarDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isHumanTurn || isDraggingBreakCueRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    powerBarDragging.current = true;
    updatePowerBar(e.clientY);
  };

  const handlePowerBarMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!powerBarDragging.current) return;
    updatePowerBar(e.clientY);
  };

  const handlePowerBarUp = () => {
    if (!powerBarDragging.current) return;
    powerBarDragging.current = false;
    const power = pullPowerRef.current;
    if (power >= 0.05 && matchRef.current.phase === 'aiming') {
      beginCueStroke(aimAngleRef.current, power, spinRef.current);
    } else {
      pullPowerRef.current = 0;
      setPowerUi(0);
    }
  };

  return (
    <div className="table-stage-wrap">
      <div ref={containerRef} className="table-canvas-box">
        <canvas
          ref={canvasRef}
          className={`pool-canvas ${hoveringBreakCue ? 'is-bih' : ''}`}
          onPointerMove={handlePointerMove}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
          onContextMenu={(e) => e.preventDefault()}
        />

        {/* Floating Frosted-Glass Vertical SHOOT Power Bar inside Right Edge */}
        <div className="power-rail-col power-rail-3d-float">
          <span className="power-rail-label">SHOOT</span>
          <div
            ref={powerBarRef}
            className={`power-rail-track ${!powerBarInteractive ? 'is-disabled' : ''}`}
            onPointerDown={handlePowerBarDown}
            onPointerMove={handlePowerBarMove}
            onPointerUp={handlePowerBarUp}
            onPointerCancel={handlePowerBarUp}
            title="Drag down & release to shoot (your aim stays locked!)"
          >
            <div ref={powerFillElRef} className="power-rail-fill" style={{ height: '0%' }} />
            <div ref={powerKnobElRef} className="power-rail-knob" style={{ top: '0%' }} />
          </div>
          <span ref={powerLabelElRef} className="power-rail-val mono">
            0%
          </span>
        </div>
      </div>
    </div>
  );
};
