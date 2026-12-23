import { BarVibe, BrawlResultSummary, BrawlTriggerKind, BrawlWeaponKind } from './types';

export type BrawlEnemyRole = 'opponent' | 'patron';
export type BrawlEnemyAction =
  | 'intro'
  | 'approach'
  | 'windup'
  | 'attack'
  | 'recover'
  | 'stunned'
  | 'knockedDown';

export type BrawlAttackKind = 'jab' | 'haymaker' | 'bottleThrow';

export interface BrawlEnemyState {
  id: number;
  name: string;
  role: BrawlEnemyRole;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  action: BrawlEnemyAction;
  actionTimer: number;
  actionDuration: number;
  attackKind: BrawlAttackKind;
  attackHasHit: boolean;
  counterWindowOpen: boolean;
  blindedTimer: number;
  hitFlash: number;
  strafeSign: number;
  animPhase: number;
  attackCooldown: number;
}

export interface BrawlPickupItem {
  id: number;
  kind: Exclude<BrawlWeaponKind, 'fists'>;
  label: string;
  x: number;
  z: number;
  uses: number;
  taken: boolean;
  respawnTimer: number;
}

export interface BrawlProjectile {
  id: number;
  kind: 'bottle' | 'chalk' | 'stool';
  fromPlayer: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotZ: number;
  life: number;
}

export interface BrawlEvent {
  type:
    | 'start'
    | 'punch'
    | 'heavy'
    | 'block'
    | 'parry'
    | 'duck'
    | 'counterHit'
    | 'glassShatter'
    | 'woodSnap'
    | 'chalkPoof'
    | 'whoosh'
    | 'pickup'
    | 'ko'
    | 'bouncerEnd';
  x?: number;
  y?: number;
  z?: number;
  color?: number;
  intensity?: number;
}

export interface BrawlCounterPrompt {
  action: 'duck' | 'parry';
  label: string;
  timeLeft: number;
  enemyId?: number;
  projectileId?: number;
}

export interface BrawlHudSnapshot {
  active: boolean;
  trigger: BrawlTriggerKind;
  timeRemaining: number;
  playerHp: number;
  playerMaxHp: number;
  playerWeapon: BrawlWeaponKind;
  playerWeaponLabel: string;
  playerWeaponUses: number;
  isBlocking: boolean;
  isDucking: boolean;
  counterReadyTimer: number;
  activePrompt: BrawlCounterPrompt | null;
  nearbyPickup: { label: string; kind: Exclude<BrawlWeaponKind, 'fists'> } | null;
  calloutText: string;
  calloutSpeaker: string;
  hurtFlash: number;
  hitConfirmFlash: number;
  enemies: {
    id: number;
    name: string;
    role: BrawlEnemyRole;
    hp: number;
    maxHp: number;
    blinded: boolean;
    knockedDown: boolean;
    windingUp: boolean;
  }[];
  finished: boolean;
  result: BrawlResultSummary | null;
}

export interface BrawlSessionState {
  trigger: BrawlTriggerKind;
  vibe: BarVibe;
  elapsed: number;
  maxDuration: number;
  introTimer: number;
  finished: boolean;
  finishHoldTimer: number;
  result: BrawlResultSummary | null;

  // Player state
  playerHp: number;
  playerMaxHp: number;
  playerWeapon: BrawlWeaponKind;
  playerWeaponUses: number;
  playerAttackTimer: number;
  playerAttackDuration: number;
  playerAttackKind: 'jab' | 'hook' | 'heavy' | 'throw' | 'weaponSwing';
  playerAttackHitApplied: boolean;
  playerAttackCombo: number;
  playerAttackCooldown: number;
  isBlocking: boolean;
  blockRaisedTimer: number;
  isDucking: boolean;
  duckRaisedTimer: number;
  counterReadyTimer: number;
  hurtFlash: number;
  hitConfirmFlash: number;
  cameraPunch: number;
  countersLanded: number;
  knockouts: number;

  // Dynamic slow-mo & prompts
  timeScale: number;
  activePrompt: BrawlCounterPrompt | null;

  // Entities
  enemies: BrawlEnemyState[];
  pickups: BrawlPickupItem[];
  projectiles: BrawlProjectile[];
  nextProjId: number;

  // Speech callout banner
  calloutSpeaker: string;
  calloutText: string;
  calloutTimer: number;
}

export const WEAPON_META: Record<
  BrawlWeaponKind,
  { label: string; uses: number; damage: number; reach: number; isThrowable: boolean }
> = {
  fists: { label: 'Bare Fists', uses: 0, damage: 14, reach: 1.58, isThrowable: false },
  cue: { label: 'Pool Cue', uses: 3, damage: 25, reach: 2.25, isThrowable: false },
  stool: { label: 'Bar Stool', uses: 2, damage: 34, reach: 1.98, isThrowable: true },
  bottle: { label: 'Beer Bottle', uses: 1, damage: 28, reach: 1.7, isThrowable: true },
  chalk: { label: 'Chalk Cube', uses: 2, damage: 11, reach: 1.7, isThrowable: true },
};

const OPPONENT_MIDGAME_LINES = [
  'Hey! You bumped that cue ball!',
  'No way that shot was legal — square up!',
  'You hustling MY table?! Put ’em up!',
  'That pocket’s rigged! Step away from the rail!',
  'Nobody runs the table on me like that!',
];

const OPPONENT_ENDGAME_LINES = [
  'Double or nothing — right here, right now!',
  'Lucky rack! Let’s settle this off the felt!',
  'You think you’re walking out with my bragging rights?!',
  'I ain’t shaking hands — put your dukes up!',
];

const PATRON_LINES = [
  'HEY! You just spilled my pint!',
  'My turn on this table, pal — move it!',
  'Hold my mug — I’ve been waiting for a brawl!',
  'Nobody shoots in my corner of the bar!',
];

