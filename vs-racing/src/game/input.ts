import { CarInput, Vec2 } from './types';

/**
 * Shared virtual joystick geometry in world units:
 * - Generous 162px max tether for comfortable analog feel without stretching across the screen.
 * - Inner 52px brake/coast ring makes pulling back to slow down much easier to hit.
 */
export const MOUSE_STICK_DEADZONE = 52;
export const MOUSE_STICK_MAX_LENGTH = 162;

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export interface MousePointerState {
  screenX: number;
  screenY: number;
  hasMoved: boolean;
  leftDown: boolean;
  rightDown: boolean;
}

export interface TouchPadState {
  active: boolean;
  stickX: number; // -1..1 normalized virtual thumbstick X
  stickY: number; // -1..1 normalized virtual thumbstick Y
  driftDown: boolean;
  nitroDown: boolean;
}

/**
 * Pure mobile virtual 360-degree thumbstick + DRIFT/NITRO button input computation.
 * Mirrors the classic iOS/Android VS. Racing 2 feel: slide your thumb in any compass
 * direction to steer & control analog throttle, hold DRIFT to trail-brake/slide through
 * tight hairpins, and tap/hold NITRO for boost!
 */
export function computeTouchJoystickInput(params: {
  carAngle: number;
  carSpeed: number;
  stickX: number;
  stickY: number;
  driftDown: boolean;
  nitroDown: boolean;
}): CarInput {
  const { carAngle, carSpeed, stickX, stickY, driftDown, nitroDown } = params;
  const mag = Math.min(1, Math.hypot(stickX, stickY));
  const deadzone = 0.14;

  if (mag < deadzone) {
    return {
      throttle: 0,
      brake: carSpeed > 45 ? (driftDown ? 0.92 : 0.45) : 0,
      steer: 0,
      handbrake: driftDown,
      nitro: false,
    };
  }

  const desiredAngle = Math.atan2(stickY, stickX);
  const angleDiff = normalizeAngle(desiredAngle - carAngle);
  const absDiff = Math.abs(angleDiff);

  let steer = 0;
  if (absDiff > 0.018) {
    const norm = clamp(angleDiff / 0.55, -1, 1);
    steer = Math.sign(norm) * Math.pow(Math.abs(norm), 0.8);
  }

  const stickReach = clamp((mag - deadzone) / (1 - deadzone), 0.25, 1.0);

  // Dedicated mobile DRIFT / BRAKE button: actively scrubs excess entry speed & kicks tail cleanly
  if (driftDown) {
    const tooFastForApex = carSpeed > 425;
    return {
      throttle: tooFastForApex ? 0.16 : 0.82 * stickReach,
      brake: tooFastForApex ? clamp((carSpeed - 385) / 350, 0.36, 0.88) : 0,
      steer,
      handbrake: true,
      nitro: false,
    };
  }

  // Smooth corner-entry speed modulation on sharp hairpin thumb sweeps (>48 deg)
  let throttle = stickReach;
  let brake = 0;
  if (absDiff > 0.85 && carSpeed > 380) {
    const turnSeverity = clamp((absDiff - 0.85) / 1.15, 0, 1);
    throttle = stickReach * (1 - turnSeverity * 0.7);
    if (absDiff > 1.32 && carSpeed > 470) {
      brake = clamp((absDiff - 1.32) * 0.55, 0, 0.65);
    }
  }

  return {
    throttle,
    brake,
    steer,
    handbrake: false,
    nitro: nitroDown,
  };
}

/**
 * Pure Vs. Racing 2 style 360-degree directional virtual joystick math.
 *
 * Supports two comfortable PC driving styles:
 * - `holdGas = false` (Auto-Gas):
 *     Move mouse to steer & control speed; **Left-Click** actively trail-brakes + drifts tightly
 *     into corners; sharp pointer angle turns (>48 deg) also progressively ease speed so
 *     hairpins carve cleanly without blowing wide; **Right-Click** fires Nitro.
 * - `holdGas = true` (Hold-Click Gas):
 *     Move mouse to steer 360°; **Hold Left-Click** to accelerate and **Release Left-Click**
 *     to smoothly brake into corners (just like lifting off a real throttle pedal!);
 *     **Space** drifts; **Right-Click** fires Nitro.
 */
