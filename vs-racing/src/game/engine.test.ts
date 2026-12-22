import { describe, expect, it } from 'vitest';
import { applyUpgradesToStats, CAR_ROSTER } from './cars';
import {
  computeMouseJoystickInput,
  computeTouchJoystickInput,
  MOUSE_STICK_DEADZONE,
  MOUSE_STICK_MAX_LENGTH,
} from './input';
import { RaceEngine } from './physics';
import { queryTrackSurface } from './trackBuilder';
import { getBuiltTrack, TRACK_DEFINITIONS } from './tracks';

describe('APEX VS. 2 Track & Racing Physics Engine', () => {
  it('builds all 4 grand circuits with smooth closed splines and zero corridor self-overlaps', () => {
    for (const def of TRACK_DEFINITIONS) {
      const track = getBuiltTrack(def.id);
      expect(track.samples.length).toBeGreaterThanOrEqual(360);
      expect(track.totalLength).toBeGreaterThan(13000);
      expect(track.boostPads.length).toBeGreaterThanOrEqual(5);

      // Verify closed loop continuity
      const first = track.samples[0];
      const last = track.samples[track.samples.length - 1];
      const closureGap = Math.hypot(first.x - last.x, first.y - last.y);
      expect(closureGap).toBeLessThan(48);

      // Verify non-adjacent segments never overlap asphalt corridors
      const minNonAdjacentClearance = def.halfWidth * 2 + 40;
      const n = track.samples.length;
      const skipWindow = Math.ceil((def.halfWidth * 4.0) / 32);

      for (let i = 0; i < n; i += 2) {
        for (let j = i + skipWindow; j < n; j += 2) {
          const wrapDist = Math.min(j - i, n - (j - i));
          if (wrapDist < skipWindow) continue;
          const a = track.samples[i];
          const b = track.samples[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          expect(d, `Track ${def.id} overlap between samples ${i} and ${j}`).toBeGreaterThan(
            minNonAdjacentClearance,
          );
        }
      }

      // Verify zero scenery props spawn on the road or runoff
      const minPropDist = def.halfWidth + def.runoffWidth + 10;
      for (const prop of track.props) {
        const q = queryTrackSurface(track, prop.x, prop.y);
        expect(q.distance).toBeGreaterThanOrEqual(minPropDist);
      }
    }
  });

  it('classifies asphalt, offroad, and barrier wall surfaces accurately', () => {
    const track = getBuiltTrack('sunset');
    const s = track.samples[10];

    const centerQ = queryTrackSurface(track, s.x, s.y);
    expect(centerQ.surface).toBe('asphalt');

    const offroadQ = queryTrackSurface(
      track,
      s.x + s.nx * (track.def.halfWidth + 45),
      s.y + s.ny * (track.def.halfWidth + 45),
    );
    expect(offroadQ.surface).toBe('offroad');

    const wallQ = queryTrackSurface(
      track,
      s.x + s.nx * (track.def.halfWidth + track.def.runoffWidth + 30),
      s.y + s.ny * (track.def.halfWidth + track.def.runoffWidth + 30),
    );
    expect(wallQ.surface).toBe('wall');
    expect(wallQ.wallPenetration).toBeGreaterThan(25);
  });

  it('accelerates, drifts with nitro charge, and completes a clean countdown into racing', () => {
    const track = getBuiltTrack('sunset');
    const engine = new RaceEngine({
      track,
      mode: 'quick',
      difficulty: 'pro',
      player1CarId: 'apex',
      upgrades: { engine: 1, tires: 1, turbo: 1 },
    });

    expect(engine.racers.length).toBe(6);
    expect(engine.phase).toBe('countdown');

    const idle = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
    for (let i = 0; i < 210; i += 1) {
      engine.step(1 / 60, idle);
    }
    expect(engine.phase).toBe('racing');

    // Accelerate straight for 1.5s
    const p1 = engine.racers.find((r) => r.playerSlot === 1)!;
    const gas = { throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false };
    for (let i = 0; i < 90; i += 1) {
      engine.step(1 / 60, gas);
    }
    expect(p1.speed).toBeGreaterThan(360);

    // Initiate handbrake drift flick on asphalt and verify drift state, nitro gain & skidmarks
    const nitroBefore = p1.nitro;
    const driftInput = { throttle: 1, brake: 0, steer: 1, handbrake: true, nitro: false };
    let sawDrift = false;
    for (let i = 0; i < 16; i += 1) {
      engine.step(1 / 60, driftInput);
      if (p1.drifting) sawDrift = true;
    }
    expect(sawDrift).toBe(true);
    expect(p1.nitro).toBeGreaterThan(nitroBefore);
    expect(engine.pendingSkids.length).toBeGreaterThan(0);
  });

  it('AI pack completes clean full laps on every circuit without getting stuck', () => {
    const idle = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
    for (const def of TRACK_DEFINITIONS) {
      const engine = new RaceEngine({
        track: getBuiltTrack(def.id),
        mode: 'quick',
        difficulty: 'pro',
        player1CarId: 'vipera',
        upgrades: { engine: 0, tires: 0, turbo: 0 },
      });

      // Simulate 48 seconds of racing (2880 steps at 60Hz) for the expanded grand circuits
      for (let step = 0; step < 2880; step += 1) {
        engine.step(1 / 60, idle);
      }

      const aiRacers = engine.racers.filter((r) => !r.isPlayer);
      const completedAtLeastOneLap = aiRacers.every((r) => r.lap >= 2 && r.lapTimes.length >= 1);
      expect(completedAtLeastOneLap, `AI failed to complete a lap on ${def.id}`).toBe(true);
    }
  });

  it('supports 2-player local versus mode with both player slots active', () => {
    const engine = new RaceEngine({
      track: getBuiltTrack('neon'),
      mode: 'versus2p',
      difficulty: 'rookie',
      player1CarId: 'vipera',
      player2CarId: 'titan',
      upgrades: { engine: 0, tires: 0, turbo: 0 },
    });

    const hud = engine.getHudSnapshot();
    expect(hud.players.length).toBe(2);
    expect(hud.players[0].slot).toBe(1);
    expect(hud.players[1].slot).toBe(2);
    expect(engine.racers.length).toBe(6);
  });

  it('scales car performance cleanly with garage upgrades', () => {
    const base = CAR_ROSTER[0].stats;
    const upgraded = applyUpgradesToStats(base, { engine: 3, tires: 2, turbo: 3 });
    expect(upgraded.topSpeed).toBeGreaterThan(base.topSpeed);
    expect(upgraded.grip).toBeGreaterThan(base.grip);
    expect(upgraded.nitroPower).toBeGreaterThan(base.nitroPower);
  });

  it('computes 360-degree Vs. Racing style mouse joystick steering, braking, trail-drift, and click-gas mode', () => {
    // Cursor straight ahead at max stick radius vs way beyond max radius -> both cleanly cap at 100% throttle
    const atMax = computeMouseJoystickInput({
      carX: 100,
      carY: 100,
      carAngle: 0,
      carSpeed: 400,
      targetX: 100 + MOUSE_STICK_MAX_LENGTH,
      targetY: 100,
      leftClickDown: false,
      spaceDown: false,
      nitroPressed: false,
    });
    const wayPastMax = computeMouseJoystickInput({
      carX: 100,
      carY: 100,
      carAngle: 0,
      carSpeed: 400,
      targetX: 900,
      targetY: 100,
      leftClickDown: false,
      spaceDown: false,
      nitroPressed: false,
    });
    expect(atMax.steer).toBe(0);
    expect(atMax.throttle).toBe(1);
    expect(wayPastMax.throttle).toBe(1);

    // Partial stick extension yields proportional intermediate throttle
    const halfStick = computeMouseJoystickInput({
      carX: 100,
      carY: 100,
      carAngle: 0,
      carSpeed: 400,
      targetX: 100 + (MOUSE_STICK_DEADZONE + MOUSE_STICK_MAX_LENGTH) / 2,
      targetY: 100,
      leftClickDown: false,
      spaceDown: false,
      nitroPressed: false,
    });
    expect(halfStick.throttle).toBeGreaterThan(0.4);
    expect(halfStick.throttle).toBeLessThan(0.6);

    // Left-Click in Auto-Gas mode actively trail-brakes & drifts tightly into corners at speed
    const trailBrakeDrift = computeMouseJoystickInput({
      carX: 100,
      carY: 100,
      carAngle: 0,
      carSpeed: 720,
      targetX: 250,
      targetY: 250,
      leftClickDown: true,
      spaceDown: false,
      nitroPressed: false,
    });
    expect(trailBrakeDrift.steer).toBeGreaterThan(0.85);
    expect(trailBrakeDrift.handbrake).toBe(true);
    expect(trailBrakeDrift.brake).toBeGreaterThan(0.4);

    // Hold-Gas mode: releasing Left-Click smoothly brakes for turns while still steering toward cursor
    const holdGasReleaseBrake = computeMouseJoystickInput({
      carX: 100,
      carY: 100,
      carAngle: 0,
      carSpeed: 500,
      targetX: 220,
      targetY: 220,
      leftClickDown: false,
      spaceDown: false,
      nitroPressed: false,
      holdGas: true,
    });
    expect(holdGasReleaseBrake.throttle).toBe(0);
    expect(holdGasReleaseBrake.brake).toBeGreaterThan(0.5);
    expect(holdGasReleaseBrake.steer).toBeGreaterThan(0.85);
  });

  it('computes mobile 360-degree touch thumbstick steering, analog gas, drift-brake, and nitro', () => {
    // Full forward thumbstick -> 100% throttle, zero steer
    const straight = computeTouchJoystickInput({
      carAngle: 0,
      carSpeed: 400,
      stickX: 1,
      stickY: 0,
      driftDown: false,
      nitroDown: true,
    });
    expect(straight.throttle).toBe(1);
    expect(straight.steer).toBe(0);
    expect(straight.nitro).toBe(true);

    // Released thumbstick inside deadzone -> smooth brake/coast
    const idle = computeTouchJoystickInput({
      carAngle: 0,
      carSpeed: 400,
      stickX: 0.03,
      stickY: 0.02,
      driftDown: false,
      nitroDown: false,
    });
    expect(idle.throttle).toBe(0);
    expect(idle.brake).toBeGreaterThan(0.3);

    // Turning right + holding DRIFT pedal at high speed -> full steer + handbrake + trail brake
    const drift = computeTouchJoystickInput({
      carAngle: 0,
      carSpeed: 680,
      stickX: 0.4,
      stickY: 0.9,
      driftDown: true,
      nitroDown: false,
    });
    expect(drift.steer).toBeGreaterThan(0.85);
    expect(drift.handbrake).toBe(true);
    expect(drift.brake).toBeGreaterThan(0.4);
  });

  it('locks finished standings permanently so finishing 2nd never drops when trailing AI finishes', () => {
    const engine = new RaceEngine({
      track: getBuiltTrack('sunset'),
      mode: 'quick',
      difficulty: 'pro',
      player1CarId: 'vipera',
      upgrades: { engine: 0, tires: 0, turbo: 0 },
    });

    // Skip countdown
    const idle = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
    for (let i = 0; i < 210; i += 1) engine.step(1 / 60, idle);

    const p1 = engine.racers.find((r) => r.playerSlot === 1)!;
    const ai0 = engine.racers.find((r) => r.id === 'ai-0')!;
    const ai1 = engine.racers.find((r) => r.id === 'ai-1')!;
    const ai2 = engine.racers.find((r) => r.id === 'ai-2')!;
    const sFinish = engine.track.samples[1];
    const sBefore = engine.track.samples[engine.track.samples.length - 4];

    // Put ai-0 across finish line 1st
    ai0.lap = engine.totalLaps;
    ai0.maxCheckpointIdx = 3;
    ai0.x = sFinish.x;
    ai0.y = sFinish.y;
    ai0.lapStartTime = -20;
    engine.step(1 / 60, idle);
    expect(ai0.finished).toBe(true);
    expect(ai0.position).toBe(1);

    // Advance 1s, then put P1 across finish line 2nd
    for (let i = 0; i < 60; i += 1) engine.step(1 / 60, idle);
    p1.lap = engine.totalLaps;
    p1.maxCheckpointIdx = 3;
    p1.x = sFinish.x;
    p1.y = sFinish.y;
    p1.lapStartTime = -20;
    engine.step(1 / 60, idle);

    expect(p1.finished).toBe(true);
    expect(p1.position).toBe(2);
    expect(engine.phase).toBe('finished');

    // Now have ai-1 and ai-2 finish AFTER P1 (despite appearing earlier in racers array)
    for (let i = 0; i < 90; i += 1) engine.step(1 / 60, idle);
    ai1.lap = engine.totalLaps;
    ai1.maxCheckpointIdx = 3;
    ai1.x = sBefore.x;
    ai1.y = sBefore.y;
    ai1.lapStartTime = -20;
    ai1.x = sFinish.x;
    ai1.y = sFinish.y;

    ai2.lap = engine.totalLaps;
    ai2.maxCheckpointIdx = 3;
    ai2.x = sFinish.x;
    ai2.y = sFinish.y;
    ai2.lapStartTime = -20;

    engine.step(1 / 60, idle);

    expect(ai1.finished).toBe(true);
    expect(ai2.finished).toBe(true);
    expect(p1.position).toBe(2);
    expect(ai1.finishTime!).toBeGreaterThan(p1.finishTime!);
    expect(ai1.position).toBeGreaterThan(2);
    expect(ai2.position).toBeGreaterThan(2);
  });
});
