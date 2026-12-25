import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Crosshair, Footprints, Move, Music, Swords } from 'lucide-react';
import { AiShotPlan, computeAiShot } from '../game/ai';
import { computeAimPrediction } from '../game/aiming';
import { billiardAudio } from '../game/audio';
import {
  BrawlEvent,
  BrawlHudSnapshot,
  BrawlSessionState,
  buildBrawlHudSnapshot,
  createBrawlSession,
  grabNearbyBrawlWeapon,
  rollBarBrawlTrigger,
  stepBrawlSimulation,
  triggerPlayerBrawlAction,
} from '../game/brawl';
import { CueSkinDef, getJukeboxTrack, JukeboxTrackId } from '../game/progression';
import { isLocalPlayerTurn, OnlineTableBridge } from '../game/online';
import { BrawlHudOverlay } from './BrawlHudOverlay';
import {
  areBallsMoving,
  createEmptyShotTelemetry,
  findNearestValidSpot,
  isValidCueBallPlacement,
  stepPoolPhysics,
  strikeCueBall,
} from '../game/physics';
import {
  evaluateTurnOutcome,
  getLegalTargetIds,
  getLowestRemainingBallId,
  isPlayerOnEightBall,
} from '../game/rules';
import {
  CameraMode3D,
  getStanceHalfArcRad,
  MAX_TABLE_STAND_DIST_M,
  PoolScene3D,
} from '../game/scene3d';
import {
  BALL_R,
  FOOT_SPOT_X,
  FOOT_SPOT_Y,
  getTableTheme,
  HEAD_STRING_X,
  PLAY_H,
  POCKETS,
} from '../game/table';
import {
  AimGuideLevel,
  BallState,
  BrawlResultSummary,
  CueSpin,
  PoolMatchState,
  ShotTelemetry,
  TableThemeId,
  Vec2,
} from '../game/types';