export function computeMouseJoystickInput(params: {
  carX: number;
  carY: number;
  carAngle: number;
  carSpeed: number;
  targetX: number;
  targetY: number;
  leftClickDown: boolean;
  spaceDown: boolean;
  nitroPressed: boolean;
  holdGas?: boolean;
  brakeOverride?: boolean;
}): CarInput {
  const {
    carX,
    carY,
    carAngle,
    carSpeed,
    targetX,
    targetY,
    leftClickDown,
    spaceDown,
    nitroPressed,
    holdGas = false,
    brakeOverride = false,
  } = params;

  const dx = targetX - carX;
  const dy = targetY - carY;
  const dist = Math.hypot(dx, dy);

  const desiredAngle = Math.atan2(dy, dx);
  const angleDiff = dist > 10 ? normalizeAngle(desiredAngle - carAngle) : 0;
  const absDiff = Math.abs(angleDiff);

  // Snappy, decisive steering: reaches full steering lock cleanly at ~32 deg (0.55 rad)
  let steer = 0;
  if (dist > 14 && absDiff > 0.018) {
    const norm = clamp(angleDiff / 0.55, -1, 1);
    steer = Math.sign(norm) * Math.pow(Math.abs(norm), 0.8);
  }

  // Style B: Hold Left-Click to Accelerate, Release to Brake cleanly into turns
  if (holdGas) {
    if (brakeOverride) {
      return { throttle: 0, brake: 0.95, steer, handbrake: spaceDown, nitro: false };
    }
    const gassing = leftClickDown && dist >= 22;
    const sharpTurnBrake = !gassing && carSpeed > 90 ? 0.62 : 0;
    return {
      throttle: gassing ? 1.0 : 0,
      brake: sharpTurnBrake,
      steer,
      handbrake: spaceDown,
      nitro: gassing && nitroPressed,
    };
  }

  // Style A: Classic Auto-Gas Mouse Joystick + Left-Click Trail-Brake/Drift
  const brakeDriftPressed = leftClickDown || spaceDown;

  // Explicit brake override (S key) or cursor pulled inside inner ring
  if (brakeOverride || dist < MOUSE_STICK_DEADZONE) {
    return {
      throttle: 0,
      brake: carSpeed > 35 ? 0.92 : 0,
      steer: carSpeed > 50 ? steer : 0,
      handbrake: brakeDriftPressed,
      nitro: false,
    };
  }

  // Analog throttle scales smoothly from DEADZONE..MAX_LENGTH
  const clampedDist = Math.min(dist, MOUSE_STICK_MAX_LENGTH);
  const stickReach = clamp(
    (clampedDist - MOUSE_STICK_DEADZONE) / (MOUSE_STICK_MAX_LENGTH - MOUSE_STICK_DEADZONE),
    0.18,
    1.0,
  );

  // Left-Click / Space = Dedicated Trail-Brake & Tight Drift!
  // Actively slows the car down toward ideal apex speed while pivoting sharply into a slide.
  if (brakeDriftPressed) {
    const tooFastForApex = carSpeed > 430;
    return {
      throttle: tooFastForApex ? 0.15 : 0.78 * stickReach,
      brake: tooFastForApex ? clamp((carSpeed - 390) / 360, 0.35, 0.88) : 0,
      steer,
      handbrake: true,
      nitro: false,
    };
  }

  // Natural automatic corner-speed modulation when aiming sharply into a hairpin (>48 deg)
  let throttle = stickReach;
  let brake = 0;
  if (absDiff > 0.85 && carSpeed > 380) {
    const turnSeverity = clamp((absDiff - 0.85) / 1.15, 0, 1);
    throttle = stickReach * (1 - turnSeverity * 0.72);
    // Gentle progressive corner braking when sweeping mouse >75 deg at high speed
    if (absDiff > 1.3 && carSpeed > 470) {
      brake = clamp((absDiff - 1.3) * 0.55, 0, 0.65);
    }
  }

  return {
    throttle,
    brake,
    steer,
    handbrake: false,
    nitro: nitroPressed,
  };
}

export class RaceInputController {
  private keys = new Set<string>();
  public pointer: MousePointerState = {
    screenX: 0,
    screenY: 0,
    hasMoved: false,
    leftDown: false,
    rightDown: false,
  };
  public touch: TouchPadState = {
    active: false,
    stickX: 0,
    stickY: 0,
    driftDown: false,
    nitroDown: false,
  };
  private canvasEl: HTMLCanvasElement | null = null;
  private onPauseToggle?: () => void;
  private onRestart?: () => void;

