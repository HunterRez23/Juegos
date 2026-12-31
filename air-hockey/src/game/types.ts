export type PlayMode = 'ai' | 'pvp' | 'online';
export type AiDifficulty = 'rookie' | 'club' | 'pro' | 'champion';
export type RulesetMode = 'classic' | 'arcade';
export type TableThemeId = 'neonIce' | 'proRink' | 'sunsetSynth' | 'emeraldClub';
export type OnlineRole = 1 | 2;
export type PlayerSide = 1 | 2;

export type PowerUpKind =
  | 'wideMallet'
  | 'turboPuck'
  | 'freezeRival'
  | 'multiPuck'
  | 'goalShield';

export interface Vec2 {
  x: number;
  y: number;
}

export interface PuckState {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  /** Subtle Z-axis slice spin that gently curves rail rebounds */
  spin: number;
  /** Rotation angle for glossy sheen visual */
  angle: number;
  lastTouchedBy: PlayerSide | null;
  turboTimer: number;
  trail: Vec2[];
}

export interface MalletState {
  side: PlayerSide;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  radius: number;
  wideTimer: number;
  freezeTimer: number;
  shieldHits: number;
  hitFlash: number;
}

export interface PowerUpPickup {
  id: number;
  kind: PowerUpKind;
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
}

export interface RailFlashFx {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface ParticleFx {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'spark' | 'ring' | 'confetti';
}

export type PhysicsEvent =
  | {
      type: 'malletHit';
      side: PlayerSide;
      x: number;
      y: number;
      intensity: number;
      speedKmh: number;
    }
  | { type: 'railHit'; x: number; y: number; intensity: number }
  | { type: 'postHit'; x: number; y: number; intensity: number }
  | { type: 'shieldBlock'; side: PlayerSide; x: number; y: number }
  | { type: 'puckHit'; x: number; y: number; intensity: number }
  | { type: 'goal'; scorer: PlayerSide; speedKmh: number; x: number; y: number }
  | { type: 'powerUp'; kind: PowerUpKind; side: PlayerSide; x: number; y: number };

export interface TableTheme {
  id: TableThemeId;
  name: string;
  subtitle: string;
  isLight: boolean;
  bgOuter: string;
  surfaceCenter: string;
  surfaceEdge: string;
  ventDotColor: string;
  linePrimary: string;
  lineSecondary: string;
  railOuter: string;
  railInner: string;
  railTrim: string;
  p1Color: string;
  p1Glow: string;
  p2Color: string;
  p2Glow: string;
  puckFill: string;
  puckRim: string;
  puckGlow: string;
}

export interface MatchState {
  mode: PlayMode;
  ruleset: RulesetMode;
  aiDifficulty: AiDifficulty;
  targetScore: number;
  themeId: TableThemeId;
  playerNames: [string, string];
  scores: [number, number];
  phase: 'ready' | 'countdown' | 'playing' | 'goalPause' | 'gameOver';
  countdownSec: number;
  goalPauseTimer: number;
  lastScorer: PlayerSide | null;
  serveTo: PlayerSide | null;
  winner: PlayerSide | null;
  rallyHits: number;
  bestRally: number;
  lastShotKmh: number;
  peakShotKmh: number;
  p1Wins: number;
  p2Wins: number;
  bannerText: string;
  bannerAccent: 'neutral' | 'p1' | 'p2' | 'power';
}

export interface ArenaWorld {
  pucks: PuckState[];
  mallets: [MalletState, MalletState];
  pickups: PowerUpPickup[];
  powerSpawnTimer: number;
  nextPickupId: number;
  nextPuckId: number;
  stallTimer: number;
}
