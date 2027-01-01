import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ClipboardList,
  Coins,
  Compass,
  Eye,
  Flag,
  Globe,
  Maximize2,
  Minimize2,
  RefreshCw,
  ShoppingBag,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import { CourseModal } from './components/CourseModal';
import { GolfCanvas3D, RemotePuttCmd } from './components/GolfCanvas3D';
import { OnlineModal } from './components/OnlineModal';
import { ProShopModal } from './components/ProShopModal';
import { ScorecardModal } from './components/ScorecardModal';
import { golfAudio } from './game/audio';
import { getWorldCourse, WORLD_THEMES } from './game/courses';
import {
  GolfOnlinePacket,
  loadSavedName,
  MiniGolfOnlineClient,
  OnlineConnStatus,
  readInitialRoomCodeFromUrl,
  savePlayerName,
} from './game/online';
import { createBallAtTee } from './game/physics';
import {
  buyOrEquipSkin,
  buyOrEquipTrail,
  getBallSkin,
  getTrailStyle,
  loadProfile,
  recordCourseBest,
  saveProfile,
} from './game/progression';
import {
  AiDifficulty,
  BallSkinId,
  CameraViewMode,
  HoleDef,
  MatchState,
  OnlineRole,
  PlayerProfile,
  PlayerSlot,
  PlayMode,
  TrailStyleId,
  WorldId,
} from './game/types';

const PLAYER_COLORS = ['#f8fafc', '#f43f5e', '#38bdf8', '#facc15'];

function buildPlayers(
  hole: HoleDef,
  mode: PlayMode,
  aiDifficulty: AiDifficulty,
  localCount: number,
  onlineNames?: [string, string],
): PlayerSlot[] {
  if (mode === 'solo') {
    return [
      {
        id: 1,
        name: 'You',
        color: PLAYER_COLORS[0],
        isAi: false,
        ball: createBallAtTee(hole),
        holeStrokes: Array(9).fill(0),
        currentStrokes: 0,
        finishedHole: false,
      },
    ];
  }
  if (mode === 'ai') {
    const aiName =
      aiDifficulty === 'tour'
        ? 'Tour Pro AI'
        : aiDifficulty === 'pro'
        ? 'Pro AI'
        : 'Club AI';
    return [
      {
        id: 1,
        name: 'You',
        color: PLAYER_COLORS[0],
        isAi: false,
        ball: createBallAtTee(hole),
        holeStrokes: Array(9).fill(0),
        currentStrokes: 0,
        finishedHole: false,
      },
      {
        id: 2,
        name: aiName,
        color: PLAYER_COLORS[1],
        isAi: true,
        ball: createBallAtTee(hole),
        holeStrokes: Array(9).fill(0),
        currentStrokes: 0,
        finishedHole: false,
      },
    ];
  }
  if (mode === 'online') {
    const [n1, n2] = onlineNames ?? ['Host', 'Guest'];
    return [
      {
        id: 1,
        name: n1,
        color: PLAYER_COLORS[0],
        isAi: false,
        ball: createBallAtTee(hole),
        holeStrokes: Array(9).fill(0),
        currentStrokes: 0,
        finishedHole: false,
      },
      {
        id: 2,
        name: n2,
        color: PLAYER_COLORS[1],
        isAi: false,
        ball: createBallAtTee(hole),
        holeStrokes: Array(9).fill(0),
        currentStrokes: 0,
        finishedHole: false,
      },
    ];
  }
  const count = Math.max(2, Math.min(4, localCount));
  return Array.from({ length: count }, (_, idx) => ({
    id: idx + 1,
    name: `Player ${idx + 1}`,
    color: PLAYER_COLORS[idx],
    isAi: false,
    ball: createBallAtTee(hole),
    holeStrokes: Array(9).fill(0),
    currentStrokes: 0,
    finishedHole: false,
  }));
}

function createInitialMatch(opts: {
  worldId: WorldId;
  mode: PlayMode;
  aiDifficulty: AiDifficulty;
  localCount: number;
  startHoleIndex: number;
  onlineNames?: [string, string];
}): MatchState {
  const course = getWorldCourse(opts.worldId);
  const hole = course[opts.startHoleIndex] ?? course[0];
  const players = buildPlayers(hole, opts.mode, opts.aiDifficulty, opts.localCount, opts.onlineNames);
  return {
    worldId: opts.worldId,
    mode: opts.mode,
    aiDifficulty: opts.aiDifficulty,
    holeIndex: opts.startHoleIndex,
    activePlayerIndex: 0,
    players,
    phase: 'aiming',
    statusText: `${hole.name} · Par ${hole.par} — ${hole.tip}`,
    statusTone: 'neutral',
    lastCallout: null,
  };
}

