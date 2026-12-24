export interface LoungeBoxCollider {
  cx: number;
  cz: number;
  hx: number;
  hz: number;
}

export interface LoungeCircleCollider {
  x: number;
  z: number;
  r: number;
}

/**
 * Full 16.4m x 13.6m Breakpoint Bar & Billiards floor colliders:
 * Allows walking & sprinting freely around ALL 5 pool tables, booths,
 * high-top cocktail tables, plants, dartboard, twilight windows, and up to the craft bar!
 */
export const LOUNGE_HALF_W = 7.72;
export const LOUNGE_HALF_D = 6.32;

const LOUNGE_BOX_COLLIDERS: LoungeBoxCollider[] = [
  // Center playable 9-foot championship pool table (exact outer rails +-1.42 x +-0.80)
  { cx: 0, cz: 0, hx: 1.44, hz: 0.82 },

  // 4 Neighboring scenic pool tables (outer rails 2.82 x 1.56 => +-1.41 x +-0.78)
  { cx: -5.45, cz: -0.35, hx: 1.42, hz: 0.79 },
  { cx: 5.45, cz: -0.35, hx: 1.42, hz: 0.79 },
  { cx: -4.15, cz: 4.45, hx: 1.42, hz: 0.79 },
  { cx: 4.15, cz: 4.45, hx: 1.42, hz: 0.79 },

  // Main craft bar counter + behind-bar area (lets you walk right up to the front bar rail & stools!)
  { cx: 0, cz: -5.65, hx: 4.05, hz: 1.2 },

  // Glowing Vintage Wurlitzer Jukebox against the back-left brick wall
  { cx: -5.55, cz: -6.18, hx: 0.54, hz: 0.42 },

  // 4 Channel-tufted leather booths & booth tables along left/right brick walls
  { cx: -7.25, cz: -4.1, hx: 0.92, hz: 0.94 },
  { cx: -7.25, cz: 3.6, hx: 0.92, hz: 0.94 },
  { cx: 7.25, cz: -4.1, hx: 0.92, hz: 0.94 },
  { cx: 7.25, cz: 3.6, hx: 0.92, hz: 0.94 },
];

const LOUNGE_CIRCLE_COLLIDERS: LoungeCircleCollider[] = [
  // 4 High-top bistro cocktail tables
  { x: -3.45, z: -2.5, r: 0.36 },
  { x: 3.45, z: -2.5, r: 0.36 },
  { x: -3.45, z: 2.4, r: 0.36 },
  { x: 3.45, z: 2.4, r: 0.36 },

  // 7 Front bar stools (walk right up to & between them!)
  { x: -3.0, z: -4.2, r: 0.22 },
  { x: -2.0, z: -4.2, r: 0.22 },
  { x: -1.0, z: -4.2, r: 0.22 },
  { x: 0.0, z: -4.2, r: 0.22 },
  { x: 1.0, z: -4.2, r: 0.22 },
  { x: 2.0, z: -4.2, r: 0.22 },
  { x: 3.0, z: -4.2, r: 0.22 },

  // 4 Potted botanical plants
  { x: -4.6, z: -5.1, r: 0.28 },
  { x: 4.6, z: -5.1, r: 0.28 },
  { x: -7.25, z: 5.85, r: 0.28 },
  { x: 7.25, z: 5.85, r: 0.28 },
];

/**
 * Smoothly resolves player / fighter movement against the full bar hall walls,
 * all 5 pool tables, bar counter, bar stools, booths, cocktail tables, and planters.
 */
export function resolveLoungeFloorPos(
  x: number,
  z: number,
  radius = 0.26,
): { x: number; z: number } {
  let nx = x;
  let nz = z;

  const maxX = LOUNGE_HALF_W - radius;
  const maxZ = LOUNGE_HALF_D - radius;

  // Two quick solver passes prevent corner snagging between adjacent obstacles
  for (let pass = 0; pass < 2; pass += 1) {
    nx = Math.max(-maxX, Math.min(maxX, nx));
    nz = Math.max(-maxZ, Math.min(maxZ, nz));

    for (const box of LOUNGE_BOX_COLLIDERS) {
      const dx = nx - box.cx;
      const dz = nz - box.cz;
      const effX = box.hx + radius;
      const effZ = box.hz + radius;
      if (Math.abs(dx) < effX && Math.abs(dz) < effZ) {
        const penX = effX - Math.abs(dx);
        const penZ = effZ - Math.abs(dz);
        if (penX < penZ) {
          nx = box.cx + Math.sign(dx || 1) * effX;
        } else {
          nz = box.cz + Math.sign(dz || 1) * effZ;
        }
      }
    }

    for (const c of LOUNGE_CIRCLE_COLLIDERS) {
      const dx = nx - c.x;
      const dz = nz - c.z;
      const minD = c.r + radius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minD * minD) {
        const d = Math.sqrt(distSq);
        if (d > 1e-4) {
          nx = c.x + (dx / d) * minD;
          nz = c.z + (dz / d) * minD;
        } else {
          nx = c.x + minD;
        }
      }
    }
  }

  nx = Math.max(-maxX, Math.min(maxX, nx));
  nz = Math.max(-maxZ, Math.min(maxZ, nz));
  return { x: nx, z: nz };
}
