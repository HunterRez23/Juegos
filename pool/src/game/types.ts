export type PoolVariant = '8ball' | '9ball';
export type PlayMode = 'ai' | 'pvp' | 'online' | 'practice';
export type OnlineRole = 1 | 2;
export type AiDifficulty = 'club' | 'hustler' | 'pro';
export type AimGuideLevel = 'full' | 'short' | 'none';
export type TableThemeId = 'emerald' | 'tourBlue' | 'burgundy' | 'obsidian';
export type BallGroup = 'solids' | 'stripes' | null;
export type BarVibe = 'chill' | 'classic' | 'rowdy';
export type BrawlTriggerKind = 'midgame' | 'endgame' | 'provoke';
export type BrawlWeaponKind = 'fists' | 'cue' | 'stool' | 'bottle' | 'chalk';

export interface BrawlResultSummary {
  won: boolean;
  trigger: BrawlTriggerKind;
  headline: string;
  subtext: string;
  knockouts: number;
  counters: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface Quat {
  w: number;
  x: number;
  y: number;
  z: number;
}

export interface CueSpin {
  /** -1 (full left english) .. +1 (full right english) */
  x: number;
  /** -1 (full draw / backspin) .. +1 (full follow / topspin) */
  y: number;
}

export interface BallState {
  id: number; // 0 = cue ball, 1..15 = object balls
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** World-space equatorial cloth velocity induced by top/back rolling spin (px/s) */
  rollVx: number;
  rollVy: number;
  /** Z-axis side spin (english), rad/s-like signed scalar */
  sideSpin: number;
  /** 3D orientation quaternion for authentic rolling stripes & numbers */
  quat: Quat;
  pocketed: boolean;
  /** Active drop-into-pocket animation progress (0..1) */
  dropping: boolean;
  dropPocketIndex: number | null;
  dropProgress: number;
}

export interface PocketDef {
  id: number;
  x: number;
  y: number;
  dropRadius: number;
  visualRadius: number;
  isCorner: boolean;
  label: string;
}

export interface RailSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  nx: number; // inward unit normal
  ny: number;
  isJawWall?: boolean;
}

export interface JawKnuckle {
  x: number;
  y: number;
  r: number;
}

export interface TableTheme {
  id: TableThemeId;
  name: string;
  subtitle: string;
  feltCenter: string;
  feltMid: string;
  feltEdge: string;
  cushionInner: string;
  railWoodLight: string;
  railWoodMid: string;
  railWoodDark: string;
  hardwareMetal: string;
  hardwareHighlight: string;
  diamondInlay: string;
  lineColor: string;
}

export interface PhysicsSoundEvent {
  type: 'ball' | 'rail' | 'pocket' | 'cue';
  intensity: number; // 0..1
}

export interface ShotTelemetry {
  firstContactBallId: number | null;
  pocketedIds: number[];
  pocketedDetails: { ballId: number; pocketId: number }[];
  railHitAfterContact: boolean;
  anyRailHit: boolean;
  cueBallScratched: boolean;
}

export interface TurnOutcome {
  nextPlayer: 1 | 2;
  keepTurn: boolean;
  foul: boolean;
  foulReason: string | null;
  ballInHand: boolean;
  behindHeadString: boolean;
  assignedGroups: [BallGroup, BallGroup];
  winner: 1 | 2 | null;
  winReason: string | null;
  headline: string;
  respottedBalls: number[];
}

export interface AimPrediction {
  hitType: 'ball' | 'rail' | 'none';
  impactX: number;
  impactY: number;
  targetBallId: number | null;
  objectStartX: number | null;
  objectStartY: number | null;
  objectEndX: number | null;
  objectEndY: number | null;
  objectBounceEndX: number | null;
  objectBounceEndY: number | null;
  cuePath: Vec2[];
  cueDeflectX: number | null;
  cueDeflectY: number | null;
  hasSpinEffect: boolean;
  isIllegalTarget: boolean;
  aimedPocketId: number | null;
}

export interface PoolMatchState {
  variant: PoolVariant;
  mode: PlayMode;
  aiDifficulty: AiDifficulty;
  barVibe: BarVibe;
  currentPlayer: 1 | 2;
  playerNames: [string, string];
  groups: [BallGroup, BallGroup]; // index 0 = P1, index 1 = P2
  isBreakShot: boolean;
  ballInHand: boolean;
  behindHeadString: boolean;
  calledPocketId: number | null;
  phase: 'aiming' | 'shooting' | 'aiThinking' | 'aiStroking' | 'brawling' | 'gameOver';
  winner: 1 | 2 | null;
  winReason: string | null;
  statusBanner: string;
  statusTone: 'neutral' | 'good' | 'foul' | 'win';
  shotCount: number;
  hotStreak: number;
  lastBrawlShotCount: number;
  brawlTrigger: BrawlTriggerKind | null;
  brawlPrePhase: 'aiming' | 'gameOver' | null;
  brawlLastResult: BrawlResultSummary | null;
  brawlWins: number;
  brawlLosses: number;
  p1Wins: number;
  p2Wins: number;
}
