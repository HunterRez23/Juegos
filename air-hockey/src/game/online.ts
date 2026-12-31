import Peer, { DataConnection } from 'peerjs';
import {
  ArenaWorld,
  MatchState,
  OnlineRole,
  PhysicsEvent,
  PowerUpKind,
  RulesetMode,
} from './types';

export type OnlineConnStatus =
  | 'idle'
  | 'creating'
  | 'waiting'
  | 'joining'
  | 'connected'
  | 'disconnected'
  | 'error';

export interface SyncedSnapshot {
  pucks: { id: number; x: number; y: number; vx: number; vy: number; turbo: number }[];
  mallets: [
    { x: number; y: number; r: number; wide: number; freeze: number; shield: number },
    { x: number; y: number; r: number; wide: number; freeze: number; shield: number },
  ];
  pickups: { id: number; kind: PowerUpKind; x: number; y: number; life: number }[];
  scores: [number, number];
  phase: MatchState['phase'];
  countdownSec: number;
  winner: 1 | 2 | null;
  rallyHits: number;
  lastShotKmh: number;
  peakShotKmh: number;
  bannerText: string;
  bannerAccent: MatchState['bannerAccent'];
  p1Wins: number;
  p2Wins: number;
  events: PhysicsEvent[];
}

export type OnlinePacket =
  | { type: 'hello'; name: string }
  | {
      type: 'welcome';
      hostName: string;
      ruleset: RulesetMode;
      targetScore: number;
    }
  | { type: 'input'; x: number; y: number }
  | { type: 'state'; snap: SyncedSnapshot }
  | { type: 'rematchRequest' }
  | { type: 'emote'; text: string; fromName: string };

const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PEER_PREFIX = 'hg-airhockey-room-';

export function generateRoomCode(length = 5): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
  }
  return out;
}

export function normalizeRoomCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export function readInitialRoomCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const sp = new URLSearchParams(window.location.search);
    const q = sp.get('room');
    if (q) return normalizeRoomCode(q);
  } catch {
    // ignore
  }
  return '';
}

export function buildInviteUrl(roomCode: string): string {
  if (typeof window === 'undefined') return '';
  const code = normalizeRoomCode(roomCode);
  try {
    const topHref = window.top?.location?.href;
    if (topHref && topHref !== window.location.href) {
      const base = topHref.split('#')[0];
      return `${base}#air-hockey?room=${code}`;
    }
  } catch {
    // cross-origin iframe fallback
  }
  const url = new URL(window.location.href);
  url.searchParams.set('room', code);
  return url.toString();
}

export function loadSavedPlayerName(): string {
  if (typeof window === 'undefined') return 'Player';
  try {
    return localStorage.getItem('hyperglide_player_name') || 'Player';
  } catch {
    return 'Player';
  }
}

export function savePlayerName(name: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem('hyperglide_player_name', name.trim().slice(0, 16) || 'Player');
  } catch {
    // ignore
  }
}

export function packSnapshot(
  world: ArenaWorld,
  match: MatchState,
  events: PhysicsEvent[],
): SyncedSnapshot {
  return {
    pucks: world.pucks.map((p) => ({
      id: p.id,
      x: Math.round(p.x * 10) / 10,
      y: Math.round(p.y * 10) / 10,
      vx: Math.round(p.vx),
      vy: Math.round(p.vy),
      turbo: Math.round(p.turboTimer * 10) / 10,
    })),
    mallets: [
      {
        x: Math.round(world.mallets[0].x * 10) / 10,
        y: Math.round(world.mallets[0].y * 10) / 10,
        r: Math.round(world.mallets[0].radius),
        wide: Math.round(world.mallets[0].wideTimer * 10) / 10,
        freeze: Math.round(world.mallets[0].freezeTimer * 10) / 10,
        shield: world.mallets[0].shieldHits,
      },
      {
        x: Math.round(world.mallets[1].x * 10) / 10,
        y: Math.round(world.mallets[1].y * 10) / 10,
        r: Math.round(world.mallets[1].radius),
        wide: Math.round(world.mallets[1].wideTimer * 10) / 10,
        freeze: Math.round(world.mallets[1].freezeTimer * 10) / 10,
        shield: world.mallets[1].shieldHits,
      },
    ],
    pickups: world.pickups.map((pu) => ({
      id: pu.id,
      kind: pu.kind,
      x: Math.round(pu.x),
      y: Math.round(pu.y),
      life: Math.round(pu.life * 10) / 10,
    })),
    scores: [match.scores[0], match.scores[1]],
    phase: match.phase,
    countdownSec: match.countdownSec,
    winner: match.winner,
    rallyHits: match.rallyHits,
    lastShotKmh: match.lastShotKmh,
    peakShotKmh: match.peakShotKmh,
    bannerText: match.bannerText,
    bannerAccent: match.bannerAccent,
    p1Wins: match.p1Wins,
    p2Wins: match.p2Wins,
    events,
  };
}