export const App: React.FC = () => {
  const initialInvite = readInitialRoomCodeFromUrl();
  const [profile, setProfile] = useState<PlayerProfile>(loadProfile);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [cameraMode, setCameraMode] = useState<CameraViewMode>('follow');
  const [localPlayerCount, setLocalPlayerCount] = useState(2);

  const [showCourses, setShowCourses] = useState(false);
  const [showShop, setShowShop] = useState(false);
  const [showScorecard, setShowScorecard] = useState(false);
  const [showOnline, setShowOnline] = useState(Boolean(initialInvite));
  const [coinToast, setCoinToast] = useState<{ amount: number; key: number } | null>(null);

  const [match, setMatch] = useState<MatchState>(() =>
    createInitialMatch({
      worldId: 'meadows',
      mode: 'solo',
      aiDifficulty: 'club',
      localCount: 2,
      startHoleIndex: 0,
    }),
  );
  const matchRef = useRef<MatchState>(match);
  matchRef.current = match;
  const recordedCourseRef = useRef(false);

  // Online 1v1 PeerJS state
  const onlineClientRef = useRef<MiniGolfOnlineClient | null>(null);
  const [onlineStatus, setOnlineStatus] = useState<OnlineConnStatus>('idle');
  const [onlineMessage, setOnlineMessage] = useState('');
  const [onlineRoomCode, setOnlineRoomCode] = useState('');
  const [onlineRole, setOnlineRole] = useState<OnlineRole | null>(null);
  const onlineRoleRef = useRef<OnlineRole | null>(null);
  onlineRoleRef.current = onlineRole;
  const [onlineName, setOnlineName] = useState<string>(loadSavedName);
  const onlineNameRef = useRef(onlineName);
  onlineNameRef.current = onlineName;
  const hostWorldRef = useRef<WorldId>('meadows');
  const remoteAimRef = useRef<{ angle: number; power: number } | null>(null);
  const remotePuttRef = useRef<RemotePuttCmd | null>(null);

  useEffect(() => {
    golfAudio.setEnabled(soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    saveProfile(profile);
  }, [profile]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Keyboard shortcut: V toggles Follow 3D <-> Eagle Eye Overview
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.code === 'KeyV' && !e.repeat) {
        setCameraMode((prev) => (prev === 'follow' ? 'overview' : 'follow'));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Award course completion bonus & open final scorecard cleanly once when Hole 9 finishes
  useEffect(() => {
    if (match.phase === 'courseComplete' && !recordedCourseRef.current) {
      recordedCourseRef.current = true;
      const p1Total = match.players[0]?.holeStrokes.reduce((s, v) => s + v, 0) ?? 0;
      if (p1Total > 0 && !match.players[0].isAi) {
        setProfile((prev) => recordCourseBest(prev, match.worldId, p1Total));
      }
      setShowScorecard(true);
    } else if (match.phase !== 'courseComplete') {
      recordedCourseRef.current = false;
    }
  }, [match.phase, match.players, match.worldId]);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const handleEarnCoins = useCallback((coins: number, isHoleInOne: boolean) => {
    setProfile((prev) => ({
      ...prev,
      coins: prev.coins + coins,
      holesInOne: prev.holesInOne + (isHoleInOne ? 1 : 0),
    }));
    setCoinToast({ amount: coins, key: Date.now() });
    window.setTimeout(() => setCoinToast(null), 2400);
  }, []);

  const startCourse = useCallback(
    (opts: {
      worldId: WorldId;
      mode: PlayMode;
      aiDifficulty: AiDifficulty;
      localPlayerCount: number;
      startHoleIndex: number;
      onlineNames?: [string, string];
    }) => {
      if (opts.mode !== 'online' && onlineClientRef.current) {
        onlineClientRef.current.disconnect(false);
        setOnlineRole(null);
        setOnlineRoomCode('');
        setOnlineStatus('idle');
        setOnlineMessage('');
      }
      setLocalPlayerCount(opts.localPlayerCount);
      setShowCourses(false);
      setShowScorecard(false);
      setCameraMode('follow');
      setMatch(
        createInitialMatch({
          worldId: opts.worldId,
          mode: opts.mode,
          aiDifficulty: opts.aiDifficulty,
          localCount: opts.localPlayerCount,
          startHoleIndex: opts.startHoleIndex,
          onlineNames: opts.onlineNames,
        }),
      );
    },
    [],
  );

  const advanceToHole = useCallback((nextHoleIdx: number, broadcast = true) => {
    const m = matchRef.current;
    const course = getWorldCourse(m.worldId);
    const nextHole = course[nextHoleIdx];
    if (!nextHole) return;

    if (broadcast && m.mode === 'online' && onlineClientRef.current?.isConnected()) {
      onlineClientRef.current.send({ type: 'nextHole', holeIndex: nextHoleIdx });
    }

    setCameraMode('follow');
    setMatch((prev) => {
      const resetPlayers = prev.players.map((p) => ({
        ...p,
        ball: createBallAtTee(nextHole),
        currentStrokes: 0,
        finishedHole: false,
      }));
      return {
        ...prev,
        holeIndex: nextHoleIdx,
        activePlayerIndex: 0,
        players: resetPlayers,
        phase: 'aiming',
        lastCallout: null,
        statusText: `${nextHole.name} · Par ${nextHole.par} — ${nextHole.tip}`,
        statusTone: 'neutral',
      };
    });
  }, []);

  const handleRestartCurrentHole = useCallback(() => {
    const m = matchRef.current;
    if (m.mode === 'online') return;
    advanceToHole(m.holeIndex, false);
  }, [advanceToHole]);

  const ensureOnlineClient = useCallback(() => {
    if (onlineClientRef.current) return onlineClientRef.current;
    const client = new MiniGolfOnlineClient({
      onStatusChange: (st, msg) => {
        setOnlineStatus(st);
        setOnlineMessage(msg ?? '');
      },
      onPeerConnected: (role) => {
        setOnlineRole(role);
        if (role === 2) {
          client.send({ type: 'hello', name: onlineNameRef.current.trim() || 'Guest' });
        }
      },
      onPeerDisconnected: () => {
        setMatch((prev) =>
          prev.mode === 'online'
            ? {
                ...prev,
                statusText: 'Opponent left · Open Online 1v1 to start a new room',
                statusTone: 'warn',
              }
            : prev,
        );
      },
      onPacket: (pkt: GolfOnlinePacket) => {
        if (pkt.type === 'hello' && onlineRoleRef.current === 1) {
          const hostName = onlineNameRef.current.trim() || 'Host';
          const guestName = pkt.name.trim() || 'Guest';
          const wId = hostWorldRef.current;
          setShowOnline(false);
          startCourse({
            worldId: wId,
            mode: 'online',
            aiDifficulty: 'pro',
            localPlayerCount: 2,
            startHoleIndex: 0,
            onlineNames: [hostName, guestName],
          });
          client.send({ type: 'welcome', hostName, worldId: wId, holeIndex: 0 });
        } else if (pkt.type === 'welcome') {
          const guestName = onlineNameRef.current.trim() || 'Guest';
          setShowOnline(false);
          startCourse({
            worldId: pkt.worldId,
            mode: 'online',
            aiDifficulty: 'pro',
            localPlayerCount: 2,
            startHoleIndex: pkt.holeIndex,
            onlineNames: [pkt.hostName, guestName],
          });
        } else if (pkt.type === 'aim') {
          remoteAimRef.current = { angle: pkt.angle, power: pkt.power };
        } else if (pkt.type === 'putt') {
          remotePuttRef.current = {
            angle: pkt.angle,
            power: pkt.power,
            ballX: pkt.ballX,
            ballZ: pkt.ballZ,
          };
        } else if (pkt.type === 'nextHole') {
          advanceToHole(pkt.holeIndex, false);
        } else if (pkt.type === 'restartCourse') {
          const names: [string, string] = [
            matchRef.current.players[0]?.name ?? 'Host',
            matchRef.current.players[1]?.name ?? 'Guest',
          ];
          startCourse({
            worldId: pkt.worldId,
            mode: 'online',
            aiDifficulty: 'pro',
            localPlayerCount: 2,
            startHoleIndex: 0,
            onlineNames: names,
          });
        }
      },
    });
    onlineClientRef.current = client;
    return client;
  }, [advanceToHole, startCourse]);

  useEffect(() => {
    return () => {
      onlineClientRef.current?.disconnect(false);
    };
  }, []);

  const handleHostRoom = useCallback(
    (wId: WorldId) => {
      hostWorldRef.current = wId;
      savePlayerName(onlineNameRef.current);
      const client = ensureOnlineClient();
      const code = client.hostRoom();
      setOnlineRoomCode(code);
      setOnlineRole(1);
    },
    [ensureOnlineClient],
  );

  const handleJoinRoom = useCallback(
    (code: string) => {
      savePlayerName(onlineNameRef.current);
      const client = ensureOnlineClient();
      setOnlineRoomCode(code);
      setOnlineRole(2);
      client.joinRoom(code);
    },
    [ensureOnlineClient],
  );

  const handleLeaveRoom = useCallback(() => {
    onlineClientRef.current?.disconnect(false);
    setOnlineRole(null);
    setOnlineRoomCode('');
    setOnlineStatus('idle');
    setOnlineMessage('');
    setShowOnline(false);
    if (matchRef.current.mode === 'online') {
      startCourse({
        worldId: matchRef.current.worldId,
        mode: 'solo',
        aiDifficulty: 'club',
        localPlayerCount: 2,
        startHoleIndex: 0,
      });
    }
  }, [startCourse]);

  const course = getWorldCourse(match.worldId);
  const currentHole = course[match.holeIndex] ?? course[0];
  const worldTheme = WORLD_THEMES[match.worldId];
  const activePlayer = match.players[match.activePlayerIndex] ?? match.players[0];

  const handleSendAim = useCallback((angle: number, power: number) => {
    onlineClientRef.current?.sendAimThrottled(angle, power);
  }, []);

  const handleSendPutt = useCallback((cmd: RemotePuttCmd) => {
    onlineClientRef.current?.send({ type: 'putt', ...cmd });
  }, []);

  const handleSelectSkin = (id: BallSkinId) => {
    setProfile((prev) => buyOrEquipSkin(prev, id));
  };

  const handleSelectTrail = (id: TrailStyleId) => {
    setProfile((prev) => buyOrEquipTrail(prev, id));
  };

  return (
    <div className="golf-shell">
      {/* Ultra-Compact Single Top Bar */}
      <header className="top-bar">
        <div className="brand-group">
          <div
            className="brand-emblem"
            style={{ background: `linear-gradient(135deg, ${worldTheme.accentHex}, #0ea5e9)` }}
          >
            <Flag size={15} />
          </div>
          <h1 className="brand-title">FAIRWAY 3D</h1>

          <button
            type="button"
            className="world-pill-btn"
            onClick={() => setShowCourses(true)}
            title="Switch between 4 themed worlds & play modes"
          >
            <Compass size={13} />
            <span>{worldTheme.name}</span>
          </button>
        </div>

        {/* Center Compact Hole & Stroke HUD */}
        <div className="hole-hud-center">
          <div className="hud-chip">
            <small>HOLE</small>
            <strong className="mono">
              {match.holeIndex + 1}/9
            </strong>
          </div>
          <div className="hud-chip">
            <small>PAR</small>
            <strong className="mono">{currentHole.par}</strong>
          </div>
          <div className="hud-chip is-highlight">
            <small>{activePlayer.name.toUpperCase()}</small>
            <strong className="mono">{activePlayer.currentStrokes}</strong>
          </div>
        </div>

        {/* Right Controls */}
        <div className="top-actions">
          <button
            type="button"
            className={`pill-btn ${cameraMode === 'overview' ? 'is-active' : ''}`}
            onClick={() => setCameraMode((m) => (m === 'follow' ? 'overview' : 'follow'))}
            title="Toggle Eagle Eye Top-Down View [V]"
          >
            <Eye size={14} />
            <span>{cameraMode === 'overview' ? '3D Cam' : 'Map'}</span>
            <kbd>V</kbd>
          </button>

          <button
            type="button"
            className="pill-btn coin-btn mono"
            onClick={() => setShowShop(true)}
            title="Pro Shop — unlock custom 3D golf balls & trails"
          >
            <ShoppingBag size={13} />
            <span>${profile.coins}</span>
          </button>

          <button
            type="button"
            className="pill-btn"
            onClick={() => setShowScorecard(true)}
            title="View 9-hole scorecard"
          >
            <ClipboardList size={14} />
            <span>Card</span>
          </button>

          <button
            type="button"
            className={`pill-btn ${onlineStatus === 'connected' ? 'is-connected' : ''}`}
            onClick={() => setShowOnline(true)}
            title="Play Online 1v1 with a friend"
          >
            {onlineStatus === 'connected' ? <Wifi size={14} /> : <Globe size={14} />}
            <span>
              {onlineStatus === 'connected' ? onlineRoomCode : 'Online'}
            </span>
          </button>

          <button
            type="button"
            className="icon-btn"
            disabled={match.mode === 'online'}
            onClick={handleRestartCurrentHole}
            title="Restart current hole"
            aria-label="Restart hole"
          >
            <RefreshCw size={15} />
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() => setSoundEnabled((s) => !s)}
            title={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            aria-label="Toggle sound"
          >
            {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            aria-label="Toggle fullscreen"
          >
            {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
        </div>
      </header>

      {/* Full-Bleed 3D Mini Golf Stage */}
      <main className="stage-main">
        <div className={`stage-ticker tone-${match.statusTone}`} aria-live="polite">
          <span className="ticker-dot" />
          <span>{match.statusText}</span>
        </div>

        {coinToast && (
          <div key={coinToast.key} className="coin-toast mono" role="status">
            <Coins size={14} />+{coinToast.amount} Coins
          </div>
        )}

        <GolfCanvas3D
          hole={currentHole}
          match={match}
          matchRef={matchRef}
          playerSkin={getBallSkin(profile.equippedSkin)}
          trailStyle={getTrailStyle(profile.equippedTrail)}
          cameraMode={cameraMode}
          onlineRole={onlineRole}
          remoteAimRef={remoteAimRef}
          remotePuttRef={remotePuttRef}
          onSendAim={handleSendAim}
          onSendPutt={handleSendPutt}
          onMatchUpdate={setMatch}
          onEarnCoins={handleEarnCoins}
        />

        {/* Hole Complete Floating Banner */}
        {match.phase === 'holeComplete' && (
          <div className="hole-complete-card">
            <span className="modal-kicker">
              HOLE {match.holeIndex + 1} · {currentHole.name.toUpperCase()}
            </span>
            <h2>{match.lastCallout || 'Hole Complete!'}</h2>
            <div className="hole-summary-pills mono">
              {match.players.map((p) => (
                <span key={p.id}>
                  <i className="player-dot" style={{ background: p.color }} />
                  {p.name}: <strong>{p.holeStrokes[match.holeIndex]}</strong>
                </span>
              ))}
            </div>
            <div className="hole-complete-actions">
              <button type="button" className="btn-secondary" onClick={() => setShowScorecard(true)}>
                Scorecard
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => advanceToHole(match.holeIndex + 1, true)}
              >
                <span>Next Hole ({match.holeIndex + 2}/9)</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </div>
        )}

        <div className="controls-strip">
          <span>
            <strong>Drag Back</strong> to Aim &amp; Putt (or <kbd>A</kbd><kbd>D</kbd> +{' '}
            <kbd>Space</kbd>) · <strong>Right-Drag</strong> / <kbd>Q</kbd><kbd>E</kbd> Orbit ·{' '}
            <strong>Scroll</strong> Zoom · <kbd>V</kbd> Eagle Map
          </span>
        </div>
      </main>

      <CourseModal
        key={`${showCourses}-${match.worldId}-${match.mode}-${match.aiDifficulty}`}
        open={showCourses}
        worldId={match.worldId}
        mode={match.mode}
        aiDifficulty={match.aiDifficulty}
        localPlayerCount={localPlayerCount}
        profile={profile}
        onClose={() => setShowCourses(false)}
        onStartCourse={startCourse}
        onOpenOnline={() => setShowOnline(true)}
      />

      <ProShopModal
        open={showShop}
        profile={profile}
        onSelectSkin={handleSelectSkin}
        onSelectTrail={handleSelectTrail}
        onClose={() => setShowShop(false)}
      />

      <ScorecardModal
        open={showScorecard}
        match={match}
        onClose={() => setShowScorecard(false)}
        onOpenWorlds={() => {
          setShowScorecard(false);
          setShowCourses(true);
        }}
        onReplayCourse={() => {
          if (match.mode === 'online' && onlineClientRef.current?.isConnected()) {
            onlineClientRef.current.send({ type: 'restartCourse', worldId: match.worldId });
          }
          startCourse({
            worldId: match.worldId,
            mode: match.mode,
            aiDifficulty: match.aiDifficulty,
            localPlayerCount,
            startHoleIndex: 0,
            onlineNames:
              match.mode === 'online'
                ? [match.players[0]?.name ?? 'Host', match.players[1]?.name ?? 'Guest']
                : undefined,
          });
        }}
      />

      <OnlineModal
        open={showOnline}
        status={onlineStatus}
        statusMessage={onlineMessage}
        roomCode={onlineRoomCode}
        role={onlineRole}
        playerName={onlineName}
        opponentName={onlineRole === 1 ? match.players[1]?.name ?? 'Guest' : match.players[0]?.name ?? 'Host'}
        worldId={match.worldId}
        initialJoinCode={initialInvite}
        onPlayerNameChange={(v) => {
          setOnlineName(v);
          savePlayerName(v);
        }}
        onHostRoom={handleHostRoom}
        onJoinRoom={handleJoinRoom}
        onLeaveRoom={handleLeaveRoom}
        onClose={() => setShowOnline(false)}
      />
    </div>
  );
};

export default App;
