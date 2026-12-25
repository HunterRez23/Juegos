import Peer, { DataConnection } from 'peerjs';
import { BallGroup, BallState, CueSpin, OnlineRole, PoolMatchState, PoolVariant } from './types';

export type OnlineConnStatus =
  | 'idle'
  | 'creating'
  | 'waiting'
  | 'joining'
  | 'connected'
  | 'disconnected'
  | 'error';

export interface SyncedBall {
  id: number;
  x: number;
  y: number;
  pocketed: boolean;
}

export interface SyncedMatchFields {
  variant: PoolVariant;
  currentPlayer: 1 | 2;
  playerNames: [string, string];
  groups: [BallGroup, BallGroup];
  isBreakShot: boolean;
  ballInHand: boolean;
  behindHeadString: boolean;
  calledPocketId: number | null;
  phase: 'aiming' | 'gameOver';
  winner: 1 | 2 | null;
  winReason: string | null;
  statusBanner: string;
  statusTone: 'neutral' | 'good' | 'foul' | 'win';
  shotCount: number;
  hotStreak: number;
  p1Wins: number;
  p2Wins: number;
}

export interface RemoteShotCommand {
  seq: number;
  angle: number;
  power: number;
  spin: CueSpin;
  calledPocketId: number | null;
  cueX: number;
  cueY: number;
}

export interface RemoteAimSnapshot {
  angle: number;
  pullPower: number;
  spin: CueSpin;
}

export interface PendingTurnSync {
  seq: number;
  balls: SyncedBall[];
  match: SyncedMatchFields;
}

export interface OnlineTableBridge {
  role: OnlineRole | null;
  remoteAimRef: { current: RemoteAimSnapshot | null };
  remoteShotQueueRef: { current: RemoteShotCommand | null };
  pendingTurnSyncRef: { current: PendingTurnSync | null };
  isRemoteShotRef: { current: boolean };
  onSendAim: (angle: number, pullPower: number, spin: CueSpin) => void;
  onSendCuePos: (x: number, y: number) => void;
  onSendCallPocket: (pocketId: number) => void;
  onSendShot: (cmd: Omit<RemoteShotCommand, 'seq'>) => number;
  onSendTurnSync: (seq: number, balls: BallState[], nextMatch: PoolMatchState) => void;
  onConsumeTurnSync: (sync: PendingTurnSync) => void;
}

export type OnlinePacket =
  | { type: 'hello'; name: string }
  | {
      type: 'welcome';
      hostName: string;
      balls: SyncedBall[];
      match: SyncedMatchFields;
    }
  | { type: 'aim'; angle: number; pullPower: number; spin: CueSpin }
  | { type: 'cuePos'; x: number; y: number }
  | { type: 'callPocket'; pocketId: number }
  | ({ type: 'shot' } & RemoteShotCommand)
  | { type: 'turnSync'; seq: number; balls: SyncedBall[]; match: SyncedMatchFields }
  | { type: 'rackRequest'; variant: PoolVariant; keepScore: boolean }
  | { type: 'rackSync'; balls: SyncedBall[]; match: SyncedMatchFields }
  | { type: 'emote'; text: string; fromName: string };

const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PEER_PREFIX = 'bp3d-pool-room-';

export function generateRoomCode(length = 5): string {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
  }
  return code;
}

export function normalizeRoomCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export function serializeBalls(balls: BallState[]): SyncedBall[] {
  return balls.map((b) => ({
    id: b.id,
    x: Number(b.x.toFixed(3)),
    y: Number(b.y.toFixed(3)),
    pocketed: b.pocketed,
  }));
}

export function applySerializedBalls(targetBalls: BallState[], synced: SyncedBall[]): void {
  const map = new Map<number, SyncedBall>();
  for (const sb of synced) map.set(sb.id, sb);

  for (const b of targetBalls) {
    const sb = map.get(b.id);
    if (!sb) continue;
    b.x = sb.x;
    b.y = sb.y;
    b.vx = 0;
    b.vy = 0;
    b.rollVx = 0;
    b.rollVy = 0;
    b.sideSpin = 0;
    b.pocketed = sb.pocketed;
    b.dropping = false;
    b.dropPocketIndex = null;
    b.dropProgress = 0;
  }
}

