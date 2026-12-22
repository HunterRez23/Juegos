import { Quat } from './types';

export function identityQuat(): Quat {
  return { w: 1, x: 0, y: 0, z: 0 };
}

export function normalizeQuat(q: Quat): Quat {
  const len = Math.hypot(q.w, q.x, q.y, q.z);
  if (len < 1e-8) return identityQuat();
  const inv = 1 / len;
  return { w: q.w * inv, x: q.x * inv, y: q.y * inv, z: q.z * inv };
}

export function multiplyQuat(a: Quat, b: Quat): Quat {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}

export function quatFromAxisAngle(ax: number, ay: number, az: number, angle: number): Quat {
  const len = Math.hypot(ax, ay, az);
  if (len < 1e-8 || Math.abs(angle) < 1e-8) return identityQuat();
  const half = angle * 0.5;
  const s = Math.sin(half) / len;
  return {
    w: Math.cos(half),
    x: ax * s,
    y: ay * s,
    z: az * s,
  };
}

/**
 * Integrates 3D sphere orientation from rolling equatorial cloth velocity (rollVx, rollVy)
 * and Z-axis english spin over timestep `dt`.
 * Screen coordinates: +x right, +y down, +z out of table toward viewer.
 * Rolling right (+vx) rotates top of ball toward +x -> rotation around +y axis!
 * Rolling down (+vy) rotates top of ball toward +y -> rotation around -x axis!
 */
export function integrateBallQuat(
  q: Quat,
  rollVx: number,
  rollVy: number,
  sideSpin: number,
  radius: number,
  dt: number,
): Quat {
  const wx = -rollVy / radius;
  const wy = rollVx / radius;
  // Positive sideSpin (Right English) rotates counter-clockwise viewed from above (-Z in Y-down coords)
  const wz = -sideSpin;
  const omega = Math.hypot(wx, wy, wz);
  if (omega < 1e-5) return q;
  const dq = quatFromAxisAngle(wx, wy, wz, omega * dt);
  return normalizeQuat(multiplyQuat(dq, q));
}

/**
 * Rotates a 3D unit vector by quaternion `q`.
 */
export function rotateVecByQuat(
  q: Quat,
  vx: number,
  vy: number,
  vz: number,
): { x: number; y: number; z: number } {
  const tx = 2 * (q.y * vz - q.z * vy);
  const ty = 2 * (q.z * vx - q.x * vz);
  const tz = 2 * (q.x * vy - q.y * vx);
  return {
    x: vx + q.w * tx + (q.y * tz - q.z * ty),
    y: vy + q.w * ty + (q.z * tx - q.x * tz),
    z: vz + q.w * tz + (q.x * ty - q.y * tx),
  };
}