const PROVOKE_LINES = [
  'Oh, you wanna talk trash?! Let’s go!',
  'Say that one more time! Square up!',
  'Bouncer’s not looking — you asked for it!',
];

const PICKUP_SPAWN_SLOTS: {
  x: number;
  z: number;
  kind: Exclude<BrawlWeaponKind, 'fists'>;
}[] = [
  { x: -2.05, z: -1.45, kind: 'bottle' },
  { x: 2.05, z: -1.45, kind: 'stool' },
  { x: 0.0, z: -1.68, kind: 'cue' },
  { x: -2.15, z: 1.48, kind: 'chalk' },
  { x: 2.1, z: 1.48, kind: 'bottle' },
  { x: 0.0, z: 1.72, kind: 'stool' },
];

function pick<T>(arr: T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Resolves room perimeter bounds & pool-table obstacle avoidance for brawlers
 * so fighters realistically circle around the 9ft pool table without ever touching the balls!
 */
export function resolveBrawlFloorPos(
  x: number,
  z: number,
  radius = 0.28,
): { x: number; z: number } {
  let nx = Math.max(-3.12, Math.min(3.12, x));
  let nz = Math.max(-2.55, Math.min(2.55, z));

  const tableHalfX = 1.48 + radius;
  const tableHalfZ = 0.88 + radius;
  if (Math.abs(nx) < tableHalfX && Math.abs(nz) < tableHalfZ) {
    const penX = tableHalfX - Math.abs(nx);
    const penZ = tableHalfZ - Math.abs(nz);
    if (penX < penZ) {
      nx = Math.sign(nx || 1) * tableHalfX;
    } else {
      nz = Math.sign(nz || 1) * tableHalfZ;
    }
  }
  return { x: nx, z: nz };
}

/**
 * Smart dramatic-moment trigger roll evaluated right after a shot settles.
 * Returns null if no fight happens, or 'midgame' / 'endgame' if a bar brawl erupts!
 */
export function rollBarBrawlTrigger(params: {
  barVibe: BarVibe;
  isGameOver: boolean;
  playerWonMatch: boolean;
  isBreakShot: boolean;
  foul: boolean;
  pocketedCount: number;
  hotStreak: number;
  shotCount: number;
  lastBrawlShotCount: number;
  rng?: () => number;
}): BrawlTriggerKind | null {
  const {
    barVibe,
    isGameOver,
    playerWonMatch,
    isBreakShot,
    foul,
    pocketedCount,
    hotStreak,
    shotCount,
    lastBrawlShotCount,
    rng = Math.random,
  } = params;

  if (barVibe === 'chill') return null;

  // End-of-game sore-loser showdown (rare surprise!)
  if (isGameOver) {
    if (!playerWonMatch) {
      const chance = barVibe === 'rowdy' ? 0.12 : 0.04;
      return rng() < chance ? 'endgame' : null;
    }
    const chance = barVibe === 'rowdy' ? 0.35 : 0.16;
    return rng() < chance ? 'endgame' : null;
  }

  // Mid-game: never interrupt opening shots, and enforce a generous cooldown so fights stay genuinely rare!
  const minShot = barVibe === 'rowdy' ? 3 : 4;
  if (isBreakShot || shotCount < minShot) return null;
  const minCooldown = barVibe === 'rowdy' ? 6 : 12;
  if (lastBrawlShotCount > 0 && shotCount - lastBrawlShotCount < minCooldown) {
    return null;
  }

  let chance = barVibe === 'rowdy' ? 0.045 : 0.012;
  if (foul) chance += barVibe === 'rowdy' ? 0.055 : 0.022;
  if (hotStreak >= (barVibe === 'rowdy' ? 2 : 3)) {
    chance += barVibe === 'rowdy' ? 0.06 : 0.025;
  }
  if (pocketedCount >= 2) chance += barVibe === 'rowdy' ? 0.05 : 0.02;

  const cap = barVibe === 'rowdy' ? 0.18 : 0.065;
  return rng() < Math.min(cap, chance) ? 'midgame' : null;
}

/**
 * Spawns a full 3D Bar Brawl encounter positioned directly across from the player's standing spot!
 */
export function createBrawlSession(params: {
  trigger: BrawlTriggerKind;
  vibe: BarVibe;
  opponentName: string;
  playerX: number;
  playerZ: number;
  rng?: () => number;
}): BrawlSessionState {
  const { trigger, vibe, opponentName, playerX, playerZ, rng = Math.random } = params;

  // Decide challenger roster:
  // - End-of-game: always your Opponent (with possible Rowdy Patron jumping in on Rowdy Night!)
  // - Mid-game / Provoke: mix of Opponent 1v1, Rowdy Patron 1v1, or 2-on-1 bar chaos!
  const roll = rng();
  let spawnOpponent = true;
  let spawnPatron = false;

  if (trigger === 'endgame') {
    spawnOpponent = true;
    spawnPatron = vibe === 'rowdy' && roll < 0.4;
  } else if (vibe === 'rowdy') {
    if (roll < 0.42) {
      spawnOpponent = true;
      spawnPatron = true;
    } else if (roll < 0.72) {
      spawnOpponent = true;
    } else {
      spawnOpponent = false;
      spawnPatron = true;
    }
  } else {
    if (roll < 0.55) {
      spawnOpponent = true;
    } else if (roll < 0.85) {
      spawnOpponent = false;
      spawnPatron = true;
    } else {
      spawnOpponent = true;
      spawnPatron = true;
    }
  }

  // Place challengers on a visible, reachable arc ~2.0m ahead of the player around the table
  const sideAngle = Math.atan2(playerZ, playerX);
  const enemies: BrawlEnemyState[] = [];

  const spawnAtOffset = (
    id: number,
    name: string,
    role: BrawlEnemyRole,
    angOffset: number,
    hp: number,
  ) => {
    const a = sideAngle + angOffset;
    const rawX = Math.cos(a) * 2.55;
    const rawZ = Math.sin(a) * 2.12;
    const pos = resolveBrawlFloorPos(rawX, rawZ, 0.3);
    const yaw = Math.atan2(playerX - pos.x, playerZ - pos.z);
    enemies.push({
      id,
      name,
      role,
      x: pos.x,
      z: pos.z,
      yaw,
      hp,
      maxHp: hp,
      action: 'intro',
      actionTimer: 0.9,
      actionDuration: 0.9,
      attackKind: 'jab',
      attackHasHit: false,
      counterWindowOpen: false,
      blindedTimer: 0,
      hitFlash: 0,
      strafeSign: id % 2 === 0 ? 1 : -1,
      animPhase: rng() * Math.PI * 2,
      attackCooldown: 0.7 + id * 0.45,
    });
  };

  if (spawnOpponent && spawnPatron) {
    spawnAtOffset(1, opponentName || 'Bar Hustler', 'opponent', 0.82, 75);
    spawnAtOffset(2, 'Rowdy Patron', 'patron', -0.82, 65);
  } else if (spawnOpponent) {
    spawnAtOffset(1, opponentName || 'Bar Hustler', 'opponent', 0.72, 95);
  } else {
    spawnAtOffset(1, 'Rowdy Patron', 'patron', -0.72, 90);
  }

  const lead = enemies[0];
  const calloutText =
    trigger === 'provoke'
      ? pick(PROVOKE_LINES, rng)
      : trigger === 'endgame'
      ? pick(OPPONENT_ENDGAME_LINES, rng)
      : lead.role === 'patron'
      ? pick(PATRON_LINES, rng)
      : pick(OPPONENT_MIDGAME_LINES, rng);

  const pickups: BrawlPickupItem[] = PICKUP_SPAWN_SLOTS.map((slot, idx) => ({
    id: idx + 1,
    kind: slot.kind,
    label: WEAPON_META[slot.kind].label,
    x: slot.x,
    z: slot.z,
    uses: WEAPON_META[slot.kind].uses,
    taken: false,
    respawnTimer: 0,
  }));

  return {
    trigger,
    vibe,
    elapsed: 0,
    maxDuration: 28,
    introTimer: 0.85,
    finished: false,
    finishHoldTimer: 0,
    result: null,

    playerHp: 100,
    playerMaxHp: 100,
    playerWeapon: 'fists',
    playerWeaponUses: 0,
    playerAttackTimer: 0,
    playerAttackDuration: 0.28,
    playerAttackKind: 'jab',
    playerAttackHitApplied: false,
    playerAttackCombo: 0,
    playerAttackCooldown: 0,
    isBlocking: false,
    blockRaisedTimer: 0,
    isDucking: false,
    duckRaisedTimer: 0,
    counterReadyTimer: 0,
    hurtFlash: 0,
    hitConfirmFlash: 0,
    cameraPunch: 0,
    countersLanded: 0,
    knockouts: 0,

    timeScale: 1,
    activePrompt: null,

    enemies,
    pickups,
    projectiles: [],
    nextProjId: 1,

    calloutSpeaker: lead.name,
    calloutText,
    calloutTimer: 3.1,
  };
}

export function findNearestPickup(
  brawl: BrawlSessionState,
  playerX: number,
  playerZ: number,
  maxDist = 1.42,
): BrawlPickupItem | null {
  let best: BrawlPickupItem | null = null;
  let bestD = maxDist;
  for (const p of brawl.pickups) {
    if (p.taken) continue;
    const d = Math.hypot(p.x - playerX, p.z - playerZ);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

export function grabNearbyBrawlWeapon(
  brawl: BrawlSessionState,
  playerX: number,
  playerZ: number,
): BrawlEvent | null {
  if (brawl.finished) return null;
  const near = findNearestPickup(brawl, playerX, playerZ);
  if (!near) return null;

  near.taken = true;
  near.respawnTimer = 8.5;
  brawl.playerWeapon = near.kind;
  brawl.playerWeaponUses = near.uses;
  brawl.calloutSpeaker = 'WEAPON GRABBED';
  brawl.calloutText =
    near.kind === 'bottle'
      ? 'Beer Bottle! Left-Click to hurl it!'
      : near.kind === 'chalk'
      ? 'Chalk Cube! Left-Click to blind your rival!'
      : near.kind === 'stool'
      ? 'Bar Stool! Left-Click to smash, Space to throw!'
      : 'Pool Cue! Long reach — snaps after 3 heavy hits!';
  brawl.calloutTimer = 2.0;
  return { type: 'pickup', x: near.x, y: 0.95, z: near.z };
}

export function triggerPlayerBrawlAction(params: {
  brawl: BrawlSessionState;
  action: 'primary' | 'heavy';
  playerX: number;
  playerY: number;
  playerZ: number;
  lookDirX: number;
  lookDirY: number;
  lookDirZ: number;
}): BrawlEvent[] {
  const { brawl, action, playerX, playerY, playerZ, lookDirX, lookDirY, lookDirZ } = params;
  const events: BrawlEvent[] = [];
  if (brawl.finished || brawl.introTimer > 0.25 || brawl.playerAttackCooldown > 0) {
    return events;
  }

  const weapon = brawl.playerWeapon;

  // Throw projectiles: bottle, chalk (on primary OR heavy), or stool (on heavy Space!)
  if (
    weapon === 'bottle' ||
    weapon === 'chalk' ||
    (weapon === 'stool' && action === 'heavy')
  ) {
    const speed = weapon === 'chalk' ? 10.6 : weapon === 'bottle' ? 8.8 : 7.2;
    brawl.projectiles.push({
      id: brawl.nextProjId++,
      kind: weapon,
      fromPlayer: true,
      x: playerX + lookDirX * 0.45,
      y: playerY - 0.14,
      z: playerZ + lookDirZ * 0.45,
      vx: lookDirX * speed,
      vy: Math.max(-0.2, lookDirY * speed + 1.35),
      vz: lookDirZ * speed,
      rotX: 0,
      rotZ: 0,
      life: 2.0,
    });

    brawl.playerAttackKind = 'throw';
    brawl.playerAttackDuration = 0.26;
    brawl.playerAttackTimer = 0.26;
    brawl.playerAttackHitApplied = true;
    brawl.playerAttackCooldown = 0.3;

    brawl.playerWeaponUses -= 1;
    if (brawl.playerWeaponUses <= 0) {
      brawl.playerWeapon = 'fists';
      brawl.playerWeaponUses = 0;
    }

    events.push({ type: 'whoosh' });
    return events;
  }

  // Melee attack (bare fists, pool cue, or bar stool smash)
  if (weapon === 'cue' || weapon === 'stool') {
    brawl.playerAttackKind = 'weaponSwing';
    brawl.playerAttackDuration = weapon === 'stool' ? 0.38 : 0.31;
    brawl.playerAttackTimer = brawl.playerAttackDuration;
    brawl.playerAttackHitApplied = false;
    brawl.playerAttackCooldown = weapon === 'stool' ? 0.42 : 0.34;
    events.push({ type: 'whoosh' });
    return events;
  }

  // Bare Fists: Jab / Hook / Heavy Haymaker
  if (action === 'heavy') {
    brawl.playerAttackKind = 'heavy';
    brawl.playerAttackDuration = 0.36;
    brawl.playerAttackTimer = 0.36;
    brawl.playerAttackHitApplied = false;
    brawl.playerAttackCooldown = 0.42;
  } else {
    brawl.playerAttackCombo = (brawl.playerAttackCombo + 1) % 2;
    brawl.playerAttackKind = brawl.playerAttackCombo === 0 ? 'jab' : 'hook';
    brawl.playerAttackDuration = 0.22;
    brawl.playerAttackTimer = 0.22;
    brawl.playerAttackHitApplied = false;
    brawl.playerAttackCooldown = 0.24;
  }
  events.push({ type: 'whoosh' });
  return events;
}

function finalizeBrawl(
  brawl: BrawlSessionState,
  won: boolean,
  bouncerTimeout: boolean,
): BrawlEvent {
  brawl.finished = true;
  brawl.finishHoldTimer = 2.35;
  brawl.activePrompt = null;
  brawl.timeScale = 1;

  let headline: string;
  let subtext: string;

  if (won) {
    headline =
      brawl.trigger === 'endgame'
        ? 'KNOCKOUT! BAR CHAMPION!'
        : bouncerTimeout
        ? 'BOUNCER CALLED IT — YOU WIN!'
        : 'KNOCKOUT! TABLE IS YOURS!';
    subtext =
      brawl.trigger === 'endgame'
        ? 'Won the rack AND handled the sore loser!'
        : 'Rival tossed back to the bar · You earn Ball-in-Hand!';
  } else {
    headline =
      bouncerTimeout
        ? 'BOUNCER BROKE IT UP!'
        : brawl.trigger === 'endgame'
        ? 'KNOCKED OUT AFTER THE RACK!'
        : 'CLIPPED! BOUNCER STEPPED IN!';
    subtext =
      brawl.trigger === 'endgame'
        ? 'You kept your pool win… just lost the bar fight!'
        : 'Shake off the stars · Opponent gets Ball-in-Hand!';
  }

  brawl.result = {
    won,
    trigger: brawl.trigger,
    headline,
    subtext,
    knockouts: brawl.knockouts,
    counters: brawl.countersLanded,
  };
  brawl.calloutSpeaker = 'BOUNCER';
  brawl.calloutText = won
    ? 'Alright, alright — break it up! Back to the pool table!'
    : 'Hey! Take it easy! Everybody back on the felt!';
  brawl.calloutTimer = 2.6;

  return { type: 'bouncerEnd' };
}

/**
 * Advances the entire 3D Bar Brawl simulation for one frame.
 * Zero pool-ball mutation — all pool balls stay completely untouched on the felt!
 */
export function stepBrawlSimulation(params: {
  brawl: BrawlSessionState;
  rawDt: number;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerYaw: number;
  blocking: boolean;
  ducking: boolean;
  rng?: () => number;
}): { events: BrawlEvent[]; readyToExit: boolean } {
  const {
    brawl,
    rawDt,
    playerX,
    playerY,
    playerZ,
    playerYaw,
    blocking,
    ducking,
    rng = Math.random,
  } = params;

  const events: BrawlEvent[] = [];

  // Visual decay runs in real time
  brawl.hurtFlash = Math.max(0, brawl.hurtFlash - rawDt * 2.8);
  brawl.hitConfirmFlash = Math.max(0, brawl.hitConfirmFlash - rawDt * 4.2);
  brawl.cameraPunch = Math.max(0, brawl.cameraPunch - rawDt * 5.0);
  if (brawl.calloutTimer > 0) {
    brawl.calloutTimer = Math.max(0, brawl.calloutTimer - rawDt);
  }

  // Post-KO celebration hold before seamlessly resuming pool!
  if (brawl.finished) {
    brawl.finishHoldTimer = Math.max(0, brawl.finishHoldTimer - rawDt);
    for (const e of brawl.enemies) {
      e.animPhase += rawDt * 4.2;
      e.hitFlash = Math.max(0, e.hitFlash - rawDt * 3);
    }
    return { events, readyToExit: brawl.finishHoldTimer <= 0 };
  }

  // Track fresh block / duck press edges for crisp split-second Parry & Duck Counters!
  if (blocking && !brawl.isBlocking) {
    brawl.blockRaisedTimer = 0.36;
  } else {
    brawl.blockRaisedTimer = Math.max(0, brawl.blockRaisedTimer - rawDt);
  }
  brawl.isBlocking = blocking;

  if (ducking && !brawl.isDucking) {
    brawl.duckRaisedTimer = 0.42;
  } else {
    brawl.duckRaisedTimer = Math.max(0, brawl.duckRaisedTimer - rawDt);
  }
  brawl.isDucking = ducking;

  // Dynamic slow-motion beat during active counter windows
  const targetTimeScale = brawl.activePrompt !== null ? 0.56 : 1.0;
  brawl.timeScale += (targetTimeScale - brawl.timeScale) * Math.min(1, rawDt * 12);
  const dt = rawDt * brawl.timeScale;

  brawl.elapsed += rawDt;
  if (brawl.introTimer > 0) {
    brawl.introTimer = Math.max(0, brawl.introTimer - rawDt);
  }
  brawl.playerAttackCooldown = Math.max(0, brawl.playerAttackCooldown - rawDt);
  brawl.counterReadyTimer = Math.max(0, brawl.counterReadyTimer - rawDt);

  // Respawn bar pickups so weapons keep the bar fight lively!
  for (const p of brawl.pickups) {
    if (p.taken) {
      p.respawnTimer -= rawDt;
      if (p.respawnTimer <= 0) {
        p.taken = false;
        p.uses = WEAPON_META[p.kind].uses;
      }
    }
  }

  // Player look horizontal forward vector (matching scene3d walkYaw convention)
  const fwdX = -Math.sin(playerYaw);
  const fwdZ = -Math.cos(playerYaw);

  // 1. Resolve Player Melee Swing Hit Window
  if (brawl.playerAttackTimer > 0) {
    brawl.playerAttackTimer = Math.max(0, brawl.playerAttackTimer - rawDt);
    const progress = 1 - brawl.playerAttackTimer / Math.max(0.01, brawl.playerAttackDuration);

    if (!brawl.playerAttackHitApplied && progress >= 0.42) {
      brawl.playerAttackHitApplied = true;
      const weapon = brawl.playerWeapon;
      const meta = WEAPON_META[weapon];
      const reach =
        brawl.playerAttackKind === 'heavy' ? meta.reach + 0.16 : meta.reach;
      const isCounter = brawl.counterReadyTimer > 0;
      const baseDmg =
        brawl.playerAttackKind === 'weaponSwing'
          ? meta.damage
          : brawl.playerAttackKind === 'heavy'
          ? 23
          : brawl.playerAttackKind === 'hook'
          ? 16
          : 12;
      const dmg = Math.round(baseDmg * (isCounter ? 1.85 : 1.0));

      let hitAny = false;
      for (const e of brawl.enemies) {
        if (e.action === 'knockedDown') continue;
        const dx = e.x - playerX;
        const dz = e.z - playerZ;
        const dist = Math.hypot(dx, dz);
        if (dist > reach || dist < 0.01) continue;

        const dot = (dx / dist) * fwdX + (dz / dist) * fwdZ;
        const minDot = weapon === 'cue' || weapon === 'stool' ? 0.35 : 0.48;
        if (dot < minDot) continue;

        hitAny = true;
        e.hp = Math.max(0, e.hp - dmg);
        e.hitFlash = 1;

        // Knockback cleanly around the pool table (never onto the felt!)
        const kb =
          (isCounter ? 0.68 : weapon === 'stool' ? 0.62 : weapon === 'cue' ? 0.44 : brawl.playerAttackKind === 'heavy' ? 0.48 : 0.24);
        const pushed = resolveBrawlFloorPos(
          e.x + (dx / dist) * kb,
          e.z + (dz / dist) * kb,
          0.3,
        );
        e.x = pushed.x;
        e.z = pushed.z;

        if (e.hp <= 0) {
          e.action = 'knockedDown';
          e.actionTimer = 99;
          e.counterWindowOpen = false;
          brawl.knockouts += 1;
          events.push({ type: 'ko', x: e.x, y: 1.35, z: e.z, color: 0xfacc15, intensity: 1 });
        } else if (isCounter || weapon === 'stool' || brawl.playerAttackKind === 'heavy') {
          e.action = 'stunned';
          e.actionTimer = isCounter ? 1.35 : weapon === 'stool' ? 1.1 : 0.7;
          e.actionDuration = e.actionTimer;
          e.counterWindowOpen = false;
        }

        if (isCounter) {
          events.push({
            type: 'counterHit',
            x: e.x,
            y: 1.42,
            z: e.z,
            color: 0xfacc15,
            intensity: 1,
          });
        } else if (weapon === 'cue' || weapon === 'stool') {
          events.push({
            type: 'woodSnap',
            x: e.x,
            y: 1.38,
            z: e.z,
            color: 0xf59e0b,
            intensity: 0.9,
          });
        } else {
          events.push({
            type: brawl.playerAttackKind === 'heavy' ? 'heavy' : 'punch',
            x: e.x,
            y: 1.4,
            z: e.z,
            color: 0xfb923c,
            intensity: brawl.playerAttackKind === 'heavy' ? 0.95 : 0.65,
          });
        }
      }

      if (hitAny) {
        brawl.hitConfirmFlash = 1;
        brawl.cameraPunch = isCounter ? 1 : 0.5;
        if (isCounter) {
          brawl.counterReadyTimer = 0;
          brawl.calloutSpeaker = 'MEGA COUNTER!';
          brawl.calloutText = 'BOOM! Right on the chin!';
          brawl.calloutTimer = 1.4;
        }
        if (weapon === 'cue' || weapon === 'stool') {
          brawl.playerWeaponUses -= 1;
          if (brawl.playerWeaponUses <= 0) {
            brawl.calloutSpeaker = weapon === 'cue' ? 'CUE SNAPPED!' : 'STOOL SMASHED!';
            brawl.calloutText =
              weapon === 'cue'
                ? 'Snapped the cue in half — grab another weapon!'
                : 'Bar stool splintered! Back to fists!';
            brawl.calloutTimer = 1.7;
            brawl.playerWeapon = 'fists';
            brawl.playerWeaponUses = 0;
          }
        }
      }
    }
  }

  // 2. Step Enemies & Evaluate Split-Second Counter Prompts
  let nextPrompt: BrawlCounterPrompt | null = null;
  let aliveCount = 0;

  for (const e of brawl.enemies) {
    e.hitFlash = Math.max(0, e.hitFlash - rawDt * 3.8);
    e.animPhase += dt * (e.action === 'approach' ? 8.5 : 4.2);

    if (e.action === 'knockedDown') {
      continue;
    }
    aliveCount += 1;

    if (e.blindedTimer > 0) {
      e.blindedTimer = Math.max(0, e.blindedTimer - dt);
    }

    const dx = playerX - e.x;
    const dz = playerZ - e.z;
    const dist = Math.hypot(dx, dz);
    const targetYaw = Math.atan2(dx, dz);
    const yawDiff = normalizeAngle(targetYaw - e.yaw);
    e.yaw = normalizeAngle(e.yaw + yawDiff * Math.min(1, dt * 8.5));

    e.attackCooldown = Math.max(0, e.attackCooldown - dt);

    if (e.action === 'intro') {
      e.actionTimer -= rawDt;
      if (e.actionTimer <= 0) {
        e.action = 'approach';
      }
      continue;
    }

    if (e.action === 'stunned' || e.action === 'recover') {
      e.actionTimer -= dt;
      if (e.actionTimer <= 0) {
        e.action = 'approach';
      }
      continue;
    }

    if (e.action === 'approach') {
      const desiredRange = e.role === 'patron' ? 1.38 : 1.25;
      const moveSpeed = e.blindedTimer > 0 ? 0.45 : e.role === 'opponent' ? 1.78 : 1.55;

      // Navigate smoothly around the pool table instead of getting stuck across the center
      let moveX = dx / Math.max(0.01, dist);
      let moveZ = dz / Math.max(0.01, dist);

      // Check if direct line crosses the pool table rectangle -> steer cleanly around the corner!
      const midX = (e.x + playerX) * 0.5;
      const midZ = (e.z + playerZ) * 0.5;
      if (Math.abs(midX) < 1.52 && Math.abs(midZ) < 0.92 && dist > 1.45) {
        const tangentX = -moveZ * e.strafeSign;
        const tangentZ = moveX * e.strafeSign;
        moveX = moveX * 0.35 + tangentX * 0.95;
        moveZ = moveZ * 0.35 + tangentZ * 0.95;
      } else if (dist < desiredRange + 0.35) {
        // Subtle boxing circle footwork
        const tangentX = -moveZ * e.strafeSign;
        const tangentZ = moveX * e.strafeSign;
        moveX = moveX * 0.25 + tangentX * 0.72;
        moveZ = moveZ * 0.25 + tangentZ * 0.72;
      }

      const mLen = Math.hypot(moveX, moveZ) || 1;
      const nextPos = resolveBrawlFloorPos(
        e.x + (moveX / mLen) * moveSpeed * dt,
        e.z + (moveZ / mLen) * moveSpeed * dt,
        0.3,
      );
      e.x = nextPos.x;
      e.z = nextPos.z;

      // Choose attack when ready & not blinded
      if (e.attackCooldown <= 0 && e.blindedTimer <= 0) {
        if (dist <= 1.62) {
          const isHaymaker = rng() < 0.48;
          e.attackKind = isHaymaker ? 'haymaker' : 'jab';
          e.action = 'windup';
          e.actionDuration = isHaymaker ? 0.68 : 0.42;
          e.actionTimer = e.actionDuration;
          e.attackHasHit = false;
          e.counterWindowOpen = isHaymaker;
        } else if (dist >= 2.25 && dist <= 4.6 && rng() < (e.role === 'patron' ? 0.045 : 0.02)) {
          // Rowdy enemy grabs a bottle and winds up to chuck it!
          e.attackKind = 'bottleThrow';
          e.action = 'windup';
          e.actionDuration = 0.62;
          e.actionTimer = 0.62;
          e.attackHasHit = false;
          e.counterWindowOpen = false;
          brawl.calloutSpeaker = e.name;
          brawl.calloutText = 'HEADS UP! Catch this!';
          brawl.calloutTimer = 1.4;
        }
      }
      continue;
    }

    if (e.action === 'windup') {
      e.actionTimer -= dt;

      // Trigger crisp split-second Counter Prompt during heavy haymaker windup!
      if (e.attackKind === 'haymaker' && e.actionTimer < 0.46 && dist < 2.15) {
        const promptAction = e.role === 'patron' ? 'duck' : 'parry';
        nextPrompt = {
          action: promptAction,
          label: promptAction === 'duck' ? '[C] DUCK!' : '[RIGHT-CLICK] PARRY!',
          timeLeft: Math.max(0.05, e.actionTimer),
          enemyId: e.id,
        };

        // Check if player nailed the timing!
        const nailedParry = promptAction === 'parry' && brawl.blockRaisedTimer > 0;
        const nailedDuck = promptAction === 'duck' && (brawl.duckRaisedTimer > 0 || brawl.isDucking);

        if (nailedParry || nailedDuck) {
          e.action = 'stunned';
          e.actionTimer = 1.55;
          e.actionDuration = 1.55;
          e.counterWindowOpen = false;
          e.attackCooldown = 1.6;
          brawl.counterReadyTimer = 1.5;
          brawl.countersLanded += 1;
          brawl.calloutSpeaker = nailedParry ? 'PERFECT PARRY!' : 'SLICK WEAVE!';
          brawl.calloutText = 'COUNTER READY — Left-Click to smash!';
          brawl.calloutTimer = 1.5;
          nextPrompt = null;
          events.push({
            type: nailedParry ? 'parry' : 'duck',
            x: e.x,
            y: 1.4,
            z: e.z,
            color: 0x38bdf8,
            intensity: 1,
          });
          continue;
        }
      }

      if (e.actionTimer <= 0) {
        e.action = 'attack';
        e.actionDuration = 0.24;
        e.actionTimer = 0.24;
        e.attackHasHit = false;
        events.push({ type: 'whoosh' });

        if (e.attackKind === 'bottleThrow') {
          const aimDist = Math.max(0.5, Math.hypot(playerX - e.x, playerZ - e.z));
          const spd = 6.8;
          brawl.projectiles.push({
            id: brawl.nextProjId++,
            kind: 'bottle',
            fromPlayer: false,
            x: e.x + ((playerX - e.x) / aimDist) * 0.42,
            y: 1.48,
            z: e.z + ((playerZ - e.z) / aimDist) * 0.42,
            vx: ((playerX - e.x) / aimDist) * spd,
            vy: 0.72,
            vz: ((playerZ - e.z) / aimDist) * spd,
            rotX: 0,
            rotZ: 0,
            life: 2.2,
          });
          e.attackHasHit = true;
        }
      }
      continue;
    }

    if (e.action === 'attack') {
      e.actionTimer -= dt;
      if (!e.attackHasHit && e.actionTimer <= 0.14) {
        e.attackHasHit = true;
        if (dist <= 1.68) {
          // Ducking dodges high haymakers cleanly!
          if (e.attackKind === 'haymaker' && brawl.isDucking) {
            brawl.counterReadyTimer = 1.3;
            brawl.countersLanded += 1;
            brawl.calloutSpeaker = 'NICE DUCK!';
            brawl.calloutText = 'Right over your head — COUNTER NOW!';
            brawl.calloutTimer = 1.3;
            events.push({ type: 'duck' });
          } else if (brawl.isBlocking) {
            const chip = e.attackKind === 'haymaker' ? 5 : 3;
            brawl.playerHp = Math.max(0, brawl.playerHp - chip);
            brawl.cameraPunch = 0.35;
            events.push({ type: 'block' });
          } else {
            const rawDmg = e.attackKind === 'haymaker' ? 18 : 10;
            brawl.playerHp = Math.max(0, brawl.playerHp - rawDmg);
            brawl.hurtFlash = 1;
            brawl.cameraPunch = e.attackKind === 'haymaker' ? 1.0 : 0.6;
            events.push({ type: e.attackKind === 'haymaker' ? 'heavy' : 'punch' });
          }
        }
      }
      if (e.actionTimer <= 0) {
        e.action = 'recover';
        e.actionDuration = e.attackKind === 'haymaker' ? 0.75 : 0.48;
        e.actionTimer = e.actionDuration;
        e.attackCooldown = 0.85 + rng() * 0.65;
        e.strafeSign *= rng() < 0.45 ? -1 : 1;
      }
    }
  }

  // Keep multiple enemies from overlapping each other
  if (brawl.enemies.length >= 2) {
    for (let i = 0; i < brawl.enemies.length; i += 1) {
      for (let j = i + 1; j < brawl.enemies.length; j += 1) {
        const a = brawl.enemies[i];
        const b = brawl.enemies[j];
        if (a.action === 'knockedDown' || b.action === 'knockedDown') continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.001 && d < 0.78) {
          const push = (0.78 - d) * 0.5;
          const pa = resolveBrawlFloorPos(a.x - (dx / d) * push, a.z - (dz / d) * push, 0.3);
          const pb = resolveBrawlFloorPos(b.x + (dx / d) * push, b.z + (dz / d) * push, 0.3);
          a.x = pa.x;
          a.z = pa.z;
          b.x = pb.x;
          b.z = pb.z;
        }
      }
    }
  }

  // 3. Step Flying Bar Projectiles (Bottles, Chalk Cubes, Thrown Bar Stools!)
  for (let i = brawl.projectiles.length - 1; i >= 0; i -= 1) {
    const p = brawl.projectiles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vy -= 5.8 * dt;
    p.rotX += dt * 11;
    p.rotZ += dt * 7;

    let hitDone = false;

    if (p.fromPlayer) {
      for (const e of brawl.enemies) {
        if (e.action === 'knockedDown') continue;
        const dHoriz = Math.hypot(p.x - e.x, p.z - e.z);
        if (dHoriz < 0.52 && p.y > 0.45 && p.y < 2.05) {
          const meta = WEAPON_META[p.kind];
          e.hp = Math.max(0, e.hp - meta.damage);
          e.hitFlash = 1;
          brawl.hitConfirmFlash = 1;

          if (p.kind === 'chalk') {
            e.blindedTimer = 2.5;
            e.action = 'stunned';
            e.actionTimer = 1.65;
            e.actionDuration = 1.65;
            brawl.calloutSpeaker = 'CHALK CLOUD!';
            brawl.calloutText = `${e.name} is blinded by blue chalk!`;
            brawl.calloutTimer = 1.6;
            events.push({ type: 'chalkPoof', x: p.x, y: p.y, z: p.z, color: 0x38bdf8, intensity: 1 });
          } else if (p.kind === 'bottle') {
            e.action = 'stunned';
            e.actionTimer = 1.1;
            e.actionDuration = 1.1;
            events.push({ type: 'glassShatter', x: p.x, y: p.y, z: p.z, color: 0xfbbf24, intensity: 1 });
          } else {
            e.action = 'stunned';
            e.actionTimer = 1.45;
            e.actionDuration = 1.45;
            events.push({ type: 'woodSnap', x: p.x, y: p.y, z: p.z, color: 0xf59e0b, intensity: 1 });
          }

          if (e.hp <= 0) {
            e.action = 'knockedDown';
            e.actionTimer = 99;
            brawl.knockouts += 1;
            events.push({ type: 'ko', x: e.x, y: 1.35, z: e.z, color: 0xfacc15, intensity: 1 });
          }
          hitDone = true;
          break;
        }
      }
    } else {
      // Incoming enemy beer bottle -> triggers [C] DUCK! prompt as it approaches!
      const dPlayer = Math.hypot(p.x - playerX, p.z - playerZ);
      if (dPlayer < 2.6 && dPlayer > 0.55) {
        nextPrompt = {
          action: 'duck',
          label: '[C] DUCK BOTTLE!',
          timeLeft: Math.max(0.08, dPlayer / 6.8),
          projectileId: p.id,
        };
      }
      if (dPlayer < 0.48 && p.y > 0.35 && p.y <= playerY + 0.55) {
        if (brawl.isDucking) {
          // Whizzed cleanly over your head!
          brawl.counterReadyTimer = 1.3;
          brawl.countersLanded += 1;
          brawl.calloutSpeaker = 'DODGED BOTTLE!';
          brawl.calloutText = 'Smashed behind you — COUNTER READY!';
          brawl.calloutTimer = 1.3;
          events.push({ type: 'duck' });
          events.push({ type: 'glassShatter', x: p.x, y: p.y, z: p.z, color: 0xfbbf24, intensity: 0.75 });
        } else if (brawl.isBlocking) {
          brawl.playerHp = Math.max(0, brawl.playerHp - 5);
          brawl.cameraPunch = 0.45;
          events.push({ type: 'block' });
          events.push({ type: 'glassShatter', x: p.x, y: p.y, z: p.z, color: 0xfbbf24, intensity: 0.85 });
        } else {
          brawl.playerHp = Math.max(0, brawl.playerHp - 16);
          brawl.hurtFlash = 1;
          brawl.cameraPunch = 0.9;
          events.push({ type: 'glassShatter', x: p.x, y: p.y, z: p.z, color: 0xfbbf24, intensity: 1 });
        }
        hitDone = true;
      }
    }

    // Wall or floor shatter
    if (!hitDone && (p.life <= 0 || p.y <= 0.08 || Math.abs(p.x) > 3.6 || Math.abs(p.z) > 3.0)) {
      if (p.kind === 'bottle') {
        events.push({ type: 'glassShatter', x: p.x, y: Math.max(0.15, p.y), z: p.z, color: 0xfbbf24, intensity: 0.65 });
      } else if (p.kind === 'chalk') {
        events.push({ type: 'chalkPoof', x: p.x, y: Math.max(0.15, p.y), z: p.z, color: 0x38bdf8, intensity: 0.6 });
      } else {
        events.push({ type: 'woodSnap', x: p.x, y: Math.max(0.15, p.y), z: p.z, color: 0xf59e0b, intensity: 0.7 });
      }
      hitDone = true;
    }

    if (hitDone) {
      brawl.projectiles.splice(i, 1);
    }
  }

  brawl.activePrompt = nextPrompt;

  // 4. Check Win / Loss / Bouncer Timeout Conditions
  if (aliveCount === 0) {
    events.push(finalizeBrawl(brawl, true, false));
  } else if (brawl.playerHp <= 0) {
    events.push(finalizeBrawl(brawl, false, false));
  } else if (brawl.elapsed >= brawl.maxDuration) {
    const enemyHpRatio =
      brawl.enemies.reduce((sum, e) => sum + e.hp, 0) /
      Math.max(1, brawl.enemies.reduce((sum, e) => sum + e.maxHp, 0));
    const playerRatio = brawl.playerHp / brawl.playerMaxHp;
    events.push(finalizeBrawl(brawl, playerRatio >= enemyHpRatio, true));
  }

  return { events, readyToExit: false };
}

export function buildBrawlHudSnapshot(
  brawl: BrawlSessionState,
  playerX: number,
  playerZ: number,
): BrawlHudSnapshot {
  const near = findNearestPickup(brawl, playerX, playerZ);
  return {
    active: true,
    trigger: brawl.trigger,
    timeRemaining: Math.max(0, Math.ceil(brawl.maxDuration - brawl.elapsed)),
    playerHp: Math.ceil(brawl.playerHp),
    playerMaxHp: brawl.playerMaxHp,
    playerWeapon: brawl.playerWeapon,
    playerWeaponLabel: WEAPON_META[brawl.playerWeapon].label,
    playerWeaponUses: brawl.playerWeaponUses,
    isBlocking: brawl.isBlocking,
    isDucking: brawl.isDucking,
    counterReadyTimer: brawl.counterReadyTimer,
    activePrompt: brawl.activePrompt,
    nearbyPickup: near ? { label: near.label, kind: near.kind } : null,
    calloutText: brawl.calloutTimer > 0 ? brawl.calloutText : '',
    calloutSpeaker: brawl.calloutTimer > 0 ? brawl.calloutSpeaker : '',
    hurtFlash: brawl.hurtFlash,
    hitConfirmFlash: brawl.hitConfirmFlash,
    enemies: brawl.enemies.map((e) => ({
      id: e.id,
      name: e.name,
      role: e.role,
      hp: Math.ceil(e.hp),
      maxHp: e.maxHp,
      blinded: e.blindedTimer > 0,
      knockedDown: e.action === 'knockedDown',
      windingUp: e.action === 'windup' && e.attackKind === 'haymaker',
    })),
    finished: brawl.finished,
    result: brawl.result,
  };
}
