import Peer, { DataConnection } from 'peerjs';
import { OnlineRole, WorldId } from './types';

export type OnlineConnStatus =
  | 'idle'
  | 'creating'
  | 'waiting'
  | 'joining'
  | 'connected'
  | 'disconnected'
  | 'error';

export type GolfOnlinePacket =
  | { type: 'hello'; name: string }
  | { type: 'welcome'; hostName: string; worldId: WorldId; holeIndex: number }
  | { type: 'aim'; angle: number; power: number }
  | { type: 'putt'; angle: number; power: number; ballX: number; ballZ: number }
  | { type: 'nextHole'; holeIndex: number }
  | { type: 'restartCourse'; worldId: WorldId };

const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PEER_PREFIX = 'fw3d-minigolf-room-';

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
      return `${base}#mini-golf?room=${code}`;
    }
  } catch {
    // ignore cross-origin
  }
  const u = new URL(window.location.href);
  u.searchParams.set('room', code);
  return u.toString();
}

export function loadSavedName(): string {
  if (typeof window === 'undefined') return 'Golfer';
  try {
    return localStorage.getItem('fairway3d_name') || 'Golfer';
  } catch {
    return 'Golfer';
  }
}

export function savePlayerName(name: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem('fairway3d_name', name.trim().slice(0, 16) || 'Golfer');
  } catch {
    // ignore
  }
}

export interface GolfOnlineCallbacks {
  onStatusChange: (status: OnlineConnStatus, message?: string) => void;
  onPeerConnected: (role: OnlineRole) => void;
  onPeerDisconnected: () => void;
  onPacket: (packet: GolfOnlinePacket) => void;
}

export class MiniGolfOnlineClient {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private role: OnlineRole | null = null;
  private lastAimAt = 0;
  private cbs: GolfOnlineCallbacks;

  constructor(callbacks: GolfOnlineCallbacks) {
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
    this.cbs.onStatusChange('creating', 'Creating online tee time...');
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
      this.attach(incoming, 1);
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
      const conn = peer.connect(`${PEER_PREFIX}${code}`, { reliable: true });
      this.attach(conn, 2);
    });
    peer.on('error', (err) => {
      this.cbs.onStatusChange('error', err.message || `Could not join room ${code}`);
    });
  }

  private attach(conn: DataConnection, role: OnlineRole): void {
    this.conn = conn;
    conn.on('open', () => {
      this.cbs.onStatusChange('connected', 'Connected — live 1v1 match!');
      this.cbs.onPeerConnected(role);
    });
    conn.on('data', (data) => {
      if (data && typeof data === 'object' && 'type' in data) {
        this.cbs.onPacket(data as GolfOnlinePacket);
      }
    });
    conn.on('close', () => {
      this.conn = null;
      this.cbs.onStatusChange('disconnected', 'Opponent left the course');
      this.cbs.onPeerDisconnected();
    });
    conn.on('error', () => {
      this.cbs.onStatusChange('error', 'Connection interrupted');
    });
  }

  public send(packet: GolfOnlinePacket): void {
    if (this.conn && this.conn.open) {
      this.conn.send(packet);
    }
  }

  public sendAimThrottled(angle: number, power: number): void {
    const now = performance.now();
    if (now - this.lastAimAt < 35) return;
    this.lastAimAt = now;
    this.send({ type: 'aim', angle, power });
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
    if (notify) this.cbs.onStatusChange('idle');
  }
}