interface PoolScene3DCanvasProps {
  ballsRef: React.MutableRefObject<BallState[]>;
  match: PoolMatchState;
  spin: CueSpin;
  themeId: TableThemeId;
  cueSkin: CueSkinDef;
  jukeboxTrack: JukeboxTrackId;
  aimGuideLevel: AimGuideLevel;
  rackVersion: number;
  cameraMode: CameraMode3D;
  setupOpen: boolean;
  aimAngleRef: React.MutableRefObject<number>;
  telemetryRef: React.MutableRefObject<ShotTelemetry>;
  shotLegalTargetsRef: React.MutableRefObject<number[]>;
  shotWasOnEightRef: React.MutableRefObject<boolean>;
  aiPlanRef: React.MutableRefObject<AiShotPlan | null>;
  online: OnlineTableBridge;
  onCameraModeChange: (mode: CameraMode3D) => void;
  onSyncBallsUi: (balls: BallState[]) => void;
  onMatchUpdate: (updater: (prev: PoolMatchState) => PoolMatchState) => void;
  onResetSpin: () => void;
  onProvokeBrawl: () => void;
  onFinishBrawl: (result: BrawlResultSummary) => void;
  onCycleJukebox: () => void;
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
  progress: number;
  startPull: number;
  hasStruck: boolean;
  fadeProgress: number;
}

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export const PoolScene3DCanvas: React.FC<PoolScene3DCanvasProps> = ({
  ballsRef,
  match,
  spin,
  themeId,
  cueSkin,
  jukeboxTrack,
  aimGuideLevel,
  rackVersion,
  cameraMode,
  setupOpen,
  aimAngleRef,
  telemetryRef,
  shotLegalTargetsRef,
  shotWasOnEightRef,
  aiPlanRef,
  online,
  onCameraModeChange,
  onSyncBallsUi,
  onMatchUpdate,
  onResetSpin,
  onProvokeBrawl,
  onFinishBrawl,
  onCycleJukebox,
  onEarnCash,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scene3dRef = useRef<PoolScene3D | null>(null);

  const matchRef = useRef(match);
  const spinRef = useRef(spin);
  const aimGuideLevelRef = useRef(aimGuideLevel);
  const cameraModeRef = useRef<CameraMode3D>(cameraMode);
  const jukeboxTrackRef = useRef<JukeboxTrackId>(jukeboxTrack);
  jukeboxTrackRef.current = jukeboxTrack;
  const cueSkinRef = useRef<CueSkinDef>(cueSkin);
  cueSkinRef.current = cueSkin;
  const onlineRef = useRef<OnlineTableBridge>(online);
  onlineRef.current = online;
  const activeLocalShotSeqRef = useRef<number>(0);
  const [nearJukebox, setNearJukebox] = useState(false);

  // Aiming & cue stroke state (aimAngleRef shared with 2D view!)
  const visualAngleRef = useRef(aimAngleRef.current);
  // Planted physical stance anchor & adaptive reach arc (side-rail lean +-55° to end-rail bridge +-22°)
  const stanceCenterAngleRef = useRef(aimAngleRef.current);
  const stanceHalfArcRef = useRef(getStanceHalfArcRad(1.38));
  const stanceIsBridgeRef = useRef(false);
  const atStanceLimitRef = useRef(false);
  const pullPowerRef = useRef(0);
  const pendingStrokeRef = useRef<PendingStroke | null>(null);

  // Live HUD feedback for realistic table-side reach & stance arc limits
  const [reachToast, setReachToast] = useState<string | null>(null);
  const reachToastTimerRef = useRef<number | null>(null);
  const [walkReachInfo, setWalkReachInfo] = useState<{
    atTable: boolean;
    isBridge: boolean;
    railDistM: number;
  }>({
    atTable: true,
    isBridge: false,
    railDistM: 0.6,
  });
  const [aimStanceUi, setAimStanceUi] = useState<{
    degOffset: number;
    maxDeg: number;
    isBridge: boolean;
    atLimit: boolean;
  }>({
    degOffset: 0,
    maxDeg: 40,
    isBridge: false,
    atLimit: false,
  });
  const lastHudSyncRef = useRef(0);

  const showReachNotice = useCallback((msg: string) => {
    setReachToast(msg);
    if (reachToastTimerRef.current !== null) {
      window.clearTimeout(reachToastTimerRef.current);
    }
    reachToastTimerRef.current = window.setTimeout(() => {
      setReachToast(null);
      reachToastTimerRef.current = null;
    }, 2400);
  }, []);

  /**
   * Clamps any 3D Aim rotation strictly within your realistic physical stance arc from the
   * rail where your feet are planted (side-rail lean up to +-55 deg, end-rail bridge +-22 deg)!
   */
  const applyStanceClampedAim = useCallback(
    (candidateAngle: number) => {
      const maxArc = stanceHalfArcRef.current;
      const offset = normalizeAngle(candidateAngle - stanceCenterAngleRef.current);
      const hitLimit = Math.abs(offset) >= maxArc - 0.002;
      const clamped = Math.max(-maxArc, Math.min(maxArc, offset));
      aimAngleRef.current = normalizeAngle(stanceCenterAngleRef.current + clamped);
      atStanceLimitRef.current = hitLimit;
    },
    [aimAngleRef],
  );

  // Pointer drag states
  const keysHeldRef = useRef<Set<string>>(new Set());
  const isWalkLookingRef = useRef(false);
  const isAimDraggingRef = useRef(false);
  const aimDragMovedRef = useRef(false);
  const lastClientPosRef = useRef<Vec2 | null>(null);
  const lastSlatePosRef = useRef<Vec2 | null>(null);

  const isPullingRef = useRef(false);
  const pullStartYRef = useRef(0);
  const spaceChargingRef = useRef(false);
  const spaceDirRef = useRef(1);

  // Cue ball drag / optional click-to-place toggle (works identically on Break Shot AND Ball-in-Hand!)
  const isDraggingCueRef = useRef(false);
  const bihPreviewRef = useRef<Vec2>({ x: HEAD_STRING_X - 20, y: PLAY_H / 2 });
  const hoverClientPosRef = useRef<Vec2 | null>(null);
  const bihPointerDownPosRef = useRef<Vec2 | null>(null);
  const bihLookDraggedRef = useRef(false);
  const bihDownButtonRef = useRef<number>(-1);
  const [placingCueMode, setPlacingCueMode] = useState(false);
  const placingCueModeRef = useRef(false);
  const [hoveringMovableCue, setHoveringMovableCue] = useState(false);
  const [isDraggingCueUi, setIsDraggingCueUi] = useState(false);
  // Virtual screen cursor position while holding Left-Click to drag the cue ball during FPS mouse lock
  const lockedDragPosRef = useRef<Vec2 | null>(null);
  const lockedDragCursorElRef = useRef<HTMLDivElement | null>(null);

  // Post-shot camera transition guard so rising into Full-Table Walk isn't overwritten by faceCueBallInWalk
  const suppressAimToWalkFaceCueRef = useRef(false);

  // Active 3D Bar Brawl state & zero-churn HUD snapshot + Always-On Walk/Brawl FPS Pointer Lock
  // (Automatically unlocked whenever Aiming in 3D, placing cue ball, in modals, or pressing Esc!)
  const brawlRef = useRef<BrawlSessionState | null>(null);
  const [brawlHud, setBrawlHud] = useState<BrawlHudSnapshot | null>(null);
  const [fpsPointerLocked, setFpsPointerLocked] = useState(false);
  const fpsPointerLockedRef = useRef(false);
  const wantFpsPointerLockRef = useRef(false);
  const setupOpenRef = useRef(setupOpen);
  setupOpenRef.current = setupOpen;
  const brawlBlockingRef = useRef(false);
  const brawlLeftDownPosRef = useRef<Vec2 | null>(null);
  const brawlLeftDraggedRef = useRef(false);
  const lastBrawlHudSyncRef = useRef(0);

  const shouldUseFpsPointerLock = useCallback(() => {
    const m = matchRef.current;
    if (setupOpenRef.current || m.phase === 'gameOver') return false;
    if (m.phase === 'brawling') return true;
    return cameraModeRef.current === 'walk' && !placingCueModeRef.current;
  }, []);

  const requestFpsPointerLock = useCallback(() => {
    wantFpsPointerLockRef.current = true;
    const canvas = canvasRef.current;
    if (!canvas || typeof document === 'undefined' || document.pointerLockElement === canvas) {
      return;
    }
    try {
      const maybePromise = canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {});
      }
    } catch {
      // Browser may require a direct click before granting pointer lock; clicking 3D view locks immediately!
    }
  }, []);

  const exitFpsPointerLock = useCallback(() => {
    wantFpsPointerLockRef.current = false;
    if (typeof document === 'undefined' || !document.pointerLockElement) return;
    try {
      document.exitPointerLock?.();
    } catch {
      // ignore
    }
  }, []);

  const handleBrawlEvents = useCallback((events: BrawlEvent[], s3d: PoolScene3D) => {
    if (events.length === 0) return;
    s3d.spawnBrawlEvents(events);
    for (const ev of events) {
      if (ev.type === 'start' || ev.type === 'bouncerEnd') billiardAudio.playBrawlBell();
      else if (ev.type === 'punch') billiardAudio.playPunch(false);
      else if (ev.type === 'heavy' || ev.type === 'counterHit' || ev.type === 'ko') {
        billiardAudio.playPunch(true);
        s3d.triggerImpactShake(ev.type === 'ko' || ev.type === 'counterHit' ? 1.0 : 0.72);
      } else if (ev.type === 'whoosh' || ev.type === 'duck') billiardAudio.playWhoosh();
      else if (ev.type === 'glassShatter') {
        billiardAudio.playGlassShatter();
        s3d.triggerImpactShake(0.65);
      } else if (ev.type === 'woodSnap') {
        billiardAudio.playWoodSnap();
        s3d.triggerImpactShake(0.7);
      } else if (ev.type === 'block') billiardAudio.playParry(false);
      else if (ev.type === 'parry') {
        billiardAudio.playParry(true);
        s3d.triggerImpactShake(0.55);
      } else if (ev.type === 'chalkPoof') billiardAudio.playChalkPoof();
      else if (ev.type === 'pickup') billiardAudio.playCueStrike(0.5);
    }
  }, []);

  const snapFaceNearestBrawlEnemy = useCallback((brawl: BrawlSessionState, s3d: PoolScene3D) => {
    const px = s3d.camRig.walkPos.x;
    const pz = s3d.camRig.walkPos.z;
    let best: { x: number; z: number } | null = null;
    let bestD = Infinity;
    for (const e of brawl.enemies) {
      if (e.action === 'knockedDown') continue;
      const d = Math.hypot(e.x - px, e.z - pz);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    if (best) {
      s3d.faceWorldPointInWalk(best.x, best.z);
    }
  }, []);

  // AI shot animation timer
  const aiTimerRef = useRef(0);

  // Direct DOM refs for zero-rerender vertical SHOOT power slider
  const powerBarRef = useRef<HTMLDivElement | null>(null);
  const powerBarDraggingRef = useRef(false);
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
      !placingCueModeRef.current &&
      isLocalPlayerTurn(match, onlineRef.current.role);
    setPowerBarInteractive(humanCanShoot);

    if (setupOpen || match.phase === 'gameOver' || placingCueMode || cameraMode === 'top') {
      exitFpsPointerLock();
    } else if (match.phase === 'brawling') {
      requestFpsPointerLock();
    }
  }, [match, online.role, placingCueMode, setupOpen, cameraMode, requestFpsPointerLock, exitFpsPointerLock]);

  // FPS Pointer Lock lifecycle & raw movementX/Y camera rotation for BOTH Walk 3D AND Bar Brawls!
  useEffect(() => {
    const onPointerLockChange = () => {
      const locked =
        typeof document !== 'undefined' &&
        canvasRef.current !== null &&
        document.pointerLockElement === canvasRef.current;
      fpsPointerLockedRef.current = locked;
      setFpsPointerLocked(locked);
      if (locked && !wantFpsPointerLockRef.current && !shouldUseFpsPointerLock()) {
        exitFpsPointerLock();
      }
    };

    const onLockedMouseMove = (e: MouseEvent) => {
      if (!fpsPointerLockedRef.current) return;
      const inBrawl = matchRef.current.phase === 'brawling';
      if (!inBrawl && cameraModeRef.current !== 'walk') return;
      const s3d = scene3dRef.current;
      if (!s3d) return;
      // Ignore occasional pointer-lock warp spikes (>300px single-event jump)
      if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;

      // While holding Left-Click to drag the cue ball, keep camera STEADY and move a virtual drag cursor
      // 1:1 across the table (exactly like unlocked drag!) while WASD + Shift + Q/E still walk & turn!
      if (!inBrawl && isDraggingCueRef.current && lockedDragPosRef.current && canvasRef.current) {
        const rect = canvasRef.current.getBoundingClientRect();
        const nx = Math.max(
          rect.left + 8,
          Math.min(rect.right - 8, lockedDragPosRef.current.x + e.movementX),
        );
        const ny = Math.max(
          rect.top + 8,
          Math.min(rect.bottom - 8, lockedDragPosRef.current.y + e.movementY),
        );
        lockedDragPosRef.current = { x: nx, y: ny };
        if (lockedDragCursorElRef.current) {
          const ox = nx - (rect.left + rect.width * 0.5);
          const oy = ny - (rect.top + rect.height * 0.5);
          lockedDragCursorElRef.current.style.transform = `translate3d(${ox}px, ${oy}px, 0)`;
        }
        return;
      }

      s3d.cancelShotStandBlend();
      s3d.camRig.walkYaw -= e.movementX * 0.0026;
      const minPitch = inBrawl ? -0.65 : -1.18;
      s3d.camRig.walkPitch = Math.max(
        minPitch,
        Math.min(0.45, s3d.camRig.walkPitch - e.movementY * 0.0022),
      );
    };

    const onWindowMouseUp = (e: MouseEvent) => {
      if (e.button === 2 && brawlBlockingRef.current) {
        brawlBlockingRef.current = false;
      }
      if (e.button === 0) {
        if (isDraggingCueRef.current) {
          isDraggingCueRef.current = false;
          lockedDragPosRef.current = null;
          setIsDraggingCueUi(false);
        }
        if (isWalkLookingRef.current) {
          isWalkLookingRef.current = false;
          lastClientPosRef.current = null;
        }
      }
    };

    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('mousemove', onLockedMouseMove);
    window.addEventListener('mouseup', onWindowMouseUp);
    return () => {
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      document.removeEventListener('mousemove', onLockedMouseMove);
      window.removeEventListener('mouseup', onWindowMouseUp);
      exitFpsPointerLock();
    };
  }, [exitFpsPointerLock, shouldUseFpsPointerLock]);

  useEffect(() => {
    spinRef.current = spin;
  }, [spin]);

  useEffect(() => {
    aimGuideLevelRef.current = aimGuideLevel;
  }, [aimGuideLevel]);

  useEffect(() => {
    placingCueModeRef.current = placingCueMode;
  }, [placingCueMode]);

  // Smoothly validate you're standing at the table & lock your real physical stance cone!
  useEffect(() => {
    const prevMode = cameraModeRef.current;
    const s3d = scene3dRef.current;
    if (!s3d) {
      cameraModeRef.current = cameraMode;
      return;
    }

    const cueBall = ballsRef.current.find((b) => b.id === 0);
    if (prevMode === 'walk' && cameraMode === 'aim') {
      if (matchRef.current.phase === 'shooting' || matchRef.current.phase === 'brawling') {
        // Stay in free Walk 3D while balls are rolling or during a Bar Brawl!
        onCameraModeChange('walk');
        return;
      }
      if (
        matchRef.current.mode === 'online' &&
        !isLocalPlayerTurn(matchRef.current, onlineRef.current.role)
      ) {
        showReachNotice(`Wait for ${matchRef.current.playerNames[matchRef.current.currentPlayer - 1]} to shoot`);
        onCameraModeChange('walk');
        return;
      }
      if (cueBall && !cueBall.pocketed) {
        const railDistM = s3d.getDistanceToTableRail();
        if (railDistM > MAX_TABLE_STAND_DIST_M) {
          // Only block if you're standing far away in the lounge away from the pool table!
          showReachNotice('Walk up to the table rail (WASD) to take your stance');
          onCameraModeChange('walk');
          return;
        }

        // Compute natural stance arc from your side of the table:
        // - Standing at the left/right end rail: long bridge stance (+-22°) lets you shoot any length down the table!
        // - Standing beside a side rail next to the cue ball: lean-over stance (up to +-55°) lets you shoot straight along the rail!
        const cueDistM = s3d.getDistanceToCue(cueBall);
        const approachAngle = s3d.getApproachAngleToCue(cueBall);
        const halfArc = getStanceHalfArcRad(cueDistM);
        const isBridge = cueDistM > 1.72;

        stanceCenterAngleRef.current = approachAngle;
        stanceHalfArcRef.current = halfArc;
        stanceIsBridgeRef.current = isBridge;

        // If you were looking toward an object ball within your lean/bridge arc, drop straight onto that line!
        const lookAngle = s3d.getWalkLookAngle();
        const lookDiff = normalizeAngle(lookAngle - approachAngle);
        const clampedStart =
          Math.abs(lookDiff) <= halfArc + 0.18
            ? normalizeAngle(approachAngle + Math.max(-halfArc, Math.min(halfArc, lookDiff)))
            : approachAngle;

        aimAngleRef.current = clampedStart;
        visualAngleRef.current = clampedStart;
        atStanceLimitRef.current = false;
        setAimStanceUi({
          degOffset: Math.round((normalizeAngle(clampedStart - approachAngle) * 180) / Math.PI),
          maxDeg: Math.round((halfArc * 180) / Math.PI),
          isBridge,
          atLimit: false,
        });
        // Stepping into Aim 3D -> immediately unlock pointer so you can aim, spin, and pull SHOOT freely!
        exitFpsPointerLock();
      }
    } else if (prevMode === 'aim' && cameraMode === 'walk') {
      if (suppressAimToWalkFaceCueRef.current) {
        // Post-shot rise already framed the whole table from where you stood!
        suppressAimToWalkFaceCueRef.current = false;
      } else if (cueBall && !cueBall.pocketed) {
        // Stand right back up where your feet were planted facing your line!
        s3d.faceCueBallInWalk(cueBall);
      }
      atStanceLimitRef.current = false;
      // Returning from Aim 3D back to Walk 3D -> automatically re-lock pointer for smooth FPS walking!
      if (!setupOpenRef.current && !placingCueModeRef.current && matchRef.current.phase !== 'gameOver') {
        requestFpsPointerLock();
      }
    }

    cameraModeRef.current = cameraMode;
    s3d.camRig.mode = cameraMode;
  }, [
    cameraMode,
    ballsRef,
    aimAngleRef,
    onCameraModeChange,
    showReachNotice,
    exitFpsPointerLock,
    requestFpsPointerLock,
  ]);

  // Cleanup reach toast timer on unmount
  useEffect(() => {
    return () => {
      if (reachToastTimerRef.current !== null) {
        window.clearTimeout(reachToastTimerRef.current);
      }
    };
  }, []);

  // Reset cleanly on fresh rack (skip initial mount if returning mid-game from 2D view!)
  const prevRackVersionRef = useRef(rackVersion);
  useEffect(() => {
    if (prevRackVersionRef.current === rackVersion) return;
    prevRackVersionRef.current = rackVersion;
    aimAngleRef.current = 0;
    visualAngleRef.current = 0;
    stanceCenterAngleRef.current = 0;
    atStanceLimitRef.current = false;
    pullPowerRef.current = 0;
    isAimDraggingRef.current = false;
    isWalkLookingRef.current = false;
    isDraggingCueRef.current = false;
    isPullingRef.current = false;
    pendingStrokeRef.current = null;
    aiPlanRef.current = null;
    aiTimerRef.current = 0;
    setPlacingCueMode(false);
    setHoveringMovableCue(false);
    setIsDraggingCueUi(false);
    lockedDragPosRef.current = null;
    suppressAimToWalkFaceCueRef.current = false;
    brawlRef.current = null;
    brawlBlockingRef.current = false;
    setBrawlHud(null);
    billiardAudio.stopBrawlMusic();
    exitFpsPointerLock();
    bihPreviewRef.current = { x: HEAD_STRING_X - 20, y: PLAY_H / 2 };
    setPowerUi(0);
    scene3dRef.current?.resetBallOrientations(ballsRef.current);
    scene3dRef.current?.resetWalkForBreak();
    if (cameraModeRef.current === 'aim') {
      onCameraModeChange('walk');
    }
  }, [rackVersion, ballsRef, setPowerUi, aimAngleRef, aiPlanRef, onCameraModeChange]);

  // Live theme & custom Pro Shop cue skin switch on 3D table
  useEffect(() => {
    scene3dRef.current?.setTheme(getTableTheme(themeId));
  }, [themeId]);

  useEffect(() => {
    scene3dRef.current?.setCueSkin(cueSkin);
  }, [cueSkin]);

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

  // Keyboard: WASD walk / Aim orbit + height, F toggle Walk<->Aim, V toggle Top View, Space shoot
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const code = e.code;
      keysHeldRef.current.add(code);

      // Bar Brawl combat hotkeys: Space (Heavy/Throw), E (Grab Weapon), Q (Snap Face Rival)
      if (matchRef.current.phase === 'brawling' && brawlRef.current && scene3dRef.current) {
        const brawl = brawlRef.current;
        const s3d = scene3dRef.current;
        if (code === 'Space') {
          e.preventDefault();
          if (!e.repeat) {
            const fwd = s3d.getWalkForward3D();
            const evs = triggerPlayerBrawlAction({
              brawl,
              action: 'heavy',
              playerX: s3d.camRig.walkPos.x,
              playerY: s3d.camRig.walkPos.y,
              playerZ: s3d.camRig.walkPos.z,
              lookDirX: fwd.x,
              lookDirY: fwd.y,
              lookDirZ: fwd.z,
            });
            handleBrawlEvents(evs, s3d);
          }
          return;
        }
        if (code === 'KeyE' && !e.repeat) {
          const ev = grabNearbyBrawlWeapon(brawl, s3d.camRig.walkPos.x, s3d.camRig.walkPos.z);
          if (ev) handleBrawlEvents([ev], s3d);
          return;
        }
        if (code === 'KeyQ' && !e.repeat) {
          snapFaceNearestBrawlEnemy(brawl, s3d);
          return;
        }
        return;
      }

      // Provoke / Trash Talk hotkey [T] in Walk 3D to spark a bar fight anytime!
      if (code === 'KeyT' && !e.repeat) {
        const m = matchRef.current;
        if (
          m.phase === 'aiming' &&
          m.mode !== 'online' &&
          m.barVibe !== 'chill' &&
          cameraModeRef.current === 'walk' &&
          !pendingStrokeRef.current &&
          isLocalPlayerTurn(m, onlineRef.current.role)
        ) {
          requestFpsPointerLock();
          onProvokeBrawl();
          return;
        }
      }

      if (code === 'Space') {
        e.preventDefault();
        const m = matchRef.current;
        const canShoot =
          m.phase === 'aiming' &&
          !placingCueModeRef.current &&
          !isDraggingCueRef.current &&
          !pendingStrokeRef.current &&
          isLocalPlayerTurn(m, onlineRef.current.role);
        if (canShoot && !e.repeat) {
          // If walking when pressing Space, smoothly step into Aim stance first!
          if (cameraModeRef.current === 'walk') {
            onCameraModeChange('aim');
            return;
          }
          spaceChargingRef.current = true;
          spaceDirRef.current = 1;
          pullPowerRef.current = 0.08;
          setPowerUi(0.08);
        }
        return;
      }

      if (code === 'Escape') {
        if (isPullingRef.current || spaceChargingRef.current) {
          isPullingRef.current = false;
          spaceChargingRef.current = false;
          pullPowerRef.current = 0;
          setPowerUi(0);
        } else if (placingCueModeRef.current) {
          setPlacingCueMode(false);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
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

    const onBlur = () => {
      keysHeldRef.current.clear();
      isWalkLookingRef.current = false;
      isAimDraggingRef.current = false;
      isDraggingCueRef.current = false;
      lockedDragPosRef.current = null;
      setIsDraggingCueUi(false);
      isPullingRef.current = false;
      brawlBlockingRef.current = false;
      brawlLeftDownPosRef.current = null;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    beginCueStroke,
    handleBrawlEvents,
    onCameraModeChange,
    onProvokeBrawl,
    requestFpsPointerLock,
    setPowerUi,
    snapFaceNearestBrawlEnemy,
  ]);

  // Trigger AI shot planning cleanly on AI's turn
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

  // Main Three.js + 720Hz Physics Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const s3d = new PoolScene3D(canvas, getTableTheme(themeId));
    s3d.setCueSkin(cueSkinRef.current);
    s3d.camRig.mode = cameraModeRef.current;
    s3d.resetBallOrientations(ballsRef.current);
    const cbInit = ballsRef.current.find((b) => b.id === 0);
    if (cbInit && !cbInit.pocketed) {
      if (cameraModeRef.current === 'aim') {
        // Returning directly from 2D View into Aim 3D: plant feet behind current aim angle!
        stanceCenterAngleRef.current = aimAngleRef.current;
        s3d.syncWalkBehindCue(cbInit, aimAngleRef.current);
        const dM = s3d.getDistanceToCue(cbInit);
        stanceHalfArcRef.current = getStanceHalfArcRad(dM);
        stanceIsBridgeRef.current = dM > 1.72;
      } else if (cameraModeRef.current === 'walk' && matchRef.current.shotCount > 0) {
        s3d.syncWalkBehindCue(cbInit, aimAngleRef.current);
      }
    }
    scene3dRef.current = s3d;

    const handleResize = () => {
      const rect = container.getBoundingClientRect();
      s3d.resize(rect.width, rect.height);
    };
    handleResize();
    const ro = new ResizeObserver(handleResize);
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
      const keys = keysHeldRef.current;
      const mode = cameraModeRef.current;
      const fineShift = keys.has('ShiftLeft') || keys.has('ShiftRight');
      const onl = onlineRef.current;
      const localTurnNow = isLocalPlayerTurn(m, onl.role);

      // 0. Online 1v1 Live Sync: stream active shooter's aim & consume incoming opponent aim/shots!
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

      // 1. Process Continuous Keyboard Movement / Aiming per Camera Mode
      if (mode === 'walk' || m.phase === 'brawling') {
        const fwd =
          (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) -
          (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
        const strafe =
          (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
          (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
        const crouch = keys.has('KeyC');
        const runHeld = fineShift;
        if (fwd !== 0 || strafe !== 0 || keys.has('KeyQ') || keys.has('KeyE')) {
          s3d.cancelShotStandBlend();
        }
        s3d.moveWalkPlayer(fwd, strafe, crouch, runHeld, rawDt);

        if (m.phase !== 'brawling') {
          if (keys.has('KeyQ')) s3d.camRig.walkYaw += 1.65 * rawDt;
          if (keys.has('KeyE')) s3d.camRig.walkYaw -= 1.65 * rawDt;
        }
      } else if (
        mode === 'aim' &&
        m.phase === 'aiming' &&
        !pendingStrokeRef.current &&
        localTurnNow
      ) {
        // Fine-pivot cue smoothly WITHIN your realistic +-18 deg planted stance cone!
        const turnDir =
          (keys.has('KeyD') || keys.has('ArrowRight') || keys.has('KeyE') ? 1 : 0) -
          (keys.has('KeyA') || keys.has('ArrowLeft') || keys.has('KeyQ') ? 1 : 0);
        if (turnDir !== 0) {
          const turnSpeed = fineShift ? 0.12 : 0.48;
          applyStanceClampedAim(aimAngleRef.current + turnDir * turnSpeed * rawDt);
        }

        // In AIM stance, W leans lower down onto the cue shaft, S rises up for higher angle!
        const elev =
          (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) -
          (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
        if (elev !== 0) {
          s3d.camRig.aimHeight = Math.max(
            0.04,
            Math.min(1, s3d.camRig.aimHeight + elev * 0.9 * rawDt),
          );
        }
      }

      // Smooth visual angle interpolation
      const angleDelta = normalizeAngle(aimAngleRef.current - visualAngleRef.current);
      visualAngleRef.current = normalizeAngle(
        visualAngleRef.current + angleDelta * Math.min(1, 1 - Math.exp(-36 * rawDt)),
      );

      // Spacebar oscillating power bar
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

      // 2. AI Smooth Line-up & Backswing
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

      // 3. Smooth 3D Physical Cue Forward Stroke + Chalk Puff
      let cueStrokeOffsetPx = 0;
      let cueOpacity = 1;
      const stroke = pendingStrokeRef.current;
      if (stroke) {
        if (!stroke.hasStruck) {
          stroke.progress = Math.min(1, stroke.progress + rawDt / 0.085);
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
              s3d.spawnChalkPuff(
                cueBall.x - Math.cos(stroke.angle) * BALL_R,
                cueBall.y - Math.sin(stroke.angle) * BALL_R,
                stroke.angle,
                stroke.power,
              );
            }

            const cueEv = strikeCueBall(balls, stroke.angle, stroke.power, stroke.spin);
            billiardAudio.playEvents([cueEv]);
            if (stroke.power > 0.72) {
              s3d.triggerImpactShake((stroke.power - 0.72) / 0.28);
            }

            // Immediately rise smoothly from crouched Aim stance into a panoramic Full-Table View
            // right from where you stood — AND unlock full Walk (WASD) + Look (360° Drag) mid-shot!
            if (cameraModeRef.current === 'aim') {
              s3d.riseToFullTableView(stroke.angle);
              s3d.camRig.mode = 'walk';
              suppressAimToWalkFaceCueRef.current = true;
              onCameraModeChange('walk');
            }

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
          stroke.fadeProgress = Math.min(1, stroke.fadeProgress + rawDt / 0.25);
          cueStrokeOffsetPx = -7 - Math.sin(stroke.fadeProgress * Math.PI * 0.5) * 16;
          cueOpacity = Math.max(0, 1 - stroke.fadeProgress);
          if (stroke.fadeProgress >= 1) {
            pendingStrokeRef.current = null;
          }
        }
      }

      // 4. 720Hz Sub-Stepped Billiard Physics
      if (m.phase === 'shooting') {
        accum += rawDt;
        while (accum >= FIXED_DT) {
          const soundEvents = stepPoolPhysics(balls, FIXED_DT, telemetryRef.current);
          if (soundEvents.length > 0) {
            billiardAudio.playEvents(soundEvents);
            for (const ev of soundEvents) {
              if (ev.type === 'ball' && ev.intensity > 0.78) {
                s3d.triggerImpactShake((ev.intensity - 0.78) * 2.4);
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
              // Keep player's panoramic full-table view (or wherever they walked/looked during the shot!)
              if (cameraModeRef.current === 'aim') {
                s3d.faceCueBallInWalk(cue);
                onCameraModeChange('walk');
              }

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
                  ? 'BAR BRAWL! Square up around the pool table!'
                  : tel.cueBallScratched
                  ? 'Scratch — drag cue ball anywhere & let go, or press F to aim'
                  : tel.pocketedIds.length > 0
                  ? `Pocketed #${tel.pocketedIds.join(', #')} · Walk to your next angle (WASD) & press F`
                  : 'Practice Mode · Walk around (WASD) to line up your body & press F to aim',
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

              // Keep the player's panoramic full-table view or custom mid-shot position intact!
              if (cameraModeRef.current === 'aim') {
                s3d.faceCueBallInWalk(cue);
                onCameraModeChange('walk');
              }

              const nextStreak =
                !outcome.foul && tel.pocketedIds.length > 0 && outcome.keepTurn
                  ? m.hotStreak + 1
                  : 0;
              // Award Bar Cash for human pots & rack victories!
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
                  ? 'BAR BRAWL! Square up around the table!'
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

      // 4b. Active 3D Bar Brawl Minigame Step (pool balls stay 100% untouched on the felt!)
      if (m.phase === 'brawling') {
        if (!brawlRef.current) {
          s3d.camRig.mode = 'walk';
          const session = createBrawlSession({
            trigger: m.brawlTrigger ?? 'midgame',
            vibe: m.barVibe,
            opponentName: m.playerNames[1],
            playerX: s3d.camRig.walkPos.x,
            playerZ: s3d.camRig.walkPos.z,
          });
          brawlRef.current = session;
          brawlBlockingRef.current = false;
          if (session.enemies.length > 0) {
            s3d.faceWorldPointInWalk(session.enemies[0].x, session.enemies[0].z);
          }
          handleBrawlEvents([{ type: 'start' }], s3d);
          billiardAudio.startBrawlMusic();
          requestFpsPointerLock();
          setBrawlHud(
            buildBrawlHudSnapshot(session, s3d.camRig.walkPos.x, s3d.camRig.walkPos.z),
          );
        }

        const brawl = brawlRef.current;
        const duckHeld = keys.has('KeyC');
        const stepRes = stepBrawlSimulation({
          brawl,
          rawDt,
          playerX: s3d.camRig.walkPos.x,
          playerY: s3d.camRig.walkPos.y,
          playerZ: s3d.camRig.walkPos.z,
          playerYaw: s3d.camRig.walkYaw,
          blocking: brawlBlockingRef.current,
          ducking: duckHeld,
        });

        if (stepRes.events.length > 0) {
          handleBrawlEvents(stepRes.events, s3d);
        }

        if (now - lastBrawlHudSyncRef.current > 55 || brawl.finished) {
          lastBrawlHudSyncRef.current = now;
          setBrawlHud(
            buildBrawlHudSnapshot(brawl, s3d.camRig.walkPos.x, s3d.camRig.walkPos.z),
          );
        }

        if (stepRes.readyToExit && brawl.result) {
          const finalResult = brawl.result;
          brawlRef.current = null;
          brawlBlockingRef.current = false;
          billiardAudio.stopBrawlMusic();
          // Keep pointer locked smoothly when returning right to Walk 3D; unlock only for Victory Modal!
          if (m.brawlPrePhase === 'gameOver') {
            exitFpsPointerLock();
          }
          setBrawlHud(null);
          const cueAfter = balls.find((b) => b.id === 0);
          if (cueAfter && !cueAfter.pocketed) {
            s3d.faceCueBallInWalk(cueAfter);
          }
          onFinishBrawl(finalResult);
        }
      } else if (brawlRef.current) {
        brawlRef.current = null;
        brawlBlockingRef.current = false;
        billiardAudio.stopBrawlMusic();
        setBrawlHud(null);
      }

      // 5. Render 3D Scene Frame
      // Only show active placement shading/cursor-tracking while actively dragging the cue ball
      // OR when the optional "Move Cue Ball" toggle is active (NOT glued to cursor automatically on foul!)
      const draggingCue = isDraggingCueRef.current || placingCueModeRef.current;
      const canMoveCueNow =
        (m.isBreakShot || m.ballInHand) &&
        m.phase === 'aiming' &&
        localTurnNow;
      const bihActive = draggingCue && canMoveCueNow;
      const bihBehindLine = m.isBreakShot ? true : m.behindHeadString;

      // Continuously re-project cue ball while holding/dragging it:
      // - When mouse-locked, projects our steady-camera virtual drag cursor (`lockedDragPosRef`) onto the felt
      // - When unlocked, projects the live pointer (`hoverClientPosRef`) onto the felt
      // Works seamlessly while walking/running (`WASD` + `Shift`) or turning (`Q`/`E`) around the table!
      if (bihActive && !isWalkLookingRef.current && canvasRef.current) {
        const rect = canvasRef.current.getBoundingClientRect();
        const projX = fpsPointerLockedRef.current
          ? lockedDragPosRef.current?.x
          : hoverClientPosRef.current?.x;
        const projY = fpsPointerLockedRef.current
          ? lockedDragPosRef.current?.y
          : hoverClientPosRef.current?.y;
        if (projX !== undefined && projY !== undefined) {
          const pt = s3d.screenToSlate(projX, projY, rect);
          if (pt) {
            const maxX = bihBehindLine ? HEAD_STRING_X - BALL_R * 0.2 : 1000 - BALL_R - 2;
            const cx = Math.max(BALL_R + 2, Math.min(maxX, pt.x));
            const cy = Math.max(BALL_R + 2, Math.min(PLAY_H - BALL_R - 2, pt.y));
            bihPreviewRef.current = { x: cx, y: cy };
            const cue = balls.find((b) => b.id === 0);
            if (cue && isValidCueBallPlacement(balls, cx, cy, bihBehindLine)) {
              cue.x = cx;
              cue.y = cy;
              if (m.mode === 'online') {
                onl.onSendCuePos(cue.x, cue.y);
              }
            }
          }
        }
      }
      const bihValid = bihActive
        ? isValidCueBallPlacement(
            balls,
            bihPreviewRef.current.x,
            bihPreviewRef.current.y,
            bihBehindLine,
          )
        : true;

      const remoteAimingNow = m.mode === 'online' && !localTurnNow && m.phase === 'aiming';
      const showCue =
        (m.phase === 'aiming' || m.phase === 'aiThinking' || pendingStrokeRef.current !== null) &&
        !bihActive &&
        (mode !== 'walk' ||
          m.phase === 'aiThinking' ||
          remoteAimingNow ||
          pendingStrokeRef.current !== null);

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

      const breakMoveHint =
        canMoveCueNow && !bihActive && !pendingStrokeRef.current;

      const cueBallNow = balls.find((b) => b.id === 0);
      const humanAimTurn =
        m.phase === 'aiming' && !bihActive && localTurnNow;

      let walkPreviewAngle: number | null = null;
      if (cueBallNow && !cueBallNow.pocketed && !cueBallNow.dropping) {
        const railDistM = s3d.getDistanceToTableRail();
        const atTable = railDistM <= MAX_TABLE_STAND_DIST_M;
        const cueDistM = s3d.getDistanceToCue(cueBallNow);
        const isBridge = cueDistM > 1.72;

        if (mode === 'walk' && humanAimTurn && atTable) {
          const approach = s3d.getApproachAngleToCue(cueBallNow);
          const halfArc = getStanceHalfArcRad(cueDistM);
          const lookDiff = normalizeAngle(s3d.getWalkLookAngle() - approach);
          walkPreviewAngle =
            Math.abs(lookDiff) <= halfArc + 0.18
              ? normalizeAngle(approach + Math.max(-halfArc, Math.min(halfArc, lookDiff)))
              : approach;
        }
        // Sync reach / stance HUD pills cleanly at ~12Hz without React render churn
        if (now - lastHudSyncRef.current > 85) {
          lastHudSyncRef.current = now;
          if (mode === 'walk') {
            setWalkReachInfo((prev) =>
              prev.atTable === atTable &&
              prev.isBridge === isBridge &&
              Math.abs(prev.railDistM - railDistM) < 0.08
                ? prev
                : { atTable, isBridge, railDistM },
            );
            const isNearJb = s3d.getDistanceToJukebox() < 2.75;
            setNearJukebox((prev) => (prev === isNearJb ? prev : isNearJb));
            // Highlight center FPS reticle in cyan when aimed at a movable cue ball (Break or Ball-in-Hand)!
            if (fpsPointerLockedRef.current && canMoveCueNow && canvasRef.current) {
              const r = canvasRef.current.getBoundingClientRect();
              const overCue = s3d.hitsCueBall(
                r.left + r.width * 0.5,
                r.top + r.height * 0.5,
                r,
                2.3,
              );
              setHoveringMovableCue((prev) => (prev === overCue ? prev : overCue));
            }
          } else if (mode === 'aim') {
            const degOffset = Math.round(
              (normalizeAngle(aimAngleRef.current - stanceCenterAngleRef.current) * 180) / Math.PI,
            );
            const maxDeg = Math.round((stanceHalfArcRef.current * 180) / Math.PI);
            const atLimit = atStanceLimitRef.current;
            const bridgeNow = stanceIsBridgeRef.current;
            setAimStanceUi((prev) =>
              prev.degOffset === degOffset &&
              prev.maxDeg === maxDeg &&
              prev.isBridge === bridgeNow &&
              prev.atLimit === atLimit
                ? prev
                : { degOffset, maxDeg, isBridge: bridgeNow, atLimit },
            );
          }
        }
      }

      s3d.renderFrame({
        balls,
        cue: {
          visible: showCue,
          angle: visualAngleRef.current,
          pullPower: pullPowerRef.current,
          strokeOffsetPx: cueStrokeOffsetPx,
          opacity: cueOpacity,
          aimGuide,
          aimGuideLevel:
            m.phase === 'aiThinking' || remoteAimingNow ? 'short' : aimGuideLevelRef.current,
          stanceCenterAngle: stanceCenterAngleRef.current,
          stanceHalfArcRad: stanceHalfArcRef.current,
          showStanceArc:
            mode === 'aim' &&
            humanAimTurn &&
            pendingStrokeRef.current === null,
          atStanceLimit: atStanceLimitRef.current,
          walkPreviewAngle,
        },
        overlay: {
          bihActive,
          bihBehindHeadString: bihBehindLine,
          bihPreviewX: bihPreviewRef.current.x,
          bihPreviewY: bihPreviewRef.current.y,
          bihValid,
          breakMoveHint,
          highlightTargetId: m.variant === '9ball' ? getLowestRemainingBallId(balls) : null,
          calledPocketId: m.calledPocketId,
          showPocketCallPrompt: onEightNow && m.calledPocketId === null,
        },
        brawl: brawlRef.current,
        jukeboxTrack: jukeboxTrackRef.current,
        isShooting: m.phase === 'shooting',
        dt: rawDt,
        timeSec: now / 1000,
      });

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      billiardAudio.stopBrawlMusic();
      ro.disconnect();
      s3d.dispose();
      scene3dRef.current = null;
    };
  }, [
    ballsRef,
    beginCueStroke,
    handleBrawlEvents,
    onCameraModeChange,
    onEarnCash,
    onFinishBrawl,
    onMatchUpdate,
    onResetSpin,
    onSyncBallsUi,
    setPowerUi,
    themeId,
  ]);

  const isHumanTurn =
    match.phase === 'aiming' &&
    !pendingStrokeRef.current &&
    isLocalPlayerTurn(match, online.role);

  const canMoveCueBall = isHumanTurn && (match.isBreakShot || match.ballInHand);

  const getSlateHit = (clientX: number, clientY: number): Vec2 | null => {
    const canvas = canvasRef.current;
    const s3d = scene3dRef.current;
    if (!canvas || !s3d) return null;
    return s3d.screenToSlate(clientX, clientY, canvas.getBoundingClientRect());
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s3d = scene3dRef.current;
    if (!s3d) return;
    hoverClientPosRef.current = { x: e.clientX, y: e.clientY };

    // 0. BAR BRAWL 360° Look (Pointer Lock handles free mouse look via document mousemove; drag works as fallback!)
    if (matchRef.current.phase === 'brawling') {
      if (fpsPointerLockedRef.current) return;
      if (isWalkLookingRef.current && lastClientPosRef.current) {
        const dx = e.clientX - lastClientPosRef.current.x;
        const dy = e.clientY - lastClientPosRef.current.y;
        if (brawlLeftDownPosRef.current) {
          const moved = Math.hypot(
            e.clientX - brawlLeftDownPosRef.current.x,
            e.clientY - brawlLeftDownPosRef.current.y,
          );
          if (moved >= 8) brawlLeftDraggedRef.current = true;
        }
        s3d.camRig.walkYaw -= dx * 0.0052;
        s3d.camRig.walkPitch = Math.max(
          -0.65,
          Math.min(0.45, s3d.camRig.walkPitch - dy * 0.0038),
        );
        lastClientPosRef.current = { x: e.clientX, y: e.clientY };
      }
      return;
    }

    // When FPS mouse-locked in Walk 3D, document mousemove handles 360° look directly!
    if (fpsPointerLockedRef.current && cameraMode === 'walk') return;

    // 1. WALK LOOK (works anytime in Walk 3D — including mid-shot while balls roll AND during Move Cue Ball!)
    if (isWalkLookingRef.current && lastClientPosRef.current) {
      const dx = e.clientX - lastClientPosRef.current.x;
      const dy = e.clientY - lastClientPosRef.current.y;

      // During optional click-to-place mode, wait until pointer drags >= 6px before locking out click-to-drop
      if (bihPointerDownPosRef.current && !bihLookDraggedRef.current) {
        const totalMove = Math.hypot(
          e.clientX - bihPointerDownPosRef.current.x,
          e.clientY - bihPointerDownPosRef.current.y,
        );
        if (bihDownButtonRef.current === 2 || totalMove >= 6) {
          bihLookDraggedRef.current = true;
        } else {
          return;
        }
      }

      s3d.cancelShotStandBlend();

      s3d.camRig.walkYaw -= dx * 0.0048;
      s3d.camRig.walkPitch = Math.max(
        -1.18,
        Math.min(0.42, s3d.camRig.walkPitch - dy * 0.0038),
      );
      lastClientPosRef.current = { x: e.clientX, y: e.clientY };
      return;
    }

    // 2. Live Cue Ball drag (click-and-hold on cue ball) OR optional Move Cue Ball hover mode
    if (canMoveCueBall && (isDraggingCueRef.current || placingCueMode)) {
      const pt = getSlateHit(e.clientX, e.clientY);
      if (pt) {
        const behindLine = match.isBreakShot ? true : match.behindHeadString;
        const maxX = behindLine ? HEAD_STRING_X - BALL_R * 0.2 : 1000 - BALL_R - 2;
        const cx = Math.max(BALL_R + 2, Math.min(maxX, pt.x));
        const cy = Math.max(BALL_R + 2, Math.min(PLAY_H - BALL_R - 2, pt.y));
        bihPreviewRef.current = { x: cx, y: cy };
        const cue = ballsRef.current.find((b) => b.id === 0);
        if (cue && isValidCueBallPlacement(ballsRef.current, cx, cy, behindLine)) {
          cue.x = cx;
          cue.y = cy;
          if (match.mode === 'online') {
            online.onSendCuePos(cue.x, cue.y);
          }
        }
      }
      return;
    }

    // 3. Right-Click vertical/pull-back Power Draw (locks aim angle 100%!)
    if (isPullingRef.current && isHumanTurn) {
      const pulledPx = e.clientY - pullStartYRef.current;
      const power = Math.max(0, Math.min(1, pulledPx / 195));
      pullPowerRef.current = power;
      setPowerUi(power);
      return;
    }

    // Hover feedback when pointer is over the movable cue ball (Break Shot or Ball-in-Hand)
    if (canMoveCueBall && !isAimDraggingRef.current && !isPullingRef.current && canvasRef.current) {
      const overCue = s3d.hitsCueBall(e.clientX, e.clientY, canvasRef.current.getBoundingClientRect());
      if (overCue !== hoveringMovableCue) {
        setHoveringMovableCue(overCue);
      }
    } else if (hoveringMovableCue) {
      setHoveringMovableCue(false);
    }

    // 4. AIM MODE: Left-Drag fine-pivots cue within planted stance cone!
    if (isAimDraggingRef.current && isHumanTurn && lastClientPosRef.current) {
      const dx = e.clientX - lastClientPosRef.current.x;
      const dy = e.clientY - lastClientPosRef.current.y;
      const distPx = Math.hypot(dx, dy);
      if (distPx > 2) aimDragMovedRef.current = true;

      const fine = keysHeldRef.current.has('ShiftLeft') || keysHeldRef.current.has('ShiftRight');

      if (cameraMode === 'aim') {
        const speedScale = fine ? 0.12 : distPx < 3 ? 0.28 : distPx < 8 ? 0.55 : 0.85;
        applyStanceClampedAim(aimAngleRef.current + dx * 0.0036 * speedScale);
        s3d.camRig.aimHeight = Math.max(
          0.04,
          Math.min(1, s3d.camRig.aimHeight + dy * 0.0018),
        );
      }
      lastClientPosRef.current = { x: e.clientX, y: e.clientY };
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s3d = scene3dRef.current;
    const canvas = canvasRef.current;
    if (!s3d || !canvas) return;
    const rect = canvas.getBoundingClientRect();

    // 0. BAR BRAWL Controls: Lock mouse into true FPS look (NEVER call setPointerCapture during brawling —
    //    Chromium cancels requestPointerLock if pointer capture is set on the same pointerdown event!)
    if (matchRef.current.phase === 'brawling' && brawlRef.current) {
      const brawl = brawlRef.current;
      const wasLocked = fpsPointerLockedRef.current;
      if (!wasLocked) {
        requestFpsPointerLock();
      }
      if (e.button === 2) {
        brawlBlockingRef.current = true;
        return;
      }
      if (e.button === 0) {
        if (!wasLocked) {
          isWalkLookingRef.current = true;
          lastClientPosRef.current = { x: e.clientX, y: e.clientY };
          brawlLeftDownPosRef.current = { x: e.clientX, y: e.clientY };
          brawlLeftDraggedRef.current = false;
        }

        // When pointer-locked, EVERY weapon (including Bottle & Chalk!) fires/throws instantly on Left-Click!
        // When unlocked (fallback), melee fires immediately and throwables fire on quick tap in pointerUp.
        if (wasLocked || (brawl.playerWeapon !== 'bottle' && brawl.playerWeapon !== 'chalk')) {
          const fwd = s3d.getWalkForward3D();
          const evs = triggerPlayerBrawlAction({
            brawl,
            action: 'primary',
            playerX: s3d.camRig.walkPos.x,
            playerY: s3d.camRig.walkPos.y,
            playerZ: s3d.camRig.walkPos.z,
            lookDirX: fwd.x,
            lookDirY: fwd.y,
            lookDirZ: fwd.z,
          });
          handleBrawlEvents(evs, s3d);
        }
      }
      return;
    }

    // Right-Click during optional Move Cue Ball toggle -> look 360° freely around the table!
    if (e.button === 2) {
      if (canMoveCueBall && placingCueMode) {
        if (cameraMode !== 'walk') onCameraModeChange('walk');
        e.currentTarget.setPointerCapture(e.pointerId);
        isWalkLookingRef.current = true;
        bihDownButtonRef.current = 2;
        bihLookDraggedRef.current = true;
        bihPointerDownPosRef.current = { x: e.clientX, y: e.clientY };
        lastClientPosRef.current = { x: e.clientX, y: e.clientY };
        return;
      }
      if (!isHumanTurn) return;
      if (cameraMode === 'walk') {
        onCameraModeChange('aim');
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      isAimDraggingRef.current = false;
      isPullingRef.current = true;
      pullStartYRef.current = e.clientY;
      pullPowerRef.current = 0;
      setPowerUi(0);
      return;
    }

    if (e.button !== 0) return;

    // 1. Optional Move Cue Ball click-to-drop mode:
    //    - Quick Click drops the ball right there and exits toggle (you can still drag it again anytime!)
    //    - Click & Drag rotates your 3D view left/right 360° so you can see the whole table!
    if (canMoveCueBall && placingCueMode) {
      if (cameraMode !== 'walk') onCameraModeChange('walk');
      e.currentTarget.setPointerCapture(e.pointerId);
      isWalkLookingRef.current = true;
      bihDownButtonRef.current = 0;
      bihLookDraggedRef.current = false;
      bihPointerDownPosRef.current = { x: e.clientX, y: e.clientY };
      lastClientPosRef.current = { x: e.clientX, y: e.clientY };
      return;
    }

    const activeClientX = fpsPointerLockedRef.current ? rect.left + rect.width * 0.5 : e.clientX;
    const activeClientY = fpsPointerLockedRef.current ? rect.top + rect.height * 0.5 : e.clientY;

    // 2. Direct 3D Grab & Drag Cue Ball (works IDENTICALLY when mouse-locked AND unlocked!)
    //    Point at the cue ball & hold Left-Click: camera holds steady so your mouse drags the ball
    //    smoothly 1:1 across the table while you can STILL walk/run (WASD + Shift) & turn (Q/E)!
    if (
      canMoveCueBall &&
      s3d.hitsCueBall(activeClientX, activeClientY, rect, fpsPointerLockedRef.current ? 2.3 : 1.65)
    ) {
      if (!fpsPointerLockedRef.current) {
        e.currentTarget.setPointerCapture(e.pointerId);
      } else {
        lockedDragPosRef.current = { x: activeClientX, y: activeClientY };
      }
      isDraggingCueRef.current = true;
      setIsDraggingCueUi(true);
      const cue = ballsRef.current.find((b) => b.id === 0);
      if (cue) bihPreviewRef.current = { x: cue.x, y: cue.y };
      return;
    }

    // 3. Direct 3D Click on a Pocket when on the 8-Ball -> Call Pocket! (Works both locked & unlocked!)
    if (
      isHumanTurn &&
      match.variant === '8ball' &&
      match.mode !== 'practice' &&
      isPlayerOnEightBall(ballsRef.current, match.groups[match.currentPlayer - 1])
    ) {
      const pt = getSlateHit(activeClientX, activeClientY);
      if (pt) {
        for (const p of POCKETS) {
          if (Math.hypot(pt.x - p.x, pt.y - p.y) < p.visualRadius + 18) {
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
    }

    // 4. Camera Look (WALK: always lock mouse into FPS 360° look — never setPointerCapture!) or Smooth Cue Aim (AIM)
    lastClientPosRef.current = { x: e.clientX, y: e.clientY };

    if (cameraMode === 'walk') {
      if (!fpsPointerLockedRef.current) {
        requestFpsPointerLock();
        isWalkLookingRef.current = true;
      }
    } else if (isHumanTurn) {
      e.currentTarget.setPointerCapture(e.pointerId);
      isAimDraggingRef.current = true;
      aimDragMovedRef.current = false;
      lastSlatePosRef.current = getSlateHit(e.clientX, e.clientY);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (matchRef.current.phase === 'brawling') {
      if (e.button === 2) {
        brawlBlockingRef.current = false;
        return;
      }
      if (isWalkLookingRef.current) {
        isWalkLookingRef.current = false;
        lastClientPosRef.current = null;
        const brawl = brawlRef.current;
        const s3d = scene3dRef.current;
        if (
          brawl &&
          s3d &&
          !brawlLeftDraggedRef.current &&
          (brawl.playerWeapon === 'bottle' || brawl.playerWeapon === 'chalk')
        ) {
          const fwd = s3d.getWalkForward3D();
          const evs = triggerPlayerBrawlAction({
            brawl,
            action: 'primary',
            playerX: s3d.camRig.walkPos.x,
            playerY: s3d.camRig.walkPos.y,
            playerZ: s3d.camRig.walkPos.z,
            lookDirX: fwd.x,
            lookDirY: fwd.y,
            lookDirZ: fwd.z,
          });
          handleBrawlEvents(evs, s3d);
        }
        brawlLeftDownPosRef.current = null;
        brawlLeftDraggedRef.current = false;
      }
      return;
    }

    if (isDraggingCueRef.current) {
      isDraggingCueRef.current = false;
      lockedDragPosRef.current = null;
      setIsDraggingCueUi(false);
      const cue = ballsRef.current.find((b) => b.id === 0);
      const s3d = scene3dRef.current;
      if (cue && s3d && cameraMode === 'aim') {
        const newAngle = s3d.getApproachAngleToCue(cue);
        const cueDistM = s3d.getDistanceToCue(cue);
        stanceCenterAngleRef.current = newAngle;
        stanceHalfArcRef.current = getStanceHalfArcRad(cueDistM);
        stanceIsBridgeRef.current = cueDistM > 1.72;
        aimAngleRef.current = newAngle;
        atStanceLimitRef.current = false;
      }
      return;
    }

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

    if (isWalkLookingRef.current) {
      isWalkLookingRef.current = false;
      lastClientPosRef.current = null;

      // If this was a clean Left-Click (not a 360° look drag) during Move Cue Ball mode -> drop cue ball & release!
      const wasPlacementClick =
        bihPointerDownPosRef.current !== null &&
        bihDownButtonRef.current === 0 &&
        !bihLookDraggedRef.current &&
        canMoveCueBall &&
        placingCueMode;

      bihPointerDownPosRef.current = null;
      bihLookDraggedRef.current = false;
      bihDownButtonRef.current = -1;

      if (wasPlacementClick) {
        const pt = getSlateHit(e.clientX, e.clientY);
        const behindLine = match.isBreakShot ? true : match.behindHeadString;
        if (pt) {
          const maxX = behindLine ? HEAD_STRING_X - BALL_R * 0.2 : 1000 - BALL_R - 2;
          const cx = Math.max(BALL_R + 2, Math.min(maxX, pt.x));
          const cy = Math.max(BALL_R + 2, Math.min(PLAY_H - BALL_R - 2, pt.y));
          if (isValidCueBallPlacement(ballsRef.current, cx, cy, behindLine)) {
            const cue = ballsRef.current.find((b) => b.id === 0);
            if (cue) {
              cue.x = cx;
              cue.y = cy;
              cue.pocketed = false;
              cue.dropping = false;
              if (match.mode === 'online') {
                online.onSendCuePos(cue.x, cue.y);
              }
            }
            setPlacingCueMode(false);
          }
        }
      }
      return;
    }

    if (isAimDraggingRef.current) {
      isAimDraggingRef.current = false;
      // Single click on any ball in Top View points straight at it!
      if (!aimDragMovedRef.current && cameraMode === 'top') {
        const pt = getSlateHit(e.clientX, e.clientY);
        const cue = ballsRef.current.find((b) => b.id === 0);
        if (pt && cue && !cue.pocketed && Math.hypot(pt.x - cue.x, pt.y - cue.y) > BALL_R) {
          aimAngleRef.current = Math.atan2(pt.y - cue.y, pt.x - cue.x);
        }
      }
      lastClientPosRef.current = null;
      lastSlatePosRef.current = null;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!isHumanTurn || placingCueMode || isDraggingCueRef.current || isPullingRef.current) return;
    if (cameraMode === 'walk') return;
    const fine = keysHeldRef.current.has('ShiftLeft') || keysHeldRef.current.has('ShiftRight');
    const step = (fine ? 0.0007 : 0.0024) * (e.deltaY > 0 ? 1 : -1);
    applyStanceClampedAim(aimAngleRef.current + step);
  };

  // Vertical SHOOT Power Bar handlers
  const updatePowerBar = (clientY: number) => {
    const el = powerBarRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    pullPowerRef.current = ratio;
    setPowerUi(ratio);
  };

  const handlePowerBarDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isHumanTurn || placingCueMode || isDraggingCueRef.current) return;
    if (cameraMode === 'walk') {
      const s3d = scene3dRef.current;
      if (s3d && s3d.getDistanceToTableRail() > MAX_TABLE_STAND_DIST_M) {
        showReachNotice('Walk up to the table rail (WASD) & press F to take your stance first');
        return;
      }
      onCameraModeChange('aim');
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    powerBarDraggingRef.current = true;
    updatePowerBar(e.clientY);
  };

  const handlePowerBarMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!powerBarDraggingRef.current) return;
    updatePowerBar(e.clientY);
  };

  const handlePowerBarUp = () => {
    if (!powerBarDraggingRef.current) return;
    powerBarDraggingRef.current = false;
    const power = pullPowerRef.current;
    if (power >= 0.05 && matchRef.current.phase === 'aiming') {
      beginCueStroke(aimAngleRef.current, power, spinRef.current);
    } else {
      pullPowerRef.current = 0;
      setPowerUi(0);
    }
  };

  return (
    <div className="stage-3d-wrap">
      <div ref={containerRef} className="canvas-3d-box">
        <canvas
          ref={canvasRef}
          className={`pool-canvas-3d ${placingCueMode || hoveringMovableCue ? 'is-bih' : ''}`}
          onClick={(e) => {
            if (fpsPointerLockedRef.current || !shouldUseFpsPointerLock()) return;
            // Don't hijack direct cue ball drag click on Break / Ball-in-Hand!
            if (
              matchRef.current.phase !== 'brawling' &&
              canMoveCueBall &&
              scene3dRef.current &&
              canvasRef.current &&
              scene3dRef.current.hitsCueBall(
                e.clientX,
                e.clientY,
                canvasRef.current.getBoundingClientRect(),
              )
            ) {
              return;
            }
            requestFpsPointerLock();
          }}
          onPointerMove={handlePointerMove}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
          onContextMenu={(e) => e.preventDefault()}
        />

        {/* Subtle FPS center reticle dot when mouse-locked in Walk 3D (glows cyan when aimed at cue ball!) */}
        {fpsPointerLocked && match.phase !== 'brawling' && cameraMode === 'walk' && !isDraggingCueUi && (
          <div
            className={`walk-fps-reticle ${canMoveCueBall && hoveringMovableCue ? 'is-grab' : ''}`}
            aria-hidden="true"
          />
        )}

        {/* Steady-camera virtual grab cursor shown while holding Left-Click to drag the cue ball while mouse-locked */}
        {fpsPointerLocked && isDraggingCueUi && (
          <div ref={lockedDragCursorElRef} className="locked-drag-cursor" aria-hidden="true" />
        )}

        {/* Active 3D Bar Brawl Arcade HUD Overlay */}
        {brawlHud && <BrawlHudOverlay hud={brawlHud} pointerLocked={fpsPointerLocked} />}

        {/* Bottom Floating Stance Reach & Limit HUD (hidden during active Bar Brawl!) */}
        {match.phase !== 'brawling' && (
          <div className="camera-dock-floating">
            {reachToast ? (
              <div className="stance-hud-pill is-warn" role="status">
                <AlertCircle size={14} />
                <span>{reachToast}</span>
              </div>
            ) : match.phase === 'shooting' && cameraMode === 'walk' ? (
              <div className="stance-hud-pill is-aim">
                <Footprints size={14} />
                <span>
                  Watching Shot · <kbd>WASD</kbd> Walk ·{' '}
                  {fpsPointerLocked ? 'Mouse Look 360°' : 'Click View to Lock Mouse'}
                </span>
              </div>
            ) : canMoveCueBall && placingCueMode ? (
              <div className="stance-hud-pill is-aim">
                <Move size={14} />
                <span>
                  Place Cue Ball · <kbd>Drag</kbd> Look 360° · <kbd>WASD</kbd> Walk · <strong>Click Felt</strong> to Drop ·{' '}
                  <kbd>V</kbd> 2D
                </span>
              </div>
            ) : isHumanTurn && !placingCueMode && cameraMode === 'walk' ? (
              walkReachInfo.atTable ? (
                <button
                  type="button"
                  className="stance-hud-pill is-ready"
                  onClick={() => onCameraModeChange('aim')}
                  title="Plant your feet at this rail and drop into your shooting stance [F]"
                >
                  <Crosshair size={14} />
                  <span>
                    {match.ballInHand
                      ? fpsPointerLocked
                        ? 'Ball-in-Hand · Hold L-Click on Ball to Drag · F Aim'
                        : 'Ball-in-Hand · Drag Cue Ball to Move · F Aim'
                      : walkReachInfo.isBridge
                      ? 'Bridge Reach · F or R-Click to Aim'
                      : 'Rail Stance · F or R-Click to Aim'}
                  </span>
                </button>
              ) : (
                <div className="stance-hud-pill is-far">
                  <Footprints size={14} />
                  <span>
                    {match.ballInHand
                      ? `Ball-in-Hand · Walk up to table (WASD) · ${walkReachInfo.railDistM.toFixed(1)}m from rail`
                      : `Walk up to the table rail (WASD) · ${walkReachInfo.railDistM.toFixed(1)}m from rail`}
                  </span>
                </div>
              )
            ) : isHumanTurn && !placingCueMode && cameraMode === 'aim' ? (
              <div className={`stance-hud-pill ${aimStanceUi.atLimit ? 'is-warn' : 'is-aim'}`}>
                <Crosshair size={14} />
                {aimStanceUi.atLimit ? (
                  <span>
                    Stance limit (±{aimStanceUi.maxDeg}°) · Press <kbd>F</kbd> to stand up &amp; walk around
                  </span>
                ) : (
                  <span>
                    {aimStanceUi.isBridge ? 'Bridge Reach' : 'Rail Stance'} · Pivot{' '}
                    <strong className="mono">
                      {aimStanceUi.degOffset > 0 ? `+${aimStanceUi.degOffset}°` : `${aimStanceUi.degOffset}°`}
                    </strong>{' '}
                    / ±{aimStanceUi.maxDeg}° · <kbd>F</kbd> Reposition
                  </span>
                )}
              </div>
            ) : null}

            {canMoveCueBall && (
              <button
                type="button"
                className={`move-cue-pill ${placingCueMode ? 'is-active' : ''}`}
                onClick={() => {
                  setPlacingCueMode((prev) => {
                    const next = !prev;
                    if (next && cameraMode !== 'walk') onCameraModeChange('walk');
                    return next;
                  });
                }}
                title={
                  match.isBreakShot || match.behindHeadString
                    ? 'Reposition cue ball anywhere behind the break line (or drag the cue ball directly)'
                    : 'Reposition cue ball anywhere on the table (or drag the cue ball directly)'
                }
              >
                <Move size={14} />
                <span>{placingCueMode ? 'Done Moving' : 'Move Cue Ball'}</span>
              </button>
            )}

            {isHumanTurn &&
              !placingCueMode &&
              match.mode !== 'online' &&
              match.barVibe !== 'chill' &&
              cameraMode === 'walk' && (
              <button
                type="button"
                className="provoke-brawl-pill"
                onClick={() => {
                  requestFpsPointerLock();
                  onProvokeBrawl();
                }}
                title="Talk trash to spark a 3D Bar Brawl right now [T]"
              >
                <Swords size={14} />
                <span>Provoke</span>
                <kbd>T</kbd>
              </button>
            )}

            {nearJukebox && cameraMode === 'walk' && (
              <button
                type="button"
                className="jukebox-near-pill"
                onClick={onCycleJukebox}
                title="Switch pub Jukebox music track [J]"
              >
                <Music size={14} />
                <span>Jukebox: {getJukeboxTrack(jukeboxTrack).title}</span>
                <kbd>J</kbd>
              </button>
            )}
          </div>
        )}

        {/* Floating Frosted-Glass Vertical SHOOT Power Bar inside Right Edge of 3D Stage (hidden during Brawl) */}
        {match.phase !== 'brawling' && (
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
        )}
      </div>
    </div>
  );
};
