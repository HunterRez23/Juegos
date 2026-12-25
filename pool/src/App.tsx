import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Coins,
  Crosshair,
  Footprints,
  Globe,
  LayoutGrid,
  Maximize2,
  MessageSquare,
  Minimize2,
  Music,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Trophy,
  User,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import { BallRackTray } from './components/BallRackTray';
import { CueShopModal } from './components/CueShopModal';
import { OnlineModal } from './components/OnlineModal';
import { PoolScene3DCanvas } from './components/PoolScene3DCanvas';
import { PoolTableCanvas } from './components/PoolTableCanvas';
import { SetupModal } from './components/SetupModal';
import { SpinControl } from './components/SpinControl';
import { AiShotPlan } from './game/ai';
import { billiardAudio } from './game/audio';
import {
  applySerializedBalls,
  extractSyncedMatchFields,
  isLocalPlayerTurn,
  loadSavedPlayerName,
  OnlineConnStatus,
  OnlinePacket,
  OnlineTableBridge,
  PendingTurnSync,
  PoolOnlineClient,
  readInitialRoomCodeFromUrl,
  RemoteAimSnapshot,
  RemoteShotCommand,
  savePlayerName,
  serializeBalls,
} from './game/online';
import { createEmptyShotTelemetry, createRack } from './game/physics';
import {
  buyOrEquipCue,
  CueSkinId,
  getCueSkin,
  getJukeboxTrack,
  getNextJukeboxTrackId,
  JukeboxTrackId,
  loadPlayerProfile,
  PlayerProfileState,
  savePlayerProfile,
} from './game/progression';
import { getLowestRemainingBallId, isPlayerOnEightBall } from './game/rules';
import { CameraMode3D } from './game/scene3d';
import { TABLE_THEMES } from './game/table';
import {
  AiDifficulty,
  AimGuideLevel,
  BallState,
  BarVibe,
  BrawlResultSummary,
  BrawlTriggerKind,
  CueSpin,
  OnlineRole,
  PlayMode,
  PoolMatchState,
  PoolVariant,
  ShotTelemetry,
  TableThemeId,
} from './game/types';

