import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  Flame,
  Gauge,
  Globe,
  Maximize2,
  Minimize2,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  Zap,
} from 'lucide-react';
import { AirHockeyCanvas } from './components/AirHockeyCanvas';
import { OnlineModal } from './components/OnlineModal';
import { SetupModal } from './components/SetupModal';
import { hockeyAudio } from './game/audio';
import {
  AirHockeyOnlineClient,
  loadSavedPlayerName,
  OnlineConnStatus,
  OnlinePacket,
  readInitialRoomCodeFromUrl,
  savePlayerName,
  SyncedSnapshot,
} from './game/online';
import { createArenaWorld, resetForFaceOff } from './game/physics';
import {
  AiDifficulty,
  ArenaWorld,
  MatchState,
  OnlineRole,
  PlayMode,
  RulesetMode,
  TableThemeId,
  Vec2,
} from './game/types';

function makeNames(
  mode: PlayMode,
  difficulty: AiDifficulty,
  custom?: [string, string],
): [string, string] {
  if (custom) return custom;
  if (mode === 'pvp') return ['Player 1', 'Player 2'];
  if (mode === 'online') return ['Host', 'Guest'];
  const label =
    difficulty === 'champion'
      ? 'Champion AI'
      : difficulty === 'pro'
      ? 'Pro AI'
      : difficulty === 'club'
      ? 'Club AI'
      : 'Rookie AI';
  return ['You', label];
}

function createInitialMatch(opts: {
  mode: PlayMode;
  ruleset: RulesetMode;
  aiDifficulty: AiDifficulty;
  targetScore: number;
  themeId: TableThemeId;
  customNames?: [string, string];
  p1Wins?: number;
  p2Wins?: number;
  startImmediate?: boolean;
}): MatchState {
  const names = makeNames(opts.mode, opts.aiDifficulty, opts.customNames);
  return {
    mode: opts.mode,
    ruleset: opts.ruleset,
    aiDifficulty: opts.aiDifficulty,
    targetScore: opts.targetScore,
    themeId: opts.themeId,
    playerNames: names,
    scores: [0, 0],
    phase: opts.startImmediate ? 'countdown' : 'ready',
    countdownSec: opts.startImmediate ? 2.4 : 0,
    goalPauseTimer: 0,
    lastScorer: null,
    serveTo: null,
    winner: null,
    rallyHits: 0,
    bestRally: 0,
    lastShotKmh: 0,
    peakShotKmh: 0,
    p1Wins: opts.p1Wins ?? 0,
    p2Wins: opts.p2Wins ?? 0,
    bannerText:
      opts.mode === 'pvp'
        ? '2P Local · P1 Mouse/WASD (or Left/Bottom Touch) · P2 Arrows (or Right/Top Touch)'
        : 'Move your mouse or finger to strike — first to ' + opts.targetScore + ' goals wins!',
    bannerAccent: 'neutral',
  };
}