export interface OnlineCallbacks {
  onStatusChange: (status: OnlineConnStatus, message?: string) => void;
  onPeerConnected: (role: OnlineRole) => void;
  onPeerDisconnected: () => void;
  onPacket: (packet: OnlinePacket) => void;
}

export class AirHockeyOnlineClient {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private role: OnlineRole | null = null;
  private lastInputSentAt = 0;
  private lastStateSentAt = 0;
  private cbs: OnlineCallbacks;

  constructor(callbacks: OnlineCallbacks) {
    this.cbs = callbacks;
  }

  public isConnected(): boolean {
    return Boolean(this.conn && this.conn.open);
  }

  public getRole(): OnlineRole | null {
    return this.role;
  }

  public hostRoom(): string {
    this.disconnect(false);
    const code = generateRoomCode(5);
    this.role = 1;
    this.cbs.onStatusChange('creating', 'Creating live room...');

    const peer = new Peer(`${PEER_PREFIX}${code}`, { debug: 0 });
    this.peer = peer;

    peer.on('open', () => {
      this.cbs.onStatusChange('waiting', `Room ${code} ready — waiting for rival`);
    });

    peer.on('connection', (incoming) => {
      if (this.conn && this.conn.open) {
        incoming.close();
        return;
      }
      this.attachConnection(incoming, 1);
    });

    peer.on('error', (err) => {
      this.cbs.onStatusChange('error', err.message || 'Connection error');
    });

    return code;
  }

  public joinRoom(rawCode: string): void {
    const code = normalizeRoomCode(rawCode);
    if (code.length < 4) {
      this.cbs.onStatusChange('error', 'Enter a valid 5-letter room code');
      return;
    }
    this.disconnect(false);
    this.role = 2;
    this.cbs.onStatusChange('joining', `Joining room ${code}...`);

    const peer = new Peer({ debug: 0 });
    this.peer = peer;

    peer.on('open', () => {
      const conn = peer.connect(`${PEER_PREFIX}${code}`, { reliable: false });
      this.attachConnection(conn, 2);
    });

    peer.on('error', (err) => {
      this.cbs.onStatusChange('error', err.message || `Could not join room ${code}`);
    });
  }

  private attachConnection(conn: DataConnection, role: OnlineRole): void {
    this.conn = conn;
    conn.on('open', () => {
      this.cbs.onStatusChange('connected', 'Connected — live match ready!');
      this.cbs.onPeerConnected(role);
    });
    conn.on('data', (data) => {
      if (data && typeof data === 'object' && 'type' in data) {
        this.cbs.onPacket(data as OnlinePacket);
      }
    });
    conn.on('close', () => {
      this.conn = null;
      this.cbs.onStatusChange('disconnected', 'Opponent left the table');
      this.cbs.onPeerDisconnected();
    });
    conn.on('error', () => {
      this.cbs.onStatusChange('error', 'Peer connection interrupted');
    });
  }

  public send(packet: OnlinePacket): void {
    if (this.conn && this.conn.open) {
      this.conn.send(packet);
    }
  }

  public sendInputThrottled(x: number, y: number): void {
    const now = performance.now();
    if (now - this.lastInputSentAt < 18) return;
    this.lastInputSentAt = now;
    this.send({ type: 'input', x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 });
  }

  public sendStateThrottled(snap: SyncedSnapshot, force = false): void {
    const now = performance.now();
    if (!force && now - this.lastStateSentAt < 22) return;
    this.lastStateSentAt = now;
    this.send({ type: 'state', snap });
  }

  public disconnect(notify = false): void {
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
    if (notify) {
      this.cbs.onStatusChange('idle');
    }
  }
}