function makePlayerNames(
  mode: PlayMode,
  aiDifficulty: AiDifficulty,
  customNames?: [string, string],
): [string, string] {
  if (customNames) return customNames;
  if (mode === 'online') return ['Host', 'Guest'];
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
  barVibe?: BarVibe;
  customNames?: [string, string];
  p1Wins?: number;
  p2Wins?: number;
  brawlWins?: number;
  brawlLosses?: number;
}): PoolMatchState {
  const names = makePlayerNames(opts.mode, opts.aiDifficulty, opts.customNames);
  return {
    variant: opts.variant,
    mode: opts.mode,
    aiDifficulty: opts.aiDifficulty,
    barVibe: opts.mode === 'online' ? 'chill' : opts.barVibe ?? 'classic',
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
    hotStreak: 0,
    lastBrawlShotCount: 0,
    brawlTrigger: null,
    brawlPrePhase: null,
    brawlLastResult: null,
    brawlWins: opts.brawlWins ?? 0,
    brawlLosses: opts.brawlLosses ?? 0,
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
  const [showCueShop, setShowCueShop] = useState<boolean>(false);
  const [showOnlineModal, setShowOnlineModal] = useState<boolean>(false);
  const [initialInviteCode] = useState<string | undefined>(() => readInitialRoomCodeFromUrl() ?? undefined);
  const [onlinePlayerName, setOnlinePlayerName] = useState<string>(() => loadSavedPlayerName());
  const [onlineStatus, setOnlineStatus] = useState<OnlineConnStatus>('idle');
  const [onlineMessage, setOnlineMessage] = useState<string>('');
  const [onlineRoomCode, setOnlineRoomCode] = useState<string>('');
  const [onlineRole, setOnlineRole] = useState<OnlineRole | null>(null);
  const [emoteToast, setEmoteToast] = useState<{ from: string; text: string; key: number } | null>(null);
  const emoteToastTimerRef = useRef<number | null>(null);
  const onlineClientRef = useRef<PoolOnlineClient | null>(null);
  const onlineRoleRef = useRef<OnlineRole | null>(null);
  onlineRoleRef.current = onlineRole;
  const onlineNameRef = useRef<string>(onlinePlayerName);
  onlineNameRef.current = onlinePlayerName;
  const hostVariantRef = useRef<PoolVariant>('8ball');
  const shotSeqCounterRef = useRef<number>(0);

  // Shared Online P2P refs (persist cleanly across 3D <-> 2D switches!)
  const remoteAimRef = useRef<RemoteAimSnapshot | null>(null);
  const remoteShotQueueRef = useRef<RemoteShotCommand | null>(null);
  const pendingTurnSyncRef = useRef<PendingTurnSync | null>(null);
  const isRemoteShotRef = useRef<boolean>(false);
  const [jukeboxTrack, setJukeboxTrack] = useState<JukeboxTrackId>('off');
  const [profile, setProfile] = useState<PlayerProfileState>(() => loadPlayerProfile());
  const [cashToast, setCashToast] = useState<{ amount: number; reason: string; key: number } | null>(
    null,
  );
  const cashToastTimerRef = useRef<number | null>(null);
  const [rackVersion, setRackVersion] = useState<number>(0);

  const equippedCueSkin = useMemo(() => getCueSkin(profile.equippedCue), [profile.equippedCue]);

  const awardCash = useCallback(
    (
      amount: number,
      reason: string,
      stats?: { pots?: number; rackWins?: number; brawlWins?: number },
    ) => {
      if (amount <= 0) return;
      setProfile((prev) => {
        const next: PlayerProfileState = {
          ...prev,
          cash: prev.cash + amount,
          totalPots: prev.totalPots + (stats?.pots ?? 0),
          totalRackWins: prev.totalRackWins + (stats?.rackWins ?? 0),
          totalBrawlWins: prev.totalBrawlWins + (stats?.brawlWins ?? 0),
        };
        savePlayerProfile(next);
        return next;
      });
      billiardAudio.playCashChime();
      setCashToast({ amount, reason, key: Date.now() });
      if (cashToastTimerRef.current !== null) {
        window.clearTimeout(cashToastTimerRef.current);
      }
      cashToastTimerRef.current = window.setTimeout(() => {
        setCashToast(null);
        cashToastTimerRef.current = null;
      }, 2400);
    },
    [],
  );

  const handleSelectCueSkin = useCallback((skinId: CueSkinId) => {
    setProfile((prev) => {
      const res = buyOrEquipCue(prev, skinId);
      if (res.error) return prev;
      savePlayerProfile(res.profile);
      if (res.purchased) {
        billiardAudio.playCashChime();
      }
      return res.profile;
    });
  }, []);

  const handleCycleJukebox = useCallback(() => {
    setJukeboxTrack((prev) => {
      const next = getNextJukeboxTrackId(prev);
      billiardAudio.setJukeboxTrack(next);
      return next;
    });
  }, []);

  useEffect(() => {
    return () => {
      billiardAudio.setJukeboxTrack('off');
      if (cashToastTimerRef.current !== null) {
        window.clearTimeout(cashToastTimerRef.current);
      }
    };
  }, []);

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
    createInitialMatch({ variant: '8ball', mode: 'ai', aiDifficulty: 'hustler', barVibe: 'classic' }),
  );
  const matchRef = useRef(match);
  matchRef.current = match;
  const [spin, setSpin] = useState<CueSpin>({ x: 0, y: 0 });
  const matchPhaseRef = useRef(match.phase);
  matchPhaseRef.current = match.phase;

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
      if (matchPhaseRef.current === 'brawling') return;

      if (e.code === 'KeyF') {
        setCameraMode((prev) => (prev === 'aim' ? 'walk' : 'aim'));
      } else if (e.code === 'KeyV') {
        setCameraMode((prev) => (prev === 'top' ? 'aim' : 'top'));
      } else if (e.code === 'KeyJ') {
        handleCycleJukebox();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCycleJukebox]);

  // Automatically snap from 2D View straight into 3D Walk first-person if a Bar Brawl erupts!
  useEffect(() => {
    if (match.phase === 'brawling' && cameraMode !== 'walk') {
      setCameraMode('walk');
    }
  }, [match.phase, cameraMode]);

  const handleProvokeBrawl = useCallback(() => {
    setMatch((prev) => {
      if (prev.phase !== 'aiming') return prev;
      return {
        ...prev,
        phase: 'brawling',
        brawlTrigger: 'provoke' as BrawlTriggerKind,
        brawlPrePhase: 'aiming',
        lastBrawlShotCount: prev.shotCount,
        statusBanner: 'BAR BRAWL! Square up around the pool table!',
        statusTone: 'foul',
      };
    });
    setCameraMode('walk');
  }, []);

  const handleFinishBrawl = useCallback(
    (result: BrawlResultSummary) => {
      if (result.won) {
        const reward = 85 + result.counters * 25;
        awardCash(
          reward,
          result.counters > 0
            ? `Bar Brawl KO (+${result.counters} Counter Bonus)`
            : 'Bar Brawl Victory!',
          { brawlWins: 1 },
        );
      }
      setMatch((prev) => {
      const nextBrawlWins = prev.brawlWins + (result.won ? 1 : 0);
      const nextBrawlLosses = prev.brawlLosses + (result.won ? 0 : 1);

      // End-of-game sore-loser showdown -> proceed to upgraded Victory Modal!
      if (prev.brawlPrePhase === 'gameOver') {
        const wonPool = prev.winner === 1;
        const upgradedReason =
          wonPool && result.won
            ? `${prev.winReason ?? 'Won the rack!'} Plus a clean Bar Brawl KO!`
            : wonPool && !result.won
            ? `${prev.winReason ?? 'Won the rack!'} …lost the post-match bar fight though.`
            : !wonPool && result.won
            ? `${prev.winReason ?? 'Lost the rack'} — but you won the bar fight!`
            : prev.winReason ?? 'Rough night at the pool hall.';
        return {
          ...prev,
          phase: 'gameOver',
          brawlTrigger: null,
          brawlPrePhase: null,
          brawlLastResult: result,
          brawlWins: nextBrawlWins,
          brawlLosses: nextBrawlLosses,
          winReason: upgradedReason,
          statusBanner: result.headline,
          statusTone: result.won ? 'win' : 'foul',
        };
      }

      // Mid-game / Provoke brawl -> seamlessly resume exact untouched pool table!
      // Winner of the brawl claims Ball-in-Hand!
      const nextPlayer: 1 | 2 =
        prev.mode === 'practice' ? 1 : result.won ? 1 : 2;
      return {
        ...prev,
        phase: 'aiming',
        currentPlayer: nextPlayer,
        ballInHand: prev.mode === 'practice' ? result.won : true,
        behindHeadString: false,
        brawlTrigger: null,
        brawlPrePhase: null,
        brawlLastResult: result,
        brawlWins: nextBrawlWins,
        brawlLosses: nextBrawlLosses,
        statusBanner: result.won
          ? `Brawl Won! ${prev.playerNames[0]} takes Ball-in-Hand — drag cue ball or aim`
          : prev.mode === 'practice'
          ? 'Bouncer broke it up! Back to the table'
          : `Bouncer broke it up · ${prev.playerNames[1]} gets Ball-in-Hand`,
        statusTone: result.won ? 'good' : 'foul',
      };
    });
    },
    [awardCash],
  );

  const handleInstantBarVibeChange = useCallback((nextVibe: BarVibe) => {
    setMatch((prev) => ({ ...prev, barVibe: nextVibe }));
  }, []);

  const startFreshRack = useCallback(
    (opts: {
      variant: PoolVariant;
      mode: PlayMode;
      aiDifficulty: AiDifficulty;
      barVibe?: BarVibe;
      customNames?: [string, string];
      keepScore?: boolean;
    }) => {
      // If currently in an Online 1v1 room and clicking New Rack / Rematch / Variant switch:
      if (opts.mode === 'online' && onlineClientRef.current?.isConnected()) {
        if (onlineRoleRef.current === 2) {
          // Guest asks Host to generate the authoritative rack so both peers start identically!
          onlineClientRef.current.send({
            type: 'rackRequest',
            variant: opts.variant,
            keepScore: Boolean(opts.keepScore),
          });
          return;
        }
      } else if (opts.mode !== 'online' && onlineClientRef.current) {
        // Switching back to offline AI / 2P Local / Practice cleanly closes any online room
        onlineClientRef.current.disconnect(false);
        setOnlineRole(null);
        setOnlineRoomCode('');
        setOnlineStatus('idle');
      }

      billiardAudio.stopBrawlMusic();
      const freshBalls = createRack(opts.variant);
      ballsRef.current = freshBalls;
      sharedAimAngleRef.current = 0;
      sharedTelemetryRef.current = createEmptyShotTelemetry();
      sharedShotLegalTargetsRef.current = [];
      sharedShotWasOnEightRef.current = false;
      sharedAiPlanRef.current = null;
      remoteAimRef.current = null;
      remoteShotQueueRef.current = null;
      pendingTurnSyncRef.current = null;
      isRemoteShotRef.current = false;
      setUiBalls([...freshBalls]);
      setSpin({ x: 0, y: 0 });
      setRackVersion((v) => v + 1);

      const prevMatch = matchRef.current;
      const nextMatch = createInitialMatch({
        variant: opts.variant,
        mode: opts.mode,
        aiDifficulty: opts.aiDifficulty,
        barVibe: opts.barVibe ?? prevMatch.barVibe,
        customNames:
          opts.customNames ?? (opts.mode === 'online' ? prevMatch.playerNames : undefined),
        p1Wins: opts.keepScore ? prevMatch.p1Wins : 0,
        p2Wins: opts.keepScore ? prevMatch.p2Wins : 0,
        brawlWins: opts.keepScore ? prevMatch.brawlWins : 0,
        brawlLosses: opts.keepScore ? prevMatch.brawlLosses : 0,
      });
      setMatch(nextMatch);

      if (opts.mode === 'online' && onlineRoleRef.current === 1 && onlineClientRef.current?.isConnected()) {
        onlineClientRef.current.send({
          type: 'rackSync',
          balls: serializeBalls(freshBalls),
          match: extractSyncedMatchFields(nextMatch),
        });
      }
    },
    [],
  );

  // Open Join Room modal automatically if launched from a shared invite URL (?room=XXXXX)
  useEffect(() => {
    if (initialInviteCode) {
      setShowOnlineModal(true);
    }
  }, [initialInviteCode]);

  const showEmoteBanner = useCallback((from: string, text: string) => {
    setEmoteToast({ from, text, key: Date.now() });
    if (emoteToastTimerRef.current !== null) {
      window.clearTimeout(emoteToastTimerRef.current);
    }
    emoteToastTimerRef.current = window.setTimeout(() => {
      setEmoteToast(null);
      emoteToastTimerRef.current = null;
    }, 2800);
  }, []);

  const applyRemoteRackOrTurn = useCallback(
    (syncedBalls: ReturnType<typeof serializeBalls>, syncedMatch: ReturnType<typeof extractSyncedMatchFields>, isNewRack: boolean) => {
      if (isNewRack || ballsRef.current.length !== syncedBalls.length) {
        const fresh = createRack(syncedMatch.variant);
        applySerializedBalls(fresh, syncedBalls);
        ballsRef.current = fresh;
        setRackVersion((v) => v + 1);
      } else {
        applySerializedBalls(ballsRef.current, syncedBalls);
      }
      setUiBalls([...ballsRef.current]);
      setSpin({ x: 0, y: 0 });
      sharedAimAngleRef.current = 0;
      remoteAimRef.current = null;
      remoteShotQueueRef.current = null;
      pendingTurnSyncRef.current = null;
      isRemoteShotRef.current = false;

      setMatch((prev) => ({
        ...prev,
        mode: 'online',
        barVibe: 'chill',
        variant: syncedMatch.variant,
        currentPlayer: syncedMatch.currentPlayer,
        playerNames: syncedMatch.playerNames,
        groups: syncedMatch.groups,
        isBreakShot: syncedMatch.isBreakShot,
        ballInHand: syncedMatch.ballInHand,
        behindHeadString: syncedMatch.behindHeadString,
        calledPocketId: syncedMatch.calledPocketId,
        phase: syncedMatch.phase,
        winner: syncedMatch.winner,
        winReason: syncedMatch.winReason,
        statusBanner: syncedMatch.statusBanner,
        statusTone: syncedMatch.statusTone,
        shotCount: syncedMatch.shotCount,
        hotStreak: syncedMatch.hotStreak,
        p1Wins: syncedMatch.p1Wins,
        p2Wins: syncedMatch.p2Wins,
        brawlTrigger: null,
        brawlPrePhase: null,
      }));
    },
    [],
  );

  const ensureOnlineClient = useCallback(() => {
    if (onlineClientRef.current) return onlineClientRef.current;

    const client = new PoolOnlineClient({
      onStatusChange: (st, msg) => {
        setOnlineStatus(st);
        setOnlineMessage(msg ?? '');
      },
      onPeerConnected: (role) => {
        setOnlineRole(role);
        if (role === 2) {
          // Guest introduces themselves to Host so Host sends the authoritative rack & match state!
          client.send({
            type: 'hello',
            name: onlineNameRef.current.trim() || 'Guest',
          });
        }
      },
      onPeerDisconnected: () => {
        setMatch((prev) =>
          prev.mode === 'online'
            ? {
                ...prev,
                statusBanner: 'Opponent disconnected · Open Online 1v1 to host a new room',
                statusTone: 'foul',
              }
            : prev,
        );
      },
      onPacket: (pkt: OnlinePacket) => {
        if (pkt.type === 'hello' && onlineRoleRef.current === 1) {
          const hostName = onlineNameRef.current.trim() || 'Host';
          const guestName = pkt.name.trim() || 'Guest';
          const variant = hostVariantRef.current;
          const freshBalls = createRack(variant);
          ballsRef.current = freshBalls;
          setUiBalls([...freshBalls]);
          setSpin({ x: 0, y: 0 });
          setRackVersion((v) => v + 1);
          const freshMatch = createInitialMatch({
            variant,
            mode: 'online',
            aiDifficulty: 'hustler',
            barVibe: 'chill',
            customNames: [hostName, guestName],
          });
          setMatch(freshMatch);
          setShowOnlineModal(false);
          billiardAudio.playCashChime();

          client.send({
            type: 'welcome',
            hostName,
            balls: serializeBalls(freshBalls),
            match: extractSyncedMatchFields(freshMatch),
          });
        } else if (pkt.type === 'welcome') {
          applyRemoteRackOrTurn(pkt.balls, pkt.match, true);
          setShowOnlineModal(false);
          billiardAudio.playCashChime();
        } else if (pkt.type === 'aim') {
          remoteAimRef.current = { angle: pkt.angle, pullPower: pkt.pullPower, spin: pkt.spin };
        } else if (pkt.type === 'cuePos') {
          const cue = ballsRef.current.find((b) => b.id === 0);
          if (cue) {
            cue.x = pkt.x;
            cue.y = pkt.y;
            cue.pocketed = false;
            cue.dropping = false;
          }
        } else if (pkt.type === 'callPocket') {
          setMatch((prev) => ({
            ...prev,
            calledPocketId: pkt.pocketId,
            statusBanner: `${prev.playerNames[prev.currentPlayer - 1]} called a pocket for the 8-Ball`,
            statusTone: 'good',
          }));
        } else if (pkt.type === 'shot') {
          remoteShotQueueRef.current = {
            seq: pkt.seq,
            angle: pkt.angle,
            power: pkt.power,
            spin: pkt.spin,
            calledPocketId: pkt.calledPocketId,
            cueX: pkt.cueX,
            cueY: pkt.cueY,
          };
        } else if (pkt.type === 'turnSync') {
          if (matchRef.current.phase === 'shooting' && isRemoteShotRef.current) {
            pendingTurnSyncRef.current = { seq: pkt.seq, balls: pkt.balls, match: pkt.match };
          } else {
            applyRemoteRackOrTurn(pkt.balls, pkt.match, false);
          }
        } else if (pkt.type === 'rackRequest' && onlineRoleRef.current === 1) {
          startFreshRack({
            variant: pkt.variant,
            mode: 'online',
            aiDifficulty: 'hustler',
            keepScore: pkt.keepScore,
          });
        } else if (pkt.type === 'rackSync') {
          applyRemoteRackOrTurn(pkt.balls, pkt.match, true);
        } else if (pkt.type === 'emote') {
          showEmoteBanner(pkt.fromName, pkt.text);
        }
      },
    });

    onlineClientRef.current = client;
    return client;
  }, [applyRemoteRackOrTurn, showEmoteBanner, startFreshRack]);

  useEffect(() => {
    return () => {
      onlineClientRef.current?.disconnect(true);
      if (emoteToastTimerRef.current !== null) {
        window.clearTimeout(emoteToastTimerRef.current);
      }
    };
  }, []);

  const handleHostOnlineRoom = useCallback(
    (variant: PoolVariant) => {
      hostVariantRef.current = variant;
      savePlayerName(onlineNameRef.current);
      const client = ensureOnlineClient();
      const code = client.hostRoom();
      setOnlineRoomCode(code);
      setOnlineRole(1);
    },
    [ensureOnlineClient],
  );

  const handleJoinOnlineRoom = useCallback(
    (code: string) => {
      savePlayerName(onlineNameRef.current);
      const client = ensureOnlineClient();
      setOnlineRoomCode(code);
      setOnlineRole(2);
      client.joinRoom(code);
    },
    [ensureOnlineClient],
  );

  const handleLeaveOnlineRoom = useCallback(() => {
    onlineClientRef.current?.disconnect(false);
    setOnlineRole(null);
    setOnlineRoomCode('');
    setOnlineStatus('idle');
    setOnlineMessage('');
    setShowOnlineModal(false);
    if (matchRef.current.mode === 'online') {
      startFreshRack({
        variant: matchRef.current.variant,
        mode: 'ai',
        aiDifficulty: 'hustler',
        keepScore: false,
      });
    }
  }, [startFreshRack]);

  const handleSendQuickEmote = useCallback(
    (text: string) => {
      const myName = onlineNameRef.current.trim() || (onlineRole === 1 ? 'Host' : 'Guest');
      onlineClientRef.current?.send({ type: 'emote', text, fromName: myName });
      showEmoteBanner(myName, text);
    },
    [onlineRole, showEmoteBanner],
  );

  const onlineBridge = useMemo<OnlineTableBridge>(
    () => ({
      role: onlineRole,
      remoteAimRef,
      remoteShotQueueRef,
      pendingTurnSyncRef,
      isRemoteShotRef,
      onSendAim: (angle, pullPower, shotSpin) => {
        onlineClientRef.current?.sendAimThrottled(angle, pullPower, shotSpin);
      },
      onSendCuePos: (x, y) => {
        onlineClientRef.current?.sendCuePosThrottled(x, y);
      },
      onSendCallPocket: (pocketId) => {
        onlineClientRef.current?.send({ type: 'callPocket', pocketId });
      },
      onSendShot: (cmd) => {
        const seq = ++shotSeqCounterRef.current;
        onlineClientRef.current?.send({ type: 'shot', seq, ...cmd });
        return seq;
      },
      onSendTurnSync: (seq, balls, nextMatch) => {
        onlineClientRef.current?.send({
          type: 'turnSync',
          seq,
          balls: serializeBalls(balls),
          match: extractSyncedMatchFields(nextMatch),
        });
      },
      onConsumeTurnSync: (sync) => {
        applyRemoteRackOrTurn(sync.balls, sync.match, false);
      },
    }),
    [onlineRole, applyRemoteRackOrTurn],
  );

  const handleApplySetup = useCallback(
    (opts: {
      variant: PoolVariant;
      mode: PlayMode;
      aiDifficulty: AiDifficulty;
      themeId: TableThemeId;
      aimGuideLevel: AimGuideLevel;
      barVibe: BarVibe;
    }) => {
      setThemeId(opts.themeId);
      setAimGuideLevel(opts.aimGuideLevel);
      setShowSetup(false);
      startFreshRack({
        variant: opts.variant,
        mode: opts.mode,
        aiDifficulty: opts.aiDifficulty,
        barVibe: opts.barVibe,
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
    match.phase === 'aiming' && isLocalPlayerTurn(match, onlineRole);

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
              disabled={match.phase === 'brawling'}
              onClick={() => setCameraMode('walk')}
              title="Walk freely around the 3D billiard bar (WASD + Drag Look)"
            >
              <Footprints size={13} />
              <span>Walk 3D</span>
            </button>
            <button
              type="button"
              className={cameraMode === 'aim' ? 'is-active' : ''}
              disabled={match.phase === 'brawling'}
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
              disabled={match.phase === 'brawling'}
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

        {/* Right Compact Controls + Cash/Cue Shop + Jukebox + Theme Swatches + Fullscreen */}
        <div className="top-actions">
          {(match.brawlWins > 0 || match.brawlLosses > 0) && (
            <div className="brawl-record-chip mono" title="Bar Brawl Win–Loss Record">
              <Swords size={12} />
              <span>
                {match.brawlWins}W-{match.brawlLosses}L
              </span>
            </div>
          )}

          <button
            type="button"
            className="cash-shop-btn mono"
            onClick={() => setShowCueShop(true)}
            title="Open Breakpoint Pro Shop — buy & equip custom 3D/2D cues"
          >
            <Coins size={13} />
            <span>${profile.cash}</span>
          </button>

          <button
            type="button"
            className={`icon-btn ${jukeboxTrack !== 'off' ? 'is-music-on' : ''}`}
            onClick={handleCycleJukebox}
            title={`Jukebox [J]: ${getJukeboxTrack(jukeboxTrack).title}`}
            aria-label={`Jukebox: ${getJukeboxTrack(jukeboxTrack).title}`}
          >
            <Music size={15} />
          </button>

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
            className={`pill-btn online-nav-btn ${
              onlineStatus === 'connected'
                ? 'is-connected'
                : onlineStatus === 'waiting'
                ? 'is-waiting'
                : ''
            }`}
            onClick={() => setShowOnlineModal(true)}
            title="Play 1v1 online against a friend anywhere via room code"
          >
            {onlineStatus === 'connected' ? <Wifi size={14} /> : <Globe size={14} />}
            <span>
              {onlineStatus === 'connected'
                ? `Live · ${onlineRoomCode}`
                : onlineStatus === 'waiting'
                ? `Room ${onlineRoomCode}`
                : 'Online 1v1'}
            </span>
          </button>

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
        {/* Floating Status Banner (hidden during active Brawl HUD so bars never overlap) */}
        {match.phase !== 'brawling' && (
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
        )}

        {/* Floating Live Bar Cash Earnings Toast (Top-Right over Stage) */}
        {cashToast && (
          <div key={cashToast.key} className="cash-toast-float" role="status">
            <Coins size={14} />
            <strong className="mono">+${cashToast.amount}</strong>
            <span>{cashToast.reason}</span>
          </div>
        )}

        {/* Live Online 1v1 Quick Emotes & Incoming Reaction Toast */}
        {match.mode === 'online' && onlineStatus === 'connected' && (
          <div className="online-emote-bar">
            <MessageSquare size={12} />
            {(['Nice shot!', 'Good luck!', 'Close one!', 'GG!'] as const).map((msg) => (
              <button
                key={msg}
                type="button"
                className="emote-chip"
                onClick={() => handleSendQuickEmote(msg)}
              >
                {msg}
              </button>
            ))}
          </div>
        )}

        {emoteToast && (
          <div key={emoteToast.key} className="emote-toast-float" role="status">
            <strong>{emoteToast.from}:</strong>
            <span>{emoteToast.text}</span>
          </div>
        )}

        {cameraMode === 'top' && match.phase !== 'brawling' ? (
          <PoolTableCanvas
            ballsRef={ballsRef}
            match={match}
            spin={spin}
            themeId={themeId}
            cueSkin={equippedCueSkin}
            aimGuideLevel={aimGuideLevel}
            rackVersion={rackVersion}
            aimAngleRef={sharedAimAngleRef}
            telemetryRef={sharedTelemetryRef}
            shotLegalTargetsRef={sharedShotLegalTargetsRef}
            shotWasOnEightRef={sharedShotWasOnEightRef}
            aiPlanRef={sharedAiPlanRef}
            online={onlineBridge}
            onSyncBallsUi={setUiBalls}
            onMatchUpdate={setMatch}
            onResetSpin={handleResetSpin}
            onEarnCash={awardCash}
          />
        ) : (
          <PoolScene3DCanvas
            ballsRef={ballsRef}
            match={match}
            spin={spin}
            themeId={themeId}
            cueSkin={equippedCueSkin}
            jukeboxTrack={jukeboxTrack}
            aimGuideLevel={aimGuideLevel}
            rackVersion={rackVersion}
            cameraMode={cameraMode}
            setupOpen={showSetup || showCueShop || showOnlineModal}
            aimAngleRef={sharedAimAngleRef}
            telemetryRef={sharedTelemetryRef}
            shotLegalTargetsRef={sharedShotLegalTargetsRef}
            shotWasOnEightRef={sharedShotWasOnEightRef}
            aiPlanRef={sharedAiPlanRef}
            online={onlineBridge}
            onCameraModeChange={setCameraMode}
            onSyncBallsUi={setUiBalls}
            onMatchUpdate={setMatch}
            onResetSpin={handleResetSpin}
            onProvokeBrawl={handleProvokeBrawl}
            onFinishBrawl={handleFinishBrawl}
            onCycleJukebox={handleCycleJukebox}
            onEarnCash={awardCash}
          />
        )}

        {/* Floating Bottom-Left Compact Controls Strip (hidden during Brawl HUD) */}
        {match.phase !== 'brawling' && (
          <div className="controls-strip stage-controls-float">
            {cameraMode === 'walk' ? (
              <span>
                <kbd>WASD</kbd> Walk · <kbd>Shift</kbd> Run · <kbd>C</kbd> Crouch · <kbd>V</kbd> 2D ·{' '}
                <kbd>Esc</kbd> Cursor
              </span>
            ) : cameraMode === 'aim' ? (
              <span>
                <kbd>Drag</kbd>/<kbd>A</kbd><kbd>D</kbd> Aim · <kbd>W</kbd><kbd>S</kbd> Lean ·{' '}
                <kbd>SHOOT</kbd>/<kbd>Space</kbd> Strike · <kbd>F</kbd> Walk
              </span>
            ) : (
              <span>
                <kbd>Drag</kbd>/<kbd>Scroll</kbd>/<kbd>Q</kbd><kbd>E</kbd> Aim · Drag Cue on Break/Foul ·{' '}
                <kbd>SHOOT</kbd>/<kbd>Space</kbd> Strike · <kbd>F</kbd> 3D
              </span>
            )}
          </div>
        )}

        {/* Floating Bottom-Right Compact Cue Spin Dial (hidden during Brawl) */}
        {match.phase !== 'brawling' && (
          <div className="stage-spin-float">
            <SpinControl spin={spin} disabled={!isHumanAiming} onChange={setSpin} />
          </div>
        )}
      </main>

      {/* Victory Overlay */}
      {match.phase === 'gameOver' && match.winner && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card victory-modal">
            <div className="victory-trophy">
              <Trophy size={30} />
            </div>
            <p className="modal-kicker">
              {match.brawlLastResult?.trigger === 'endgame'
                ? match.brawlLastResult.won
                  ? 'Rack + Bar Brawl Champion'
                  : 'Rack Complete · Post-Match Brawl'
                : match.variant === '8ball'
                ? '8-Ball Rack Complete'
                : '9-Ball Rack Complete'}
            </p>
            <h2>
              {match.brawlLastResult?.trigger === 'endgame' && match.winner === 1
                ? match.brawlLastResult.won
                  ? `${match.playerNames[0]} Won the Rack & the Fight!`
                  : `${match.playerNames[0]} Won the Rack… Lost the Fight!`
                : `${match.playerNames[match.winner - 1]} Wins!`}
            </h2>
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
        key={`${showSetup}-${match.variant}-${match.mode}-${match.aiDifficulty}-${themeId}-${match.barVibe}`}
        open={showSetup}
        variant={match.variant}
        mode={match.mode}
        aiDifficulty={match.aiDifficulty}
        themeId={themeId}
        aimGuideLevel={aimGuideLevel}
        barVibe={match.barVibe}
        onClose={() => setShowSetup(false)}
        onApplyAndRack={handleApplySetup}
        onInstantThemeChange={setThemeId}
        onInstantAimChange={setAimGuideLevel}
        onInstantBarVibeChange={handleInstantBarVibeChange}
        onOpenOnlineLobby={() => setShowOnlineModal(true)}
      />

      <OnlineModal
        open={showOnlineModal}
        status={onlineStatus}
        statusMessage={onlineMessage}
        roomCode={onlineRoomCode}
        role={onlineRole}
        playerName={onlinePlayerName}
        opponentName={
          onlineRole === 1 ? match.playerNames[1] : match.playerNames[0]
        }
        variant={match.variant}
        initialJoinCode={initialInviteCode}
        onPlayerNameChange={(v) => {
          setOnlinePlayerName(v);
          savePlayerName(v);
        }}
        onHostRoom={handleHostOnlineRoom}
        onJoinRoom={handleJoinOnlineRoom}
        onLeaveRoom={handleLeaveOnlineRoom}
        onClose={() => setShowOnlineModal(false)}
      />

      <CueShopModal
        open={showCueShop}
        profile={profile}
        onClose={() => setShowCueShop(false)}
        onSelectCue={handleSelectCueSkin}
      />
    </div>
  );
};

export default App;