export function extractSyncedMatchFields(m: PoolMatchState): SyncedMatchFields {
  return {
    variant: m.variant,
    currentPlayer: m.currentPlayer,
    playerNames: [m.playerNames[0], m.playerNames[1]],
    groups: [m.groups[0], m.groups[1]],
    isBreakShot: m.isBreakShot,
    ballInHand: m.ballInHand,
    behindHeadString: m.behindHeadString,
    calledPocketId: m.calledPocketId,
    phase: m.phase === 'gameOver' ? 'gameOver' : 'aiming',
    winner: m.winner,
    winReason: m.winReason,
    statusBanner: m.statusBanner,
    statusTone: m.statusTone,
    shotCount: m.shotCount,
    hotStreak: m.hotStreak,
    p1Wins: m.p1Wins,
    p2Wins: m.p2Wins,
  };
}

/**
 * Checks whether the local user is allowed to aim, move cue ball, and strike right now.
 */
export function isLocalPlayerTurn(match: PoolMatchState, onlineRole: OnlineRole | null): boolean {
  if (match.mode === 'ai') return match.currentPlayer === 1;
  if (match.mode === 'online') {
    return onlineRole !== null && match.currentPlayer === onlineRole;
  }
  return true;
}

export interface OnlineSessionCallbacks {
  onStatusChange: (status: OnlineConnStatus, message?: string) => void;
  onPacket: (packet: OnlinePacket) => void;
  onPeerConnected: (role: OnlineRole) => void;
  onPeerDisconnected: () => void;
}

const ICE_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

/**
 * Pure frontend WebRTC Peer-to-Peer multiplayer session powered by PeerJS.
 * Works directly from static GitHub Pages with zero custom backend server required!
 */
export class PoolOnlineClient {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private callbacks: OnlineSessionCallbacks;

  public role: OnlineRole | null = null;
  public roomCode = '';
  public status: OnlineConnStatus = 'idle';

  private lastAimSentAt = 0;
  private lastCuePosSentAt = 0;

  constructor(callbacks: OnlineSessionCallbacks) {
    this.callbacks = callbacks;
  }

  private setStatus(status: OnlineConnStatus, message?: string): void {
    this.status = status;
    this.callbacks.onStatusChange(status, message);
  }

