import { AI_DRIVERS, applyUpgradesToStats, getCarById } from './cars';
import { queryTrackSurface } from './trackBuilder';
import {
  BuiltTrack,
  CarId,
  CarInput,
  DifficultyLevel,
  GameMode,
  GhostFrame,
  GhostRecording,
  Particle,
  RaceHudSnapshot,
  RacerState,
  SkidSegment,
  UpgradeLevels,
} from './types';

export interface RaceConfig {
  track: BuiltTrack;
  mode: GameMode;
  difficulty: DifficultyLevel;
  player1CarId: CarId;
  player2CarId?: CarId;
  upgrades: UpgradeLevels;
  existingGhost?: GhostRecording | null;
}

export interface RaceAudioTelemetry {
  speedRatio: number;
  drifting: boolean;
  driftIntensity: number;
  nitroActive: boolean;
  offroad: boolean;
  countdownTick: number | null; // 3, 2, 1, 0
  collisionImpact: number;
  lapCompleted: boolean;
  raceFinished: boolean;
  boostPadHit: boolean;
}

const DIFFICULTY_SKILL: Record<DifficultyLevel, number> = {
  rookie: 0.83,
  pro: 0.94,
  ace: 1.03,
};

const CAR_COLLISION_RADIUS = 17;

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export class RaceEngine {
  public readonly config: RaceConfig;
  public readonly track: BuiltTrack;
  public racers: RacerState[] = [];
  public particles: Particle[] = [];
  public pendingSkids: SkidSegment[] = [];

  public phase: 'countdown' | 'racing' | 'finished' = 'countdown';
  public countdownTimer = 3.2;
  public lastCountdownInt = 4;
  public raceTime = 0;
  public totalLaps: number;
  private nextFinishOrder = 1;

  // Ghost recording & playback
  public ghostPlayback: GhostRecording | null;
  public newBestGhost: GhostRecording | null = null;
  private activeLapGhostFrames: GhostFrame[] = [];
  private ghostSampleAccum = 0;

  // Per-player last lap delta vs their previous best
  private lastLapDeltas: Record<1 | 2, number | null> = { 1: null, 2: null };

  // Frame-local audio event flags cleared each step
  private audioFlags: RaceAudioTelemetry = {
    speedRatio: 0,
    drifting: false,
    driftIntensity: 0,
    nitroActive: false,
    offroad: false,
    countdownTick: null,
    collisionImpact: 0,
    lapCompleted: false,
    raceFinished: false,
    boostPadHit: false,
  };

  constructor(config: RaceConfig) {
    this.config = config;
    this.track = config.track;
    this.totalLaps = config.mode === 'timetrial' ? 5 : config.track.def.laps;
    this.ghostPlayback = config.existingGhost ?? null;
    this.initGrid();
  }

  private initGrid(): void {
    const { mode, difficulty, player1CarId, player2CarId, upgrades } = this.config;
    const samples = this.track.samples;
    const totalSamples = samples.length;

    const specs: {
      id: string;
      name: string;
      isPlayer: boolean;
      playerSlot: 1 | 2 | null;
      carId: CarId;
      overrideColor?: string;
      overrideAccent?: string;
      overrideNumber?: string;
      aiSkill: number;
      aiAggression: number;
      aiPhaseOffset: number;
    }[] = [];

    if (mode === 'timetrial') {
      specs.push({
        id: 'p1',
        name: 'You',
        isPlayer: true,
        playerSlot: 1,
        carId: player1CarId,
        aiSkill: 1,
        aiAggression: 0,
        aiPhaseOffset: 0,
      });
    } else if (mode === 'versus2p') {
      const baseSkill = DIFFICULTY_SKILL[difficulty];
      // 4 AI + P2 + P1 on the starting grid (6 cars total!)
      for (let i = 0; i < 4; i += 1) {
        const ai = AI_DRIVERS[i];
        specs.push({
          id: `ai-${i}`,
          name: ai.name,
          isPlayer: false,
          playerSlot: null,
          carId: ai.carId,
          overrideColor: ai.color,
          overrideAccent: ai.accent,
          overrideNumber: ai.number,
          aiSkill: baseSkill + (0.04 - i * 0.025),
          aiAggression: 0.4 + (i % 3) * 0.22,
          aiPhaseOffset: i * 1.7,
        });
      }
      specs.push({
        id: 'p2',
        name: 'Player 2',
        isPlayer: true,
        playerSlot: 2,
        carId: player2CarId ?? 'apex',
        aiSkill: 1,
        aiAggression: 0,
        aiPhaseOffset: 0,
      });
      specs.push({
        id: 'p1',
        name: 'Player 1',
        isPlayer: true,
        playerSlot: 1,
        carId: player1CarId,
        aiSkill: 1,
        aiAggression: 0,
        aiPhaseOffset: 0,
      });
    } else {
      // Quick Race / Grand Prix: 5 AI + Player 1 starting P6 (classic arcade climb!)
      const baseSkill = DIFFICULTY_SKILL[difficulty];
      for (let i = 0; i < 5; i += 1) {
        const ai = AI_DRIVERS[i];
        specs.push({
          id: `ai-${i}`,
          name: ai.name,
          isPlayer: false,
          playerSlot: null,
          carId: ai.carId,
          overrideColor: ai.color,
          overrideAccent: ai.accent,
          overrideNumber: ai.number,
          aiSkill: baseSkill + (0.055 - i * 0.026),
          aiAggression: 0.35 + (i % 3) * 0.25,
          aiPhaseOffset: i * 1.4,
        });
      }
      specs.push({
        id: 'p1',
        name: 'You',
        isPlayer: true,
        playerSlot: 1,
        carId: player1CarId,
        aiSkill: 1,
        aiAggression: 0,
        aiPhaseOffset: 0,
      });
    }

    // Place cars in staggered 2x3 motorsport starting grid just behind sample 0
    this.racers = specs.map((spec, idx) => {
      const baseCar = getCarById(spec.carId);
      const carSpec = spec.overrideColor
        ? {
            ...baseCar,
            primaryColor: spec.overrideColor,
            accentColor: spec.overrideAccent ?? baseCar.accentColor,
            number: spec.overrideNumber ?? baseCar.number,
          }
        : baseCar;

      const effectiveStats = spec.isPlayer
        ? applyUpgradesToStats(carSpec.stats, upgrades)
        : applyUpgradesToStats(carSpec.stats, {
            engine: Math.min(2, upgrades.engine),
            tires: Math.min(2, upgrades.tires),
            turbo: Math.min(2, upgrades.turbo),
          });

      const gridRow = Math.floor(idx / 2);
      const gridCol = idx % 2 === 0 ? -1 : 1;
      const samplesBack = 3 + gridRow * 3 + (idx % 2);
      const startSampleIdx = (totalSamples - samplesBack) % totalSamples;
      const s = samples[startSampleIdx];
      const latOffset = specs.length === 1 ? 0 : gridCol * (s.halfWidth * 0.38);

      const x = s.x + s.nx * latOffset;
      const y = s.y + s.ny * latOffset;
      const angle = Math.atan2(s.ty, s.tx);

      return {
        id: spec.id,
        name: spec.name,
        isPlayer: spec.isPlayer,
        playerSlot: spec.playerSlot,
        carSpec,
        effectiveStats,
        x,
        y,
        vx: 0,
        vy: 0,
        angle,
        angularVel: 0,
        steerVisual: 0,
        speed: 0,
        forwardSpeed: 0,
        lateralSpeed: 0,
        surface: 'asphalt',
        drifting: false,
        driftCharge: 0,
        driftExitBoostTimer: 0,
        boostPadTimer: 0,
        nitro: 35, // Start with a splash of nitro ready for Turn 1!
        nitroActive: false,
        braking: false,
        lap: 1,
        maxCheckpointIdx: 0,
        sampleIndex: startSampleIdx,
        progress: -samplesBack / totalSamples,
        totalProgress: 1 - samplesBack / totalSamples,
        lapStartTime: 0,
        lapTimes: [],
        bestLapTime: null,
        finished: false,
        finishTime: null,
        finishOrder: null,
        position: idx + 1,
        aiTargetOffset: latOffset,
        aiSkill: spec.aiSkill,
        aiAggression: spec.aiAggression,
        aiPhaseOffset: spec.aiPhaseOffset,
        wrongWay: false,
        lastSkidLeft: null,
        lastSkidRight: null,
      };
    });
  }

  public step(dt: number, p1Input: CarInput, p2Input?: CarInput): RaceAudioTelemetry {
    this.audioFlags = {
      speedRatio: 0,
      drifting: false,
      driftIntensity: 0,
      nitroActive: false,
      offroad: false,
      countdownTick: null,
      collisionImpact: 0,
      lapCompleted: false,
      raceFinished: false,
      boostPadHit: false,
    };

    if (this.phase === 'countdown') {
      this.countdownTimer -= dt;
      const currentInt = Math.ceil(this.countdownTimer);
      if (currentInt < this.lastCountdownInt && currentInt >= 1 && currentInt <= 3) {
        this.lastCountdownInt = currentInt;
        this.audioFlags.countdownTick = currentInt;
      }
      if (this.countdownTimer <= 0) {
        this.phase = 'racing';
        this.countdownTimer = 0;
        this.audioFlags.countdownTick = 0;
        for (const r of this.racers) {
          r.lapStartTime = 0;
        }
      }
      this.updateParticles(dt);
      return this.audioFlags;
    }

    // Keep advancing raceTime after human finishes so trailing AI racers get
    // accurate later finish times and never tie with already-finished players!
    if (this.phase === 'racing' || this.phase === 'finished') {
      this.raceTime += dt;
    }

    // Update each racer
    for (const racer of this.racers) {
      let input: CarInput;
      if (racer.finished) {
        // Autopilot cool-down cruise after crossing the finish line
        input = this.computeAiInput(racer, 0.55);
      } else if (racer.isPlayer && racer.playerSlot === 1) {
        input = p1Input;
      } else if (racer.isPlayer && racer.playerSlot === 2 && p2Input) {
        input = p2Input;
      } else {
        input = this.computeAiInput(racer, 1.0);
      }

      this.updateRacerPhysics(racer, input, dt);
      this.updateRacerProgress(racer);
    }

    // Resolve car-to-car bumper collisions
    this.resolveCarCollisions();

    // Rank racers by finish order or total race progress
    this.updateStandings();

    // Record P1 ghost frame (at ~20Hz)
    const p1 = this.racers.find((r) => r.playerSlot === 1);
    if (p1 && !p1.finished && this.phase === 'racing') {
      this.ghostSampleAccum += dt;
      if (this.ghostSampleAccum >= 0.05) {
        this.ghostSampleAccum -= 0.05;
        this.activeLapGhostFrames.push({
          t: this.raceTime - p1.lapStartTime,
          x: p1.x,
          y: p1.y,
          angle: p1.angle,
          nitro: p1.nitroActive,
        });
      }

      this.audioFlags.speedRatio = clamp(p1.speed / p1.effectiveStats.topSpeed, 0, 1.35);
      this.audioFlags.drifting = p1.drifting;
      this.audioFlags.driftIntensity = clamp(Math.abs(p1.lateralSpeed) / 260, 0, 1);
      this.audioFlags.nitroActive = p1.nitroActive || p1.boostPadTimer > 0;
      this.audioFlags.offroad = p1.surface === 'offroad' && p1.speed > 75;
    }

    // Check if all human players finished
    const humanRacers = this.racers.filter((r) => r.isPlayer);
    if (this.phase === 'racing' && humanRacers.every((r) => r.finished)) {
      this.phase = 'finished';
      this.audioFlags.raceFinished = true;
    }

    this.updateParticles(dt);
    return this.audioFlags;
  }

  private computeAiInput(racer: RacerState, paceScale: number): CarInput {
    const samples = this.track.samples;
    const total = samples.length;

    // Look ahead proportionally to speed
    const lookAhead = Math.round(6 + racer.speed * 0.015);
    const targetIdx = (racer.sampleIndex + lookAhead) % total;
    const targetSample = samples[targetIdx];

    // Gentle weaving/overtaking offset around cars directly ahead
    let desiredOffset =
      targetSample.racingOffset +
      Math.sin(this.raceTime * 0.7 + racer.aiPhaseOffset) * 14;

    for (const other of this.racers) {
      if (other.id === racer.id) continue;
      const dx = other.x - racer.x;
      const dy = other.y - racer.y;
      const d = Math.hypot(dx, dy);
      if (d < 135) {
        const fx = Math.cos(racer.angle);
        const fy = Math.sin(racer.angle);
        const ahead = dx * fx + dy * fy;
        if (ahead > 5) {
          const rx = -fy;
          const ry = fx;
          const lat = dx * rx + dy * ry;
          desiredOffset += (lat >= 0 ? -54 : 54) * racer.aiAggression;
        }
      }
    }

    const maxLat = targetSample.halfWidth * 0.74;
    desiredOffset = clamp(desiredOffset, -maxLat, maxLat);
    racer.aiTargetOffset += (desiredOffset - racer.aiTargetOffset) * 0.1;

    const tx = targetSample.x + targetSample.nx * racer.aiTargetOffset;
    const ty = targetSample.y + targetSample.ny * racer.aiTargetOffset;

    const desiredAngle = Math.atan2(ty - racer.y, tx - racer.x);
    const angleDiff = normalizeAngle(desiredAngle - racer.angle);
    const steer = clamp(angleDiff / 0.65, -1, 1);

    // Inspect upcoming curvature to modulate braking cleanly before hairpins
    let maxUpcomingCurv = 0;
    for (let k = 4; k <= 22; k += 2) {
      const s = samples[(racer.sampleIndex + k) % total];
      maxUpcomingCurv = Math.max(maxUpcomingCurv, Math.abs(s.curvature));
    }

    // Subtle rubber-banding relative to leading human racer to keep battles exciting
    let rubberBand = 1.0;
    const leadPlayer = this.racers.find((r) => r.playerSlot === 1);
    if (leadPlayer && !racer.finished) {
      const gap = racer.totalProgress - leadPlayer.totalProgress;
      if (gap > 0.16) rubberBand = 0.93;
      else if (gap < -0.18) rubberBand = 1.06;
    }

    const baseTargetSpeed = racer.effectiveStats.topSpeed * racer.aiSkill * paceScale * rubberBand;
    const cornerPenalty = clamp(maxUpcomingCurv * 155, 0, 0.46);
    const targetSpeed = baseTargetSpeed * (1 - cornerPenalty);

    const needBrake = racer.speed > targetSpeed + 55;
    const throttle = needBrake ? 0.18 : racer.speed < targetSpeed ? 1.0 : 0.75;
    const brake = needBrake ? clamp((racer.speed - targetSpeed) / 190, 0, 0.85) : 0;
    const handbrake = Math.abs(angleDiff) > 0.68 && racer.speed > 440;

    // Fire nitro on straightaways when meter is plentiful
    const nitro =
      !racer.finished &&
      maxUpcomingCurv < 0.0012 &&
      Math.abs(angleDiff) < 0.18 &&
      racer.nitro > 55 &&
      racer.surface === 'asphalt';

    return { throttle, brake, steer, handbrake, nitro };
  }

  private updateRacerPhysics(racer: RacerState, input: CarInput, dt: number): void {
    const stats = racer.effectiveStats;
    const query = queryTrackSurface(this.track, racer.x, racer.y);
    racer.surface = query.surface;
    racer.sampleIndex = query.sample.index;

    // Surface parameters
    let gripMult = 1.0;
    let dragMult = 1.0;
    let speedCapMult = 1.0;

    if (query.surface === 'curb') {
      gripMult = 0.95;
      dragMult = 1.03;
      speedCapMult = 0.99;
    } else if (query.surface === 'offroad') {
      gripMult = 0.56;
      dragMult = 2.75;
      speedCapMult = 0.66;
    }

    // Active boost timers
    if (racer.driftExitBoostTimer > 0) {
      racer.driftExitBoostTimer = Math.max(0, racer.driftExitBoostTimer - dt);
    }
    if (racer.boostPadTimer > 0) {
      racer.boostPadTimer = Math.max(0, racer.boostPadTimer - dt);
    }

    // Check boost pads
    for (const pad of this.track.boostPads) {
      const dx = racer.x - pad.x;
      const dy = racer.y - pad.y;
      if (dx * dx + dy * dy < 46 * 46) {
        if (racer.boostPadTimer < 0.45 && racer.playerSlot === 1) {
          this.audioFlags.boostPadHit = true;
        }
        racer.boostPadTimer = 0.82;
        racer.nitro = Math.min(100, racer.nitro + 14 * dt * 6);
      }
    }

    // Nitro consumption
    const canUseNitro =
      input.nitro &&
      !racer.finished &&
      (racer.nitro > 6 || (racer.nitroActive && racer.nitro > 0.5)) &&
      input.throttle > 0.1;

    racer.nitroActive = canUseNitro;
    if (racer.nitroActive) {
      racer.nitro = Math.max(0, racer.nitro - 34 * dt);
    } else {
      racer.nitro = Math.min(100, racer.nitro + 2.8 * dt);
    }

    // 1. Rotate heading FIRST (critically damped, zero rubbery overshoot!)
    const prevCos = Math.cos(racer.angle);
    const prevSin = Math.sin(racer.angle);
    const prevForward = racer.vx * prevCos + racer.vy * prevSin;
    const currentSpeed = Math.hypot(racer.vx, racer.vy);

    // Nimble at low/medium hairpin speeds, stable & planted on high-speed straights
    const lowSpeedRamp = clamp(currentSpeed / 70, 0, 1);
    const highSpeedTaper = 1 - clamp((currentSpeed - 620) / 1600, 0, 0.22);
    const reverseSign = prevForward >= -8 ? 1 : -1;
    const driftTurnBonus = input.handbrake ? 1.32 : racer.drifting ? 1.18 : 1.0;

    const desiredAngVel =
      input.steer * stats.handling * lowSpeedRamp * highSpeedTaper * driftTurnBonus * reverseSign;
    racer.angularVel += (desiredAngVel - racer.angularVel) * Math.min(1, dt * 38);
    racer.angle = normalizeAngle(racer.angle + racer.angularVel * dt);
    racer.steerVisual += (input.steer - racer.steerVisual) * Math.min(1, dt * 18);

    // 2. Project EXISTING world momentum onto the NEW heading to generate real, organic slip angle!
    const nCos = Math.cos(racer.angle);
    const nSin = Math.sin(racer.angle);
    const nRx = -nSin;
    const nRy = nCos;

    let vForward = racer.vx * nCos + racer.vy * nSin;
    let vLateral = racer.vx * nRx + racer.vy * nRy;

    // 3. Determine effective top speed & snappy arcade torque
    let topSpeed = stats.topSpeed * speedCapMult;
    let accel = stats.accel;
    if (racer.nitroActive) {
      topSpeed *= stats.nitroPower;
      accel *= 1.58;
    }
    if (racer.driftExitBoostTimer > 0) {
      topSpeed *= 1.14;
      accel *= 1.42;
    }
    if (racer.boostPadTimer > 0) {
      topSpeed *= 1.24;
      accel *= 1.85;
    }

    // Throttle / Brake / Reverse
    racer.braking = input.brake > 0.15 && vForward > 35;
    if (input.throttle > 0) {
      const speedRatio = clamp(vForward / topSpeed, 0, 1.3);
      // Punchy off-the-line launch that pulls hard all the way to redline
      const torqueCurve = Math.max(0.24, 1.28 - speedRatio * 0.88);
      vForward += input.throttle * accel * torqueCurve * dt;
    }

    if (input.brake > 0) {
      if (vForward > 18) {
        // Strong, confidence-inspiring racing brakes to scrub speed cleanly before hairpins
        vForward = Math.max(0, vForward - input.brake * 1280 * dt);
      } else {
        vForward = Math.max(-230, vForward - input.brake * 380 * dt);
      }
    }

    // Stronger engine-braking when lifting off throttle so pulling back or releasing gas slows down crisply
    if (input.throttle < 0.25 && vForward > 60) {
      vForward = Math.max(0, vForward - (1 - input.throttle * 4) * 320 * dt);
    }

    // Handbrake gently scrubs entry speed to tuck the nose into tight hairpins
    if (input.handbrake && vForward > 220) {
      vForward -= 240 * dt;
    }

    // Aerodynamic + rolling drag
    const linearDrag = 0.32 * dragMult;
    const quadDrag = (0.00044 / (stats.topSpeed / 920)) * dragMult;
    if (vForward > 0) {
      vForward -= (vForward * linearDrag + vForward * vForward * quadDrag) * dt;
      if (vForward > topSpeed) {
        vForward += (topSpeed - vForward) * Math.min(1, dt * 4.5);
      }
    } else if (vForward < 0) {
      vForward += -vForward * 1.5 * dt;
    }

    // 4. Natural Drift Detection & Lateral Grip Transfer
    const absSpeed = Math.hypot(vForward, vLateral);
    const wantsDrift =
      (input.handbrake && absSpeed > 210 && Math.abs(input.steer) > 0.12) ||
      (Math.abs(vLateral) > 135 && absSpeed > 320);

    const wasDrifting = racer.drifting;
    racer.drifting = wantsDrift && query.surface !== 'offroad';

    // Crisp planted grip normally; dreamy wide controllable power-slide when drifting
    const lateralGrip =
      stats.grip *
      gripMult *
      (input.handbrake ? 0.3 : racer.drifting ? 0.44 : 1.0);

    const prevLat = vLateral;
    vLateral *= Math.exp(-lateralGrip * dt);
    const dampedLat = Math.abs(prevLat - vLateral);

    // Arcade grip-transfer: redirect a portion of tire lateral bite back into forward drive
    // so carving corners feels fast and fluid instead of bogging down!
    if (vForward > 100 && query.surface !== 'offroad') {
      const transferFactor = racer.drifting ? 0.28 : 0.48;
      vForward = Math.min(topSpeed * 1.06, vForward + dampedLat * transferFactor);
    }

    // Cap maximum slip angle (~40°) so the car never spins out backwards uncontrollably
    if (vForward > 140) {
      const maxLat = vForward * (input.handbrake ? 0.78 : 0.62);
      vLateral = clamp(vLateral, -maxLat, maxLat);
    }

    // Drift charge & Drift-Exit Mini-Boost
    if (racer.drifting) {
      racer.driftCharge = Math.min(2.2, racer.driftCharge + dt * stats.driftBoost);
      racer.nitro = Math.min(100, racer.nitro + 21 * stats.driftBoost * dt);
    } else {
      if (wasDrifting && racer.driftCharge >= 0.48 && input.throttle > 0.4) {
        racer.driftExitBoostTimer = clamp(0.48 + racer.driftCharge * 0.28, 0.48, 0.98);
      }
      racer.driftCharge = Math.max(0, racer.driftCharge - dt * 2.4);
    }

    // Reconstruct world velocity
    racer.vx = nCos * vForward + nRx * vLateral;
    racer.vy = nSin * vForward + nRy * vLateral;

    racer.x += racer.vx * dt;
    racer.y += racer.vy * dt;

    // Barrier wall slide constraint
    const postQuery = queryTrackSurface(this.track, racer.x, racer.y);
    if (postQuery.surface === 'wall' && postQuery.wallPenetration > 0) {
      racer.x += postQuery.wallNormalX * (postQuery.wallPenetration + 1.5);
      racer.y += postQuery.wallNormalY * (postQuery.wallPenetration + 1.5);

      const vn = racer.vx * postQuery.wallNormalX + racer.vy * postQuery.wallNormalY;
      if (vn < 0) {
        const impactSpeed = -vn;
        racer.vx -= (1.35 * vn) * postQuery.wallNormalX;
        racer.vy -= (1.35 * vn) * postQuery.wallNormalY;
        racer.vx *= 0.86;
        racer.vy *= 0.86;

        if (impactSpeed > 70) {
          if (racer.playerSlot === 1) {
            this.audioFlags.collisionImpact = Math.max(
              this.audioFlags.collisionImpact,
              clamp(impactSpeed / 360, 0.15, 1),
            );
          }
          this.spawnSparks(racer.x - postQuery.wallNormalX * 14, racer.y - postQuery.wallNormalY * 14, 6);
        }
      }
    }

    racer.forwardSpeed = racer.vx * nCos + racer.vy * nSin;
    racer.lateralSpeed = racer.vx * nRx + racer.vy * nRy;
    racer.speed = Math.hypot(racer.vx, racer.vy);

    // Emit skidmarks & visual particles
    this.emitVisualEffects(racer, dt);
  }

  private emitVisualEffects(racer: RacerState, dt: number): void {
    const cos = Math.cos(racer.angle);
    const sin = Math.sin(racer.angle);
    const rx = -sin;
    const ry = cos;

    // Rear wheel positions aligned with sculpted car tires
    const rearOffset = -14.5;
    const trackHalf = 11.5;
    const leftWheel = {
      x: racer.x + cos * rearOffset - rx * trackHalf,
      y: racer.y + sin * rearOffset - ry * trackHalf,
    };
    const rightWheel = {
      x: racer.x + cos * rearOffset + rx * trackHalf,
      y: racer.y + sin * rearOffset + ry * trackHalf,
    };

    const leavingSkids =
      (racer.drifting || (racer.braking && racer.speed > 260) || Math.abs(racer.lateralSpeed) > 125) &&
      racer.speed > 90;

    if (leavingSkids) {
      if (racer.lastSkidLeft && racer.lastSkidRight) {
        const jump = Math.hypot(
          leftWheel.x - racer.lastSkidLeft.x,
          leftWheel.y - racer.lastSkidLeft.y,
        );
        if (jump < 60) {
          const isOffroad = racer.surface === 'offroad';
          const color = isOffroad ? this.track.def.theme.backgroundSecondary : '#0b0e14';
          const alpha = isOffroad ? 0.35 : clamp(0.18 + Math.abs(racer.lateralSpeed) / 420, 0.2, 0.55);
          this.pendingSkids.push(
            {
              x1: racer.lastSkidLeft.x,
              y1: racer.lastSkidLeft.y,
              x2: leftWheel.x,
              y2: leftWheel.y,
              color,
              alpha,
              width: isOffroad ? 5.2 : 3.8,
            },
            {
              x1: racer.lastSkidRight.x,
              y1: racer.lastSkidRight.y,
              x2: rightWheel.x,
              y2: rightWheel.y,
              color,
              alpha,
              width: isOffroad ? 5.2 : 3.8,
            },
          );
        }
      }
      racer.lastSkidLeft = leftWheel;
      racer.lastSkidRight = rightWheel;

      // Tire smoke puffs
      if (Math.random() < dt * 42) {
        const wheel = Math.random() < 0.5 ? leftWheel : rightWheel;
        this.particles.push({
          x: wheel.x,
          y: wheel.y,
          vx: -racer.vx * 0.12 + (Math.random() - 0.5) * 38,
          vy: -racer.vy * 0.12 + (Math.random() - 0.5) * 38,
          size: 5,
          maxSize: 18 + Math.random() * 8,
          life: 0.45,
          maxLife: 0.45,
          color:
            racer.driftCharge > 0.65
              ? 'rgba(251, 191, 36, 0.5)'
              : 'rgba(226, 232, 240, 0.45)',
          kind: 'smoke',
        });
      }
    } else {
      racer.lastSkidLeft = null;
      racer.lastSkidRight = null;
    }

    // Offroad dust / grass / snow spray
    if (racer.surface === 'offroad' && racer.speed > 85 && Math.random() < dt * 36) {
      const wheel = Math.random() < 0.5 ? leftWheel : rightWheel;
      this.particles.push({
        x: wheel.x,
        y: wheel.y,
        vx: -racer.vx * 0.2 + (Math.random() - 0.5) * 65,
        vy: -racer.vy * 0.2 + (Math.random() - 0.5) * 65,
        size: 4,
        maxSize: 15,
        life: 0.4,
        maxLife: 0.4,
        color: this.track.def.theme.dustColor,
        kind: 'dust',
      });
    }

    // Nitro / boost exhaust flames from twin tailpipes
    if (
      (racer.nitroActive || racer.boostPadTimer > 0 || racer.driftExitBoostTimer > 0) &&
      Math.random() < dt * 65
    ) {
      const side = Math.random() < 0.5 ? -4.8 : 4.8;
      const exX = racer.x - cos * 28 + rx * side + (Math.random() - 0.5) * 3;
      const exY = racer.y - sin * 28 + ry * side + (Math.random() - 0.5) * 3;
      const isNitro = racer.nitroActive || racer.boostPadTimer > 0;
      this.particles.push({
        x: exX,
        y: exY,
        vx: -cos * 140 + (Math.random() - 0.5) * 40,
        vy: -sin * 140 + (Math.random() - 0.5) * 40,
        size: 6,
        maxSize: 2,
        life: 0.2,
        maxLife: 0.2,
        color: isNitro ? '#38bdf8' : '#f59e0b',
        kind: 'flame',
      });
    }
  }

  private spawnSparks(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 190;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 3,
        maxSize: 1,
        life: 0.24 + Math.random() * 0.14,
        maxLife: 0.36,
        color: Math.random() < 0.5 ? '#fde047' : '#fb923c',
        kind: 'spark',
      });
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
    }
    if (this.particles.length > 360) {
      this.particles.splice(0, this.particles.length - 360);
    }
  }

  private resolveCarCollisions(): void {
    const minDist = CAR_COLLISION_RADIUS * 2;
    for (let i = 0; i < this.racers.length; i += 1) {
      for (let j = i + 1; j < this.racers.length; j += 1) {
        const a = this.racers[i];
        const b = this.racers[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dSq = dx * dx + dy * dy;
        if (dSq > 0.0001 && dSq < minDist * minDist) {
          const d = Math.sqrt(dSq);
          const nx = dx / d;
          const ny = dy / d;
          const overlap = (minDist - d) * 0.52;

          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const sepVel = rvx * nx + rvy * ny;
          if (sepVel < 0) {
            const impulse = -sepVel * 0.72;
            a.vx -= nx * impulse;
            a.vy -= ny * impulse;
            b.vx += nx * impulse;
            b.vy += ny * impulse;

            if (-sepVel > 70) {
              this.spawnSparks((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, 5);
              if (a.isPlayer || b.isPlayer) {
                this.audioFlags.collisionImpact = Math.max(
                  this.audioFlags.collisionImpact,
                  clamp(-sepVel / 340, 0.2, 1),
                );
              }
            }
          }
        }
      }
    }
  }

  private updateRacerProgress(racer: RacerState): void {
    const sample = this.track.samples[racer.sampleIndex];
    const progress = sample.progress; // [0..1)

    // Wrong-way check
    const fwdDot = Math.cos(racer.angle) * sample.tx + Math.sin(racer.angle) * sample.ty;
    racer.wrongWay = fwdDot < -0.35 && racer.speed > 85 && !racer.finished;

    // 4-sector anti-cheat checkpoint logic
    const sector = Math.min(3, Math.floor(progress * 4));
    if (sector === racer.maxCheckpointIdx + 1) {
      racer.maxCheckpointIdx = sector;
    }

    // Completed a lap: passed all 4 sectors and crossed back into sector 0
    if (racer.maxCheckpointIdx === 3 && sector === 0) {
      if (!racer.finished) {
        const lapTime = this.raceTime - racer.lapStartTime;
        if (lapTime > 4) {
          racer.lapTimes.push(lapTime);
          const prevBest = racer.bestLapTime;
          if (racer.playerSlot === 1 || racer.playerSlot === 2) {
            this.lastLapDeltas[racer.playerSlot] =
              prevBest !== null ? lapTime - prevBest : null;
          }
          if (racer.bestLapTime === null || lapTime < racer.bestLapTime) {
            racer.bestLapTime = lapTime;
            // Capture improved P1 Ghost Recording
            if (racer.playerSlot === 1 && this.activeLapGhostFrames.length > 10) {
              const candidate: GhostRecording = {
                trackId: this.track.def.id,
                carId: racer.carSpec.id,
                lapTime,
                frames: [...this.activeLapGhostFrames],
              };
              if (!this.ghostPlayback || lapTime < this.ghostPlayback.lapTime) {
                this.ghostPlayback = candidate;
                this.newBestGhost = candidate;
              }
            }
          }

          if (racer.playerSlot === 1) {
            this.activeLapGhostFrames = [];
            this.ghostSampleAccum = 0;
            this.audioFlags.lapCompleted = true;
          }

          racer.lapStartTime = this.raceTime;
          racer.lap += 1;
          racer.maxCheckpointIdx = 0;

          if (racer.lap > this.totalLaps) {
            racer.finished = true;
            racer.finishTime = this.raceTime;
            racer.finishOrder = this.nextFinishOrder;
            this.nextFinishOrder += 1;
          }
        }
      }
    }

    // Handle pre-start-line negative offset on Lap 1 so cars lined up behind the line
    // don't register as 98% done with Lap 1!
    let adjustedProgress = progress;
    if (racer.maxCheckpointIdx === 0 && progress > 0.75) {
      adjustedProgress = progress - 1;
    }

    racer.progress = adjustedProgress;
    racer.totalProgress = racer.lap + adjustedProgress;
  }

  private updateStandings(): void {
    const sorted = [...this.racers].sort((a, b) => {
      if (a.finishOrder !== null && b.finishOrder !== null) {
        return a.finishOrder - b.finishOrder;
      }
      if (a.finishOrder !== null) return -1;
      if (b.finishOrder !== null) return 1;
      return b.totalProgress - a.totalProgress;
    });
    sorted.forEach((r, idx) => {
      r.position = idx + 1;
    });
  }

  public getGhostPose(): GhostFrame | null {
    const ghost = this.ghostPlayback;
    if (!ghost || ghost.frames.length < 2 || this.phase === 'countdown') return null;

    const p1 = this.racers.find((r) => r.playerSlot === 1);
    if (!p1) return null;

    const lapElapsed = Math.max(0, this.raceTime - p1.lapStartTime);
    const frames = ghost.frames;
    if (lapElapsed >= frames[frames.length - 1].t) {
      return frames[frames.length - 1];
    }

    // Binary search for bracketing frames
    let lo = 0;
    let hi = frames.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (frames[mid].t <= lapElapsed) lo = mid;
      else hi = mid;
    }

    const a = frames[lo];
    const b = frames[hi];
    const span = Math.max(0.0001, b.t - a.t);
    const f = clamp((lapElapsed - a.t) / span, 0, 1);

    const dAngle = normalizeAngle(b.angle - a.angle);
    return {
      t: lapElapsed,
      x: a.x + (b.x - a.x) * f,
      y: a.y + (b.y - a.y) * f,
      angle: a.angle + dAngle * f,
      nitro: a.nitro,
    };
  }

  public getHudSnapshot(): RaceHudSnapshot {
    const sorted = [...this.racers].sort((a, b) => a.position - b.position);
    const players = this.racers
      .filter((r): r is RacerState & { playerSlot: 1 | 2 } => r.playerSlot !== null)
      .sort((a, b) => a.playerSlot - b.playerSlot)
      .map((p) => ({
        slot: p.playerSlot,
        name: p.name,
        carName: p.carSpec.name,
        position: p.position,
        totalRacers: this.racers.length,
        lap: Math.min(p.lap, this.totalLaps),
        speedKmh: Math.round(p.speed * 0.29),
        nitro: Math.round(p.nitro),
        nitroActive: p.nitroActive || p.boostPadTimer > 0,
        drifting: p.drifting,
        driftCharge: clamp(p.driftCharge / 1.4, 0, 1),
        currentLapTime: this.phase === 'racing' ? Math.max(0, this.raceTime - p.lapStartTime) : 0,
        bestLapTime: p.bestLapTime,
        lastLapDelta: this.lastLapDeltas[p.playerSlot],
        wrongWay: p.wrongWay,
        finished: p.finished,
      }));

    return {
      phase: this.phase,
      countdownValue: this.phase === 'countdown' ? Math.max(0, Math.ceil(this.countdownTimer)) : 0,
      raceTime: this.raceTime,
      totalLaps: this.totalLaps,
      players,
      standings: sorted.map((r) => ({
        id: r.id,
        name: r.name,
        carName: r.carSpec.name,
        color: r.carSpec.primaryColor,
        isPlayer: r.isPlayer,
        playerSlot: r.playerSlot,
        position: r.position,
        finished: r.finished,
        finishTime: r.finishTime,
        bestLapTime: r.bestLapTime,
        lap: Math.min(r.lap, this.totalLaps),
      })),
      minimapRacers: this.racers.map((r) => ({
        id: r.id,
        x: r.x,
        y: r.y,
        color: r.carSpec.primaryColor,
        isPlayer: r.isPlayer,
        playerSlot: r.playerSlot,
      })),
      ghostActive: this.ghostPlayback !== null,
      ghostBestLap: this.ghostPlayback?.lapTime ?? null,
    };
  }
}
