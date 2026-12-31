import { PlayerSide, PowerUpKind, TableTheme, TableThemeId, Vec2 } from './types';

// Canonical horizontal table coordinate system (rotated automatically 90° on portrait mobile!)
export const TABLE_W = 1000;
export const TABLE_H = 560;
export const CENTER_X = TABLE_W / 2;
export const CENTER_Y = TABLE_H / 2;
export const CORNER_R = 54;
export const GOAL_HALF_H = 108;
export const GOAL_TOP = CENTER_Y - GOAL_HALF_H;
export const GOAL_BOTTOM = CENTER_Y + GOAL_HALF_H;
export const GOAL_DEPTH = 44;

export const PUCK_R = 23;
export const MALLET_R = 38;
export const WIDE_MALLET_R = 50;
export const RAIL_PAD = 34;

export const GOAL_POSTS: ReadonlyArray<Vec2> = [
  { x: 0, y: GOAL_TOP },
  { x: 0, y: GOAL_BOTTOM },
  { x: TABLE_W, y: GOAL_TOP },
  { x: TABLE_W, y: GOAL_BOTTOM },
];

export const POWERUP_META: Record<
  PowerUpKind,
  { label: string; short: string; color: string; desc: string }
> = {
  wideMallet: {
    label: 'WIDE STRIKER',
    short: 'WIDE',
    color: '#38bdf8',
    desc: 'Expands your striker for 9s',
  },
  turboPuck: {
    label: 'TURBO PUCK',
    short: 'TURBO',
    color: '#f59e0b',
    desc: 'Overcharges puck speed & trail',
  },
  freezeRival: {
    label: 'CRYO LOCK',
    short: 'FREEZE',
    color: '#818cf8',
    desc: 'Chills rival striker speed for 4.5s',
  },
  multiPuck: {
    label: 'MULTI-PUCK',
    short: '2× PUCK',
    color: '#ec4899',
    desc: 'Splits a second live puck onto the rink',
  },
  goalShield: {
    label: 'GOAL SHIELD',
    short: 'SHIELD',
    color: '#10b981',
    desc: 'Blocks the next shot on your goal',
  },
};

export const TABLE_THEMES: Record<TableThemeId, TableTheme> = {
  neonIce: {
    id: 'neonIce',
    name: 'Neon Ice',
    subtitle: 'Cyber arcade glow & dark rink',
    isLight: false,
    bgOuter: '#060a13',
    surfaceCenter: '#0f1c30',
    surfaceEdge: '#091120',
    ventDotColor: 'rgba(148, 197, 255, 0.08)',
    linePrimary: 'rgba(56, 189, 248, 0.42)',
    lineSecondary: 'rgba(244, 63, 94, 0.34)',
    railOuter: '#131d2e',
    railInner: '#1e2c44',
    railTrim: 'rgba(148, 163, 184, 0.28)',
    p1Color: '#06b6d4',
    p1Glow: '#22d3ee',
    p2Color: '#f43f5e',
    p2Glow: '#fb7185',
    puckFill: '#f8fafc',
    puckRim: '#38bdf8',
    puckGlow: '#38bdf8',
  },
  proRink: {
    id: 'proRink',
    name: 'Pro Rink',
    subtitle: 'Authentic bright tournament ice',
    isLight: true,
    bgOuter: '#0a101b',
    surfaceCenter: '#f4f8fc',
    surfaceEdge: '#dfe9f4',
    ventDotColor: 'rgba(30, 58, 95, 0.095)',
    linePrimary: 'rgba(220, 38, 38, 0.42)',
    lineSecondary: 'rgba(37, 99, 235, 0.36)',
    railOuter: '#222b38',
    railInner: '#475569',
    railTrim: 'rgba(255, 255, 255, 0.38)',
    p1Color: '#0284c7',
    p1Glow: '#38bdf8',
    p2Color: '#e11d48',
    p2Glow: '#fb7185',
    puckFill: '#111827',
    puckRim: '#ef4444',
    puckGlow: '#ef4444',
  },
  sunsetSynth: {
    id: 'sunsetSynth',
    name: 'Sunset Synth',
    subtitle: 'Outrun violet & amber sparks',
    isLight: false,
    bgOuter: '#0c0615',
    surfaceCenter: '#1b1033',
    surfaceEdge: '#100921',
    ventDotColor: 'rgba(244, 114, 182, 0.085)',
    linePrimary: 'rgba(244, 114, 182, 0.45)',
    lineSecondary: 'rgba(251, 191, 36, 0.36)',
    railOuter: '#24143e',
    railInner: '#3b2163',
    railTrim: 'rgba(251, 191, 36, 0.34)',
    p1Color: '#f59e0b',
    p1Glow: '#fbbf24',
    p2Color: '#ec4899',
    p2Glow: '#f472b6',
    puckFill: '#fffbeb',
    puckRim: '#fbbf24',
    puckGlow: '#f472b6',
  },
  emeraldClub: {
    id: 'emeraldClub',
    name: 'Emerald Club',
    subtitle: 'Midnight lounge & brushed gold',
    isLight: false,
    bgOuter: '#060d0b',
    surfaceCenter: '#0d261f',
    surfaceEdge: '#081814',
    ventDotColor: 'rgba(52, 211, 153, 0.09)',
    linePrimary: 'rgba(16, 185, 129, 0.42)',
    lineSecondary: 'rgba(234, 179, 8, 0.36)',
    railOuter: '#14241e',
    railInner: '#213a31',
    railTrim: 'rgba(234, 179, 8, 0.38)',
    p1Color: '#10b981',
    p1Glow: '#34d399',
    p2Color: '#eab308',
    p2Glow: '#fde047',
    puckFill: '#f8fafc',
    puckRim: '#34d399',
    puckGlow: '#34d399',
  },
};

export function getTableTheme(id: TableThemeId): TableTheme {
  return TABLE_THEMES[id] ?? TABLE_THEMES.neonIce;
}

/**
 * Clamps a mallet strictly inside its legal table half and rounded corner walls.
 */
export function clampMalletPosition(
  side: PlayerSide,
  x: number,
  y: number,
  radius: number,
): Vec2 {
  const pad = radius + 2;
  const minX = side === 1 ? pad : CENTER_X + pad;
  const maxX = side === 1 ? CENTER_X - pad : TABLE_W - pad;
  let cx = Math.max(minX, Math.min(maxX, x));
  let cy = Math.max(pad, Math.min(TABLE_H - pad, y));

  // Respect rounded outer corners cleanly so mallets never clip outside the curved bumper
  const maxCornerDist = Math.max(4, CORNER_R - radius - 1);
  const corners: Vec2[] =
    side === 1
      ? [
          { x: CORNER_R, y: CORNER_R },
          { x: CORNER_R, y: TABLE_H - CORNER_R },
        ]
      : [
          { x: TABLE_W - CORNER_R, y: CORNER_R },
          { x: TABLE_W - CORNER_R, y: TABLE_H - CORNER_R },
        ];

  for (const c of corners) {
    const inCornerQuadX = side === 1 ? cx < c.x : cx > c.x;
    const inCornerQuadY = c.y < CENTER_Y ? cy < c.y : cy > c.y;
    if (inCornerQuadX && inCornerQuadY) {
      const dx = cx - c.x;
      const dy = cy - c.y;
      const d = Math.hypot(dx, dy);
      if (d > maxCornerDist && d > 1e-5) {
        cx = c.x + (dx / d) * maxCornerDist;
        cy = c.y + (dy / d) * maxCornerDist;
      }
    }
  }

  return { x: cx, y: cy };
}
