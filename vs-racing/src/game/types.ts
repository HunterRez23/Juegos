export type GameMode = 'quick' | 'gp' | 'timetrial' | 'versus2p';
export type ControlScheme = 'mouse' | 'mouseHold' | 'keyboard';
export type DifficultyLevel = 'rookie' | 'pro' | 'ace';
export type TrackId = 'sunset' | 'canyon' | 'alpine' | 'neon';
export type CarId = 'vipera' | 'apex' | 'titan' | 'kaze';
export type SurfaceType = 'asphalt' | 'curb' | 'offroad' | 'wall';

export interface Vec2 {
  x: number;
  y: number;
}

export interface CarStats {
  topSpeed: number; // world px/sec
  accel: number; // px/sec^2
  handling: number; // rad/sec base turn rate
  grip: number; // lateral friction strength
  driftBoost: number; // drift charge rate multiplier
  nitroPower: number; // extra top speed multiplier
}

export interface CarSpec {
  id: CarId;
  name: string;
  archetype: string;
  tagline: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  number: string;
  stats: CarStats;
  ratings: {
    speed: number; // 1..10
    accel: number;
    handling: number;
    drift: number;
  };
}

export interface UpgradeLevels {
  engine: number; // 0..3
  tires: number; // 0..3
  turbo: number; // 0..3
}

export interface TrackTheme {
  id: TrackId;
  background: string;
  backgroundSecondary: string;
  offroadNoise: string;
  asphalt: string;
  asphaltEdge: string;
  asphaltLane: string;
  curbA: string;
  curbB: string;
  barrierOuter: string;
  barrierInner: string;
  dustColor: string;
  isNight: boolean;
  propType: 'palm' | 'canyon' | 'pine' | 'neon';
}

export interface BoostPadDef {
  progress: number; // 0..1 along spline
  offsetRatio: number; // -0.5..0.5 of halfWidth
}

export interface TrackDefinition {
  id: TrackId;
  name: string;
  location: string;
  tagline: string;
  difficultyLabel: string;
  laps: number;
  halfWidth: number;
  runoffWidth: number;
  parTimeSec: number;
  controlPoints: Vec2[];
  boostPads: BoostPadDef[];
  theme: TrackTheme;
}

export interface TrackSample {
  index: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  nx: number;
  ny: number;
  halfWidth: number;
  curvature: number;
  cumDist: number;
  progress: number;
  racingOffset: number;
  hasLeftCurb: boolean;
  hasRightCurb: boolean;
}

export interface BoostPadInstance {
  x: number;
  y: number;
  angle: number;
  length: number;
  width: number;
  sampleIndex: number;
}

export interface SceneryProp {
  x: number;
  y: number;
  radius: number;
  rotation: number;
  variant: number;
  kind: 'tree' | 'rock' | 'grandstand' | 'light';
}

export interface BuiltTrack {
  def: TrackDefinition;
  samples: TrackSample[];
  totalLength: number;
  bounds: { minX: number; maxX: number; minY: number; maxY: number; width: number; height: number };
  boostPads: BoostPadInstance[];
  props: SceneryProp[];
  spatialCellSize: number;
  spatialBuckets: Map<string, number[]>;
}

export interface SurfaceQuery {
  surface: SurfaceType;
  sample: TrackSample;
  signedOffset: number;
  distance: number;
  wallPenetration: number;
  wallNormalX: number;
  wallNormalY: number;
}

export interface CarInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1..1
  handbrake: boolean;
  nitro: boolean;
}

export interface RacerState {
  id: string;
  name: string;
  isPlayer: boolean;
  playerSlot: 1 | 2 | null;
  carSpec: CarSpec;
  effectiveStats: CarStats;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  angularVel: number;
  steerVisual: number;
  speed: number;
  forwardSpeed: number;
  lateralSpeed: number;
  surface: SurfaceType;
  drifting: boolean;
  driftCharge: number; // seconds of active drift for mini-boost
  driftExitBoostTimer: number;
  boostPadTimer: number;
  nitro: number; // 0..100
  nitroActive: boolean;
  braking: boolean;
  lap: number; // 1..totalLaps (or totalLaps + 1 when finished)
  maxCheckpointIdx: number; // monotonic checkpoint progress within current lap (0..3)
  sampleIndex: number;
  progress: number; // 0..1
  totalProgress: number; // lap + progress
  lapStartTime: number;
  lapTimes: number[];
  bestLapTime: number | null;
  finished: boolean;
  finishTime: number | null;
  finishOrder: number | null;
  position: number; // 1..N
  // AI personality traits
  aiTargetOffset: number;
  aiSkill: number;
  aiAggression: number;
  aiPhaseOffset: number;
  wrongWay: boolean;
  lastSkidLeft: Vec2 | null;
  lastSkidRight: Vec2 | null;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  maxSize: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'smoke' | 'dust' | 'spark' | 'flame';
}

export interface SkidSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  alpha: number;
  width: number;
}

export interface GhostFrame {
  t: number;
  x: number;
  y: number;
  angle: number;
  nitro: boolean;
}

export interface GhostRecording {
  trackId: TrackId;
  carId: CarId;
  lapTime: number;
  frames: GhostFrame[];
}

export interface RaceHudSnapshot {
  phase: 'countdown' | 'racing' | 'finished';
  countdownValue: number; // 3, 2, 1, 0 (GO)
  raceTime: number;
  totalLaps: number;
  players: {
    slot: 1 | 2;
    name: string;
    carName: string;
    position: number;
    totalRacers: number;
    lap: number;
    speedKmh: number;
    nitro: number;
    nitroActive: boolean;
    drifting: boolean;
    driftCharge: number;
    currentLapTime: number;
    bestLapTime: number | null;
    lastLapDelta: number | null;
    wrongWay: boolean;
    finished: boolean;
  }[];
  standings: {
    id: string;
    name: string;
    carName: string;
    color: string;
    isPlayer: boolean;
    playerSlot: 1 | 2 | null;
    position: number;
    finished: boolean;
    finishTime: number | null;
    bestLapTime: number | null;
    lap: number;
  }[];
  minimapRacers: {
    id: string;
    x: number;
    y: number;
    color: string;
    isPlayer: boolean;
    playerSlot: 1 | 2 | null;
  }[];
  ghostActive: boolean;
  ghostBestLap: number | null;
}

export interface PlayerProfile {
  credits: number;
  upgrades: UpgradeLevels;
  bestLaps: Partial<Record<TrackId, number>>;
  trophies: Partial<Record<TrackId, 'gold' | 'silver' | 'bronze'>>;
  racesCompleted: number;
  wins: number;
  soundEnabled: boolean;
  controlScheme: ControlScheme;
}