  constructor(
    canvasEl: HTMLCanvasElement | null,
    callbacks?: { onPauseToggle?: () => void; onRestart?: () => void },
  ) {
    this.canvasEl = canvasEl;
    this.onPauseToggle = callbacks?.onPauseToggle;
    this.onRestart = callbacks?.onRestart;

    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    if (canvasEl) {
      canvasEl.addEventListener('contextmenu', this.handleContextMenu);
    }
  }

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleMouseMove = (e: MouseEvent): void => {
    this.pointer.screenX = e.clientX;
    this.pointer.screenY = e.clientY;
    this.pointer.hasMoved = true;
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (this.canvasEl && e.target !== this.canvasEl) return;
    if (e.button === 0) this.pointer.leftDown = true;
    if (e.button === 2) this.pointer.rightDown = true;
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) this.pointer.leftDown = false;
    if (e.button === 2) this.pointer.rightDown = false;
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (!e.repeat) this.onPauseToggle?.();
      return;
    }
    if (code === 'KeyR' && !e.repeat) {
      this.onRestart?.();
      return;
    }

    this.keys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.pointer.leftDown = false;
    this.pointer.rightDown = false;
    this.touch.active = false;
    this.touch.stickX = 0;
    this.touch.stickY = 0;
    this.touch.driftDown = false;
    this.touch.nitroDown = false;
  };

  public readPlayer1Touch(carAngle: number, carSpeed: number): CarInput {
    return computeTouchJoystickInput({
      carAngle,
      carSpeed,
      stickX: this.touch.stickX,
      stickY: this.touch.stickY,
      driftDown: this.touch.driftDown,
      nitroDown: this.touch.nitroDown,
    });
  }

  public readPlayer1Mouse(
    carX: number,
    carY: number,
    carAngle: number,
    carSpeed: number,
    worldTarget: Vec2 | null,
    holdGas: boolean,
  ): CarInput {
    const k = this.keys;
    const spaceDown = k.has('Space');
    const nitroPressed =
      this.pointer.rightDown || k.has('ShiftLeft') || k.has('ShiftRight') || k.has('KeyE');
    const brakeOverride = k.has('KeyS') || k.has('ArrowDown');

    if (!this.pointer.hasMoved || !worldTarget) {
      return {
        throttle: brakeOverride ? 0 : holdGas ? (this.pointer.leftDown ? 1 : 0) : 1,
        brake: brakeOverride ? 0.9 : 0,
        steer: 0,
        handbrake: spaceDown,
        nitro: nitroPressed,
      };
    }

    return computeMouseJoystickInput({
      carX,
      carY,
      carAngle,
      carSpeed,
      targetX: worldTarget.x,
      targetY: worldTarget.y,
      leftClickDown: this.pointer.leftDown,
      spaceDown,
      nitroPressed,
      holdGas,
      brakeOverride,
    });
  }

  public readPlayer1Keyboard(splitScreen2P: boolean): CarInput {
    const k = this.keys;
    if (splitScreen2P) {
      const throttle = k.has('KeyW') ? 1 : 0;
      const brake = k.has('KeyS') ? 1 : 0;
      const steer = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
      const handbrake = k.has('Space');
      const nitro = k.has('ShiftLeft') || k.has('KeyE');
      return { throttle, brake, steer, handbrake, nitro };
    }

    const throttle = k.has('KeyW') || k.has('ArrowUp') ? 1 : 0;
    const brake = k.has('KeyS') || k.has('ArrowDown') ? 1 : 0;
    const steer =
      (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) -
      (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const handbrake = k.has('Space');
    const nitro =
      k.has('ShiftLeft') || k.has('ShiftRight') || k.has('KeyE') || k.has('KeyN');
    return { throttle, brake, steer, handbrake, nitro };
  }

  public readPlayer2(): CarInput {
    const k = this.keys;
    const throttle = k.has('ArrowUp') ? 1 : 0;
    const brake = k.has('ArrowDown') ? 1 : 0;
    const steer = (k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0);
    const handbrake = k.has('Slash') || k.has('ControlRight') || k.has('Numpad0');
    const nitro = k.has('ShiftRight') || k.has('Enter') || k.has('Period');
    return { throttle, brake, steer, handbrake, nitro };
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    if (this.canvasEl) {
      this.canvasEl.removeEventListener('contextmenu', this.handleContextMenu);
    }
  }
}
