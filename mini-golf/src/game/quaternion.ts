import { Quat } from './types';

export function identityQuat(): Quat {
  return { w: 1, x: 0, y: 0, z: 0 };
}

function normalizeQuat(q: Quat): Quat {
  const len = Math.hypot(q.w, q.x, q.y, q.z);
  if (len < 1e-8) return identityQuat();
  return { w: q.w / len, x: q.x / len, y: q.y / len, z: q.z / len };
}

function multiplyQuat(a: Quat, b: Quat): Quat {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}

/**
 * Integrates 3D golf-ball rolling orientation cleanly from horizontal velocity (vx, vz)
 * in Three.js world coordinates (+X right, +Y up, +Z toward viewer).
 */
export function integrateGolfBallQuat(
  q: Quat,
  vx: number,
  vz: number,
  radius: number,
  dt: number,
): Quat {
  const speed = Math.hypot(vx, vz);
  if (speed < 1e-4) return q;

  // Rolling without slipping on XZ plane: omega = (vz / R, 0, -vx / R)
  const wx = vz / radius;
  const wz = -vx / radius;
  const wMag = Math.hypot(wx, wz);
  const halfAngle = 0.5 * wMag * dt;
  const sinH = Math.sin(halfAngle);
  const dq: Quat = {
    w: Math.cos(halfAngle),
    x: (wx / wMag) * sinH,
    y: 0,
    z: (wz / wMag) * sinH,
  };

  return normalizeQuat(multiplyQuat(dq, q));
}
