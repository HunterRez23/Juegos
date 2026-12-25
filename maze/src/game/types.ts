export type MazeMode = 'torchlight' | 'classic' | 'rush';
export type MazeSizeId = 'small' | 'medium' | 'large' | 'colossal';
export type MazeThemeId = 'amber' | 'cyber' | 'emerald' | 'crimson';

export const WALL_N = 1;
export const WALL_E = 2;
export const WALL_S = 4;
export const WALL_W = 8;

export interface CellPos {
  r: number;
  c: number;
}

export interface MazeCell {
  r: number;
  c: number;
  /** Bitmask of walls present: WALL_N | WALL_E | WALL_S | WALL_W */
  walls: number;
  /** Whether player has discovered this tile in Torchlight mode */
  discovered: boolean;
  /** Smooth 0..1 reveal opacity for newly discovered tiles */
  revealAlpha: number;
  /** 0..1 fading breadcrumb glow from player footsteps */
  visitedGlow: number;
}

export interface MazeTheme {
  id: MazeThemeId;
  name: string;
  tagline: string;
  bgOuter: string;
  floorBase: string;
  floorAlt: string;
  floorGrid: string;
  wallFill: string;
  wallBevel: string;
  wallGlow: string;
  playerCore: string;
  playerRing: string;
  playerTorchRgb: string; // e.g. '251, 191, 36'
  trailRgb: string;
  keyColor: string;
  gemColor: string;
  timeColor: string;
  portalLocked: string;
  portalOpen: string;
  warpA: string;
  warpB: string;
  sentinelColor: string;
  sonarColor: string;
  accentHex: string;
}

export interface MazeSizeConfig {
  id: MazeSizeId;
  label: string;
  cols: number;
  rows: number;
  keys: number;
  gems: number;
  sentinels: number;
  warpPairs: number;
  braidRatio: number;
  parSec: number;
  rushSec: number;
  torchRadius: number;
}

export interface CollectibleItem {
  id: number;
  kind: 'key' | 'gem' | 'time';
  r: number;
  c: number;
  x: number;
  y: number;
  collected: boolean;
  phase: number;
}

export interface WarpPad {
  id: number;
  pairId: number;
  r: number;
  c: number;
  x: number;
  y: number;
  targetR: number;
  targetC: number;
  color: string;
}

export interface SentinelDrone {
  id: number;
  x: number;
  y: number;
  angle: number;
  baseSpeed: number;
  patrolPath: CellPos[];
  pathIndex: number;
  dirSign: 1 | -1;
  alertTimer: number;
  visionRange: number;
}

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facingAngle: number;
  dashTimer: number;
  dashCooldown: number;
  dashDirX: number;
  dashDirY: number;
  invulnTimer: number;
  warpCooldown: number;
  safeX: number;
  safeY: number;
  afterimages: { x: number; y: number; alpha: number }[];
}

export interface Particle2D {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface FloatingCallout {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface MazeSoundEvent {
  type: 'gem' | 'key' | 'portalUnlock' | 'time' | 'warp' | 'dash' | 'sonar' | 'hit' | 'win' | 'lose';
}

export interface MazeGameState {
  cols: number;
  rows: number;
  grid: MazeCell[][];
  start: CellPos;
  exit: CellPos;
  player: PlayerState;
  collectibles: CollectibleItem[];
  warps: WarpPad[];
  sentinels: SentinelDrone[];
  particles: Particle2D[];
  callouts: FloatingCallout[];

  mode: MazeMode;
  sizeId: MazeSizeId;
  themeId: MazeThemeId;
  floor: number;
  status: 'playing' | 'won' | 'lost';

  keysCollected: number;
  keysTotal: number;
  gemsCollected: number;
  gemsTotal: number;
  exitUnlocked: boolean;

  shields: number;
  maxShields: number;
  elapsedSec: number;
  timeLeftSec: number;
  parTimeSec: number;
  floorScore: number;
  totalScore: number;
  starsEarned: number;
  discoveredCount: number;

  // Sonar hint pulse
  sonarPath: CellPos[];
  sonarTimer: number;
  sonarCooldown: number;
  sonarWaveRadius: number;
  sonarOriginX: number;
  sonarOriginY: number;

  // Camera shake & subtle juice
  shakeTimer: number;
  shakeMag: number;
  timeSec: number;
}

export interface InputVector {
  x: number;
  y: number;
  dashPressed: boolean;
  sonarPressed: boolean;
}

export interface HudSnapshot {
  floor: number;
  mode: MazeMode;
  sizeId: MazeSizeId;
  themeId: MazeThemeId;
  status: 'playing' | 'won' | 'lost';
  keysCollected: number;
  keysTotal: number;
  gemsCollected: number;
  gemsTotal: number;
  exitUnlocked: boolean;
  shields: number;
  maxShields: number;
  elapsedSec: number;
  timeLeftSec: number;
  parTimeSec: number;
  floorScore: number;
  totalScore: number;
  starsEarned: number;
  exploredPct: number;
  dashReadyPct: number;
  sonarReadyPct: number;
}