  public hostRoom(customCode?: string): string {
    this.disconnect(true);
    const code = normalizeRoomCode(customCode || generateRoomCode());
    this.roomCode = code;
    this.role = 1;
    this.setStatus('creating', 'Opening online table...');

    const peer = new Peer(`${PEER_PREFIX}${code}`, {
      config: ICE_CONFIG,
      debug: 0,
    });
    this.peer = peer;

    peer.on('open', () => {
      if (this.peer !== peer) return;
      this.setStatus('waiting', `Room ${code} is live — share code with your opponent`);
    });

    peer.on('connection', (incoming) => {
      if (this.peer !== peer) return;
      // Only allow 1 active opponent in a 1v1 room
      if (this.conn && this.conn.open) {
        incoming.close();
        return;
      }
      this.attachConnection(incoming, 1);
    });

    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      const errType = (err as { type?: string })?.type;
      if (errType === 'unavailable-id') {
        // Rare random room code collision -> automatically retry with a fresh code!
        this.hostRoom();
        return;
      }
      this.setStatus('error', err?.message || 'Unable to reach online matchmaking broker.');
    });

    return code;
  }

  public joinRoom(rawCode: string): void {
    const code = normalizeRoomCode(rawCode);
    if (code.length < 4) {
      this.setStatus('error', 'Please enter a valid 5-character room code.');
      return;
    }

    this.disconnect(true);
    this.roomCode = code;
    this.role = 2;
    this.setStatus('joining', `Connecting to room ${code}...`);

    const peer = new Peer({
      config: ICE_CONFIG,
      debug: 0,
    });
    this.peer = peer;

    let joinedTimeout = window.setTimeout(() => {
      if (this.peer === peer && this.status === 'joining') {
        this.setStatus(
          'error',
          `Room ${code} did not respond. Double-check the code or ask host to stay on the page.`,
        );
      }
    }, 12000);

    peer.on('open', () => {
      if (this.peer !== peer) return;
      const conn = peer.connect(`${PEER_PREFIX}${code}`, {
        reliable: true,
      });
      this.attachConnection(conn, 2, () => {
        window.clearTimeout(joinedTimeout);
      });
    });

    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      window.clearTimeout(joinedTimeout);
      const errType = (err as { type?: string })?.type;
      if (errType === 'peer-unavailable') {
        this.setStatus('error', `Room ${code} was not found. Ask your friend to Host first.`);
      } else {
        this.setStatus('error', err?.message || 'Could not connect to opponent.');
      }
    });
  }

  private attachConnection(
    conn: DataConnection,
    role: OnlineRole,
    onConnectedHook?: () => void,
  ): void {
    this.conn = conn;

    conn.on('open', () => {
      if (this.conn !== conn) return;
      onConnectedHook?.();
      this.setStatus('connected', 'Connected to opponent!');
      this.callbacks.onPeerConnected(role);
    });

    conn.on('data', (raw) => {
      if (this.conn !== conn) return;
      if (raw && typeof raw === 'object' && 'type' in (raw as Record<string, unknown>)) {
        this.callbacks.onPacket(raw as OnlinePacket);
      }
    });

    conn.on('close', () => {
      if (this.conn !== conn) return;
      this.conn = null;
      this.setStatus('disconnected', 'Opponent left the online table.');
      this.callbacks.onPeerDisconnected();
    });

    conn.on('error', () => {
      if (this.conn !== conn) return;
      this.setStatus('error', 'Connection lost with opponent.');
    });
  }

  public send(packet: OnlinePacket): void {
    if (!this.conn || !this.conn.open) return;
    try {
      this.conn.send(packet);
    } catch {
      // Ignore transient send errors on closing channel
    }
  }

  public sendAimThrottled(angle: number, pullPower: number, spin: CueSpin): void {
    const now = performance.now();
    if (now - this.lastAimSentAt < 55) return;
    this.lastAimSentAt = now;
    this.send({
      type: 'aim',
      angle: Number(angle.toFixed(4)),
      pullPower: Number(pullPower.toFixed(3)),
      spin: { x: Number(spin.x.toFixed(2)), y: Number(spin.y.toFixed(2)) },
    });
  }

  public sendCuePosThrottled(x: number, y: number): void {
    const now = performance.now();
    if (now - this.lastCuePosSentAt < 50) return;
    this.lastCuePosSentAt = now;
    this.send({
      type: 'cuePos',
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
    });
  }

  public isConnected(): boolean {
    return this.status === 'connected' && this.conn !== null && this.conn.open;
  }

  public disconnect(silent = false): void {
    if (this.conn) {
      try {
        this.conn.close();
      } catch {
        // ignore
      }
      this.conn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
    this.role = null;
    this.roomCode = '';
    if (!silent) {
      this.setStatus('idle');
    } else {
      this.status = 'idle';
    }
  }
}

export function buildInviteUrl(roomCode: string): string {
  if (typeof window === 'undefined') return '';
  try {
    // If embedded inside JUEGOS Arcade Hub iframe, point invite link straight at the Hub URL!
    if (window.top && window.top !== window && window.top.location?.origin === window.location.origin) {
      const base = `${window.top.location.origin}${window.top.location.pathname}`;
      return `${base}#pool?room=${roomCode}`;
    }
  } catch {
    // Fallback to standalone pool URL
  }
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}?room=${roomCode}`;
}

export function readInitialRoomCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const qs = new URLSearchParams(window.location.search);
  const fromQuery = qs.get('room');
  if (fromQuery) return normalizeRoomCode(fromQuery);
  const hashMatch = window.location.hash.match(/room=([A-Za-z0-9]+)/i);
  return hashMatch ? normalizeRoomCode(hashMatch[1]) : null;
}

const NAME_STORAGE_KEY = 'breakpoint_online_player_name';

export function loadSavedPlayerName(): string {
  try {
    const v = localStorage.getItem(NAME_STORAGE_KEY);
    if (v && v.trim()) return v.trim().slice(0, 16);
  } catch {
    // ignore
  }
  return 'Player';
}

export function savePlayerName(name: string): void {
  try {
    localStorage.setItem(NAME_STORAGE_KEY, name.trim().slice(0, 16) || 'Player');
  } catch {
    // ignore
  }
}
