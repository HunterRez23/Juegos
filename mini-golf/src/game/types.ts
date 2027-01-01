export type WorldId = 'meadows' | 'sahara' | 'cyberputt' | 'pirates';
export type PlayMode = 'solo' | 'ai' | 'local' | 'online';
export type AiDifficulty = 'club' | 'pro' | 'tour';
export type CameraViewMode = 'follow' | 'overview';
export type OnlineRole = 1 | 2;

export interface Vec2 {
  x: number;
  z: number;
}

export interface Quat {
  w: number;
  x: number;
  y: number;
  z: number;
}

export type SlopeDir = '+x' | '-x' | '+z' | '-z';

export interface DeckRect {
  /** Center X in world meters */
  x: number;
  /** Center Z in world meters */
  z: number;
  /** Width along X */
  w: number;
  /** Depth along Z */
  d: number;
  /** Base elevation (default 0) */
  yStart?: number;
  /** End elevation along `slopeDir` (equals yStart if flat) */
  yEnd?: number;
  /** Direction along which height goes linearly from yStart -> yEnd */
  slopeDir?: SlopeDir;
}

export interface WallSegment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  /** Optional custom wall height above deck */
  height?: number;
  /** Accent angled bank bumper styling */
  isBank?: boolean;
}

export interface RectZone {
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface BoostZone extends RectZone {
  dirX: number;
  dirZ: number;
  strength: number;
}

export interface BumperDef {
  x: number;
  z: number;
  r: number;
  bounce?: number;
  color?: string;
}

export interface MoverDef {
  id: string;
  kind: 'slider' | 'windmill' | 'spinner';
  x: number;
  z: number;
  /** Half-length and half-thickness of the sweeping bar/block */
  halfW: number;
  halfD: number;
  /** For slider: travel vector and frequency */
  moveX?: number;
  moveZ?: number;
  speed: number;
  phase?: number;
}

export interface PortalPair {
  id: string;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  r: number;
  color: string;
}

export interface HoleDef {
  index: number; // 0..8 within world
  worldId: WorldId;
  name: string;
  par: number;
  tip: string;
  tee: Vec2;
  cup: Vec2;
  decks: DeckRect[];
  walls: WallSegment[];
  sandZones: RectZone[];
  waterZones: RectZone[];
  boostZones: BoostZone[];
  bumpers: BumperDef[];
  movers: MoverDef[];
  portals: PortalPair[];
}

export interface WorldThemeDef {
  id: WorldId;
  name: string;
  subtitle: string;
  badge: string;
  skyTop: string;
  skyBottom: string;
  fogColor: string;
  ambientLight: number;
  sunColor: number;
  turfPrimary: string;
  turfStripe: string;
  wallColor: string;
  wallCapColor: string;
  bankAccent: string;
  waterColor: string;
  waterDeep: string;
  sandColor: string;
  accentHex: string;
  accentCss: string;
  isNeon?: boolean;
  propStyle: 'meadows' | 'sahara' | 'cyberputt' | 'pirates';
}

export interface BallState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  quat: Quat;
  inCup: boolean;
  cupDropProgress: number;
  lastSafeX: number;
  lastSafeZ: number;
  portalCooldown: number;
  outOfBoundsTimer: number;
}

export type GolfEvent =
  | { type: 'putt'; power: number; x: number; y: number; z: number }
  | { type: 'wall'; intensity: number; x: number; y: number; z: number }
  | { type: 'bumper'; intensity: number; x: number; y: number; z: number; color: string }
  | { type: 'sand'; x: number; y: number; z: number }
  | { type: 'boost'; x: number; y: number; z: number }
  | { type: 'portal'; x: number; y: number; z: number; destX: number; destZ: number; color: string }
  | { type: 'water'; x: number; y: number; z: number }
  | {
      type: 'cupBounce';
      intensity: number;
      surface: 'rim' | 'wall' | 'floor';
      x: number;
      y: number;
      z: number;
    }
  | { type: 'cup'; x: number; y: number; z: number };

export interface PlayerSlot {
  id: number;
  name: string;
  color: string;
  isAi: boolean;
  ball: BallState;
  holeStrokes: number[]; // length 9 (0 = not played yet)
  currentStrokes: number;
  finishedHole: boolean;
}

export interface MatchState {
  worldId: WorldId;
  mode: PlayMode;
  aiDifficulty: AiDifficulty;
  holeIndex: number; // 0..8
  activePlayerIndex: number;
  players: PlayerSlot[];
  phase: 'aiming' | 'rolling' | 'aiThinking' | 'holeComplete' | 'courseComplete';
  statusText: string;
  statusTone: 'neutral' | 'good' | 'warn' | 'celebrate';
  lastCallout: string | null;
}

export type BallSkinId =
  | 'classic'
  | 'goldTour'
  | 'cyberCore'
  | 'magma'
  | 'oceanPearl'
  | 'emeraldStar'
  | 'galaxy'
  | 'pirateGold';

export type TrailStyleId = 'clean' | 'emerald' | 'cyan' | 'gold' | 'plasma' | 'rainbow';

export interface BallSkinDef {
  id: BallSkinId;
  name: string;
  price: number;
  baseColor: string;
  accentColor: string;
  pattern: 'dimple' | 'stripe' | 'rings' | 'swirl' | 'star' | 'skull';
}

export interface TrailStyleDef {
  id: TrailStyleId;
  name: string;
  price: number;
  color: string;
  secondary?: string;
}

export interface PlayerProfile {
  coins: number;
  ownedSkins: BallSkinId[];
  equippedSkin: BallSkinId;
  ownedTrails: TrailStyleId[];
  equippedTrail: TrailStyleId;
  bestScores: Partial<Record<WorldId, number>>;
  holesInOne: number;
  coursesCompleted: number;
}