export const App: React.FC = () => {
  const initialInvite = readInitialRoomCodeFromUrl();
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [showOnline, setShowOnline] = useState(Boolean(initialInvite));

  const [match, setMatch] = useState<MatchState>(() =>
    createInitialMatch({
      mode: 'ai',
      ruleset: 'classic',
      aiDifficulty: 'club',
      targetScore: 7,
      themeId: 'neonIce',
    }),
  );
  const matchRef = useRef<MatchState>(match);
  matchRef.current = match;

  const worldRef = useRef<ArenaWorld>(createArenaWorld(null));

  // Online 1v1 PeerJS state
  const onlineClientRef = useRef<AirHockeyOnlineClient | null>(null);
  const [onlineStatus, setOnlineStatus] = useState<OnlineConnStatus>('idle');
  const [onlineMessage, setOnlineMessage] = useState('');
  const [onlineRoomCode, setOnlineRoomCode] = useState('');
  const [onlineRole, setOnlineRole] = useState<OnlineRole | null>(null);
  const onlineRoleRef = useRef<OnlineRole | null>(null);
  onlineRoleRef.current = onlineRole;
  const [onlineName, setOnlineName] = useState<string>(loadSavedPlayerName);
  const onlineNameRef = useRef(onlineName);
  onlineNameRef.current = onlineName;
  const hostRulesetRef = useRef<RulesetMode>('classic');
  const remoteInputRef = useRef<Vec2 | null>(null);
  const remoteSnapRef = useRef<SyncedSnapshot | null>(null);

  useEffect(() => {
    hockeyAudio.setEnabled(soundEnabled);
  }, [soundEnabled]);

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

  const startNewMatch = useCallback(
    (opts: {
      mode: PlayMode;
      ruleset: RulesetMode;
      aiDifficulty: AiDifficulty;
      targetScore: number;
      themeId: TableThemeId;
      customNames?: [string, string];
      keepSeries?: boolean;
      startImmediate?: boolean;
    }) => {
      if (opts.mode !== 'online' && onlineClientRef.current) {
        onlineClientRef.current.disconnect(false);
        setOnlineRole(null);
        setOnlineRoomCode('');
        setOnlineStatus('idle');
        setOnlineMessage('');
      }

      worldRef.current = createArenaWorld(null);
      remoteInputRef.current = null;
      remoteSnapRef.current = null;

      setMatch((prev) =>
        createInitialMatch({
          mode: opts.mode,
          ruleset: opts.ruleset,
          aiDifficulty: opts.aiDifficulty,
          targetScore: opts.targetScore,
          themeId: opts.themeId,
          customNames:
            opts.customNames ?? (opts.mode === 'online' ? prev.playerNames : undefined),
          p1Wins: opts.keepSeries ? prev.p1Wins : 0,
          p2Wins: opts.keepSeries ? prev.p2Wins : 0,
          startImmediate: opts.startImmediate,
        }),
      );
    },
    [],
  );

  const ensureOnlineClient = useCallback(() => {
    if (onlineClientRef.current) return onlineClientRef.current;

    const client = new AirHockeyOnlineClient({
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
                phase: 'ready',
                bannerText: 'Opponent disconnected · Open Online 1v1 to host a new table',
                bannerAccent: 'p2',
              }
            : prev,
        );
      },
      onPacket: (pkt: OnlinePacket) => {
        if (pkt.type === 'hello' && onlineRoleRef.current === 1) {
          const hostName = onlineNameRef.current.trim() || 'Host';
          const guestName = pkt.name.trim() || 'Guest';
          const ruleset = hostRulesetRef.current;
          const targetScore = matchRef.current.targetScore;
          setShowOnline(false);
          startNewMatch({
            mode: 'online',
            ruleset,
            aiDifficulty: matchRef.current.aiDifficulty,
            targetScore,
            themeId: matchRef.current.themeId,
            customNames: [hostName, guestName],
            keepSeries: false,
            startImmediate: true,
          });
          client.send({
            type: 'welcome',
            hostName,
            ruleset,
            targetScore,
          });
        } else if (pkt.type === 'welcome') {
          const guestName = onlineNameRef.current.trim() || 'Guest';
          setShowOnline(false);
          startNewMatch({
            mode: 'online',
            ruleset: pkt.ruleset,
            aiDifficulty: matchRef.current.aiDifficulty,
            targetScore: pkt.targetScore,
            themeId: matchRef.current.themeId,
            customNames: [pkt.hostName, guestName],
            keepSeries: false,
            startImmediate: true,
          });
        } else if (pkt.type === 'input') {
          remoteInputRef.current = { x: pkt.x, y: pkt.y };
        } else if (pkt.type === 'state') {
          remoteSnapRef.current = pkt.snap;
        } else if (pkt.type === 'rematchRequest' && onlineRoleRef.current === 1) {
          resetForFaceOff(worldRef.current, null);
          worldRef.current.pickups = [];
          setMatch((prev) => ({
            ...prev,
            scores: [0, 0],
            winner: null,
            phase: 'countdown',
            countdownSec: 2.4,
            rallyHits: 0,
            bannerText: 'Rematch face-off!',
            bannerAccent: 'neutral',
          }));
        }
      },
    });

    onlineClientRef.current = client;
    return client;
  }, [startNewMatch]);

  useEffect(() => {
    return () => {
      onlineClientRef.current?.disconnect(false);
    };
  }, []);

  const handleHostRoom = useCallback(
    (ruleset: RulesetMode) => {
      hostRulesetRef.current = ruleset;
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
      startNewMatch({
        mode: 'ai',
        ruleset: matchRef.current.ruleset,
        aiDifficulty: matchRef.current.aiDifficulty,
        targetScore: matchRef.current.targetScore,
        themeId: matchRef.current.themeId,
      });
    }
  }, [startNewMatch]);

  const handleRematch = useCallback(() => {
    const m = matchRef.current;
    if (m.mode === 'online' && onlineClientRef.current?.isConnected()) {
      if (onlineRoleRef.current === 2) {
        onlineClientRef.current.send({ type: 'rematchRequest' });
        return;
      }
      resetForFaceOff(worldRef.current, null);
      worldRef.current.pickups = [];
      setMatch((prev) => ({
        ...prev,
        scores: [0, 0],
        winner: null,
        phase: 'countdown',
        countdownSec: 2.4,
        rallyHits: 0,
        bannerText: 'Rematch face-off!',
        bannerAccent: 'neutral',
      }));
      return;
    }

    startNewMatch({
      mode: m.mode,
      ruleset: m.ruleset,
      aiDifficulty: m.aiDifficulty,
      targetScore: m.targetScore,
      themeId: m.themeId,
      keepSeries: true,
      startImmediate: true,
    });
  }, [startNewMatch]);

  const handleQuickModeSwitch = (nextMode: 'ai' | 'pvp') => {
    if (match.mode === nextMode) return;
    startNewMatch({
      mode: nextMode,
      ruleset: match.ruleset,
      aiDifficulty: match.aiDifficulty,
      targetScore: match.targetScore,
      themeId: match.themeId,
      keepSeries: false,
    });
  };

  const handleToggleRuleset = () => {
    const nextRuleset: RulesetMode = match.ruleset === 'classic' ? 'arcade' : 'classic';
    if (match.mode === 'online') return;
    startNewMatch({
      mode: match.mode,
      ruleset: nextRuleset,
      aiDifficulty: match.aiDifficulty,
      targetScore: match.targetScore,
      themeId: match.themeId,
      keepSeries: true,
      startImmediate: true,
    });
  };

  const handleSendInput = useCallback((x: number, y: number) => {
    onlineClientRef.current?.sendInputThrottled(x, y);
  }, []);

  const handleSendState = useCallback((snap: SyncedSnapshot, force = false) => {
    onlineClientRef.current?.sendStateThrottled(snap, force);
  }, []);

  return (
    <div className="arcade-shell">
      {/* Ultra-Compact Single Top Score & Controls Bar */}
      <header className="top-bar">
        <div className="brand-group">
          <div className="brand-puck">
            <Zap size={15} />
          </div>
          <h1 className="brand-title">HYPERGLIDE</h1>

          <div className="mode-pill-group" role="group" aria-label="Game mode">
            <button
              type="button"
              className={match.mode === 'ai' ? 'is-active' : ''}
              onClick={() => handleQuickModeSwitch('ai')}
            >
              <Bot size={13} />
              <span>VS AI</span>
            </button>
            <button
              type="button"
              className={match.mode === 'pvp' ? 'is-active' : ''}
              onClick={() => handleQuickModeSwitch('pvp')}
            >
              <Users size={13} />
              <span>2P</span>
            </button>
            <button
              type="button"
              className={match.mode === 'online' ? 'is-active' : ''}
              onClick={() => setShowOnline(true)}
            >
              {onlineStatus === 'connected' ? <Wifi size={13} /> : <Globe size={13} />}
              <span>
                {onlineStatus === 'connected'
                  ? `Live · ${onlineRoomCode}`
                  : onlineStatus === 'waiting'
                  ? `Room ${onlineRoomCode}`
                  : '1v1 Online'}
              </span>
            </button>
          </div>
        </div>

        {/* Center Neon Digital Scoreboard */}
        <div className="scoreboard-center">
          <div className="score-side side-p1">
            <span className="side-name">{match.playerNames[0]}</span>
            <strong className="score-digits mono">{match.scores[0]}</strong>
          </div>

          <div className="score-mid">
            <span className="score-target mono">FIRST TO {match.targetScore}</span>
            {match.peakShotKmh > 0 && (
              <span className="radar-chip mono">
                <Gauge size={11} />
                {match.lastShotKmh || match.peakShotKmh} km/h
              </span>
            )}
          </div>

          <div className="score-side side-p2">
            <strong className="score-digits mono">{match.scores[1]}</strong>
            <span className="side-name">{match.playerNames[1]}</span>
          </div>
        </div>

        {/* Right Controls */}
        <div className="top-actions">
          <button
            type="button"
            className={`pill-btn ${match.ruleset === 'arcade' ? 'is-arcade' : ''}`}
            disabled={match.mode === 'online'}
            onClick={handleToggleRuleset}
            title="Switch between Classic Pro and Arcade Power-Ups"
          >
            {match.ruleset === 'arcade' ? <Flame size={14} /> : <Shield size={14} />}
            <span>{match.ruleset === 'arcade' ? 'Powers' : 'Classic'}</span>
          </button>

          <button
            type="button"
            className="pill-btn"
            onClick={() => setShowSetup(true)}
            title="Difficulty, themes, goal target & rules"
          >
            <SlidersHorizontal size={14} />
            <span>Menu</span>
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={handleRematch}
            title="Restart match"
            aria-label="Restart match"
          >
            <RefreshCw size={15} />
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() => setSoundEnabled((s) => !s)}
            title={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
            aria-label="Toggle sound"
          >
            {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit fullscreen' : 'Play fullscreen'}
            aria-label="Toggle fullscreen"
          >
            {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
        </div>
      </header>

      {/* Full-Bleed Air Hockey Arena Stage */}
      <main className="arena-stage">
        <div className={`stage-ticker tone-${match.bannerAccent}`} aria-live="polite">
          <span className="ticker-dot" />
          <span>{match.bannerText}</span>
        </div>

        <AirHockeyCanvas
          worldRef={worldRef}
          match={match}
          matchRef={matchRef}
          onlineRole={onlineRole}
          remoteInputRef={remoteInputRef}
          remoteSnapRef={remoteSnapRef}
          onSendInput={handleSendInput}
          onSendState={handleSendState}
          onMatchUpdate={setMatch}
        />

        <div className="controls-footer">
          {match.mode === 'pvp' ? (
            <span>
              <strong>P1:</strong> Mouse / <kbd>WASD</kbd> / Left Touch · <strong>P2:</strong>{' '}
              <kbd>Arrows</kbd> / <kbd>IJKL</kbd> / Right Touch
            </span>
          ) : (
            <span>
              Move <strong>Mouse</strong>, <strong>Touch</strong>, or <kbd>WASD</kbd> to strike ·
              Slice angled hits for <strong>Bank English</strong>
            </span>
          )}
        </div>
      </main>

      {/* Match Victory Modal */}
      {match.phase === 'gameOver' && match.winner && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card victory-modal">
            <div className={`victory-trophy winner-p${match.winner}`}>
              <Trophy size={30} />
            </div>
            <p className="modal-kicker">
              {match.ruleset === 'arcade' ? 'ARCADE POWERS FINAL' : 'CHAMPIONSHIP FINAL'}
            </p>
            <h2>{match.playerNames[match.winner - 1]} Wins!</h2>

            <div className="victory-score-strip mono">
              <span>{match.playerNames[0]}</span>
              <strong>
                {match.scores[0]} – {match.scores[1]}
              </strong>
              <span>{match.playerNames[1]}</span>
            </div>

            <div className="victory-stats mono">
              <div>
                <small>PEAK SHOT</small>
                <strong>{match.peakShotKmh} km/h</strong>
              </div>
              <div>
                <small>BEST RALLY</small>
                <strong>{match.bestRally} hits</strong>
              </div>
              <div>
                <small>SERIES</small>
                <strong>
                  {match.p1Wins}–{match.p2Wins}
                </strong>
              </div>
            </div>

            <div className="victory-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setShowSetup(true)}
              >
                <SlidersHorizontal size={15} />
                <span>Settings</span>
              </button>
              <button type="button" className="btn-primary" onClick={handleRematch}>
                <RefreshCw size={15} />
                <span>Play Rematch</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <SetupModal
        key={`${showSetup}-${match.mode}-${match.ruleset}-${match.aiDifficulty}-${match.targetScore}-${match.themeId}`}
        open={showSetup}
        mode={match.mode}
        ruleset={match.ruleset}
        aiDifficulty={match.aiDifficulty}
        targetScore={match.targetScore}
        themeId={match.themeId}
        soundEnabled={soundEnabled}
        onClose={() => setShowSetup(false)}
        onApply={(opts) => {
          setShowSetup(false);
          startNewMatch({ ...opts, startImmediate: true });
        }}
        onInstantThemeChange={(themeId) => setMatch((prev) => ({ ...prev, themeId }))}
        onToggleSound={() => setSoundEnabled((s) => !s)}
        onOpenOnline={() => setShowOnline(true)}
      />

      <OnlineModal
        open={showOnline}
        status={onlineStatus}
        statusMessage={onlineMessage}
        roomCode={onlineRoomCode}
        role={onlineRole}
        playerName={onlineName}
        opponentName={onlineRole === 1 ? match.playerNames[1] : match.playerNames[0]}
        ruleset={match.ruleset}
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
