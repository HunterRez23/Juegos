import { JawKnuckle, PocketDef, RailSegment, TableTheme, TableThemeId } from './types';

// Exact 2:1 championship 9-foot tournament playing slate dimensions
export const PLAY_W = 1000;
export const PLAY_H = 500;
export const BALL_R = 14.2;
export const HEAD_STRING_X = 250; // Kitchen line (1/4 of table)
export const FOOT_SPOT_X = 750; // Rack apex spot (3/4 of table)
export const FOOT_SPOT_Y = 250;

export const RAIL_FRAME_PAD = 64; // Wooden rail + cushion thickness around slate

// Standard phenolic pool ball palette (Aramith Pro TV-inspired colors)
export const BALL_COLORS: Record<number, { color: string; stripe: boolean; label: string }> = {
  0: { color: '#f8f6ee', stripe: false, label: 'Cue' },
  1: { color: '#f5c518', stripe: false, label: '1' },
  2: { color: '#1d4ed8', stripe: false, label: '2' },
  3: { color: '#dc2626', stripe: false, label: '3' },
  4: { color: '#6d28d9', stripe: false, label: '4' },
  5: { color: '#ea580c', stripe: false, label: '5' },
  6: { color: '#15803d', stripe: false, label: '6' },
  7: { color: '#881337', stripe: false, label: '7' },
  8: { color: '#111318', stripe: false, label: '8' },
  9: { color: '#f5c518', stripe: true, label: '9' },
  10: { color: '#1d4ed8', stripe: true, label: '10' },
  11: { color: '#dc2626', stripe: true, label: '11' },
  12: { color: '#6d28d9', stripe: true, label: '12' },
  13: { color: '#ea580c', stripe: true, label: '13' },
  14: { color: '#15803d', stripe: true, label: '14' },
  15: { color: '#881337', stripe: true, label: '15' },
};

export const TABLE_THEMES: TableTheme[] = [
  {
    id: 'emerald',
    name: 'Championship Emerald',
    subtitle: 'Classic Simonis green & warm walnut',
    feltCenter: '#1b7a53',
    feltMid: '#136041',
    feltEdge: '#0b3c28',
    cushionInner: '#0d4c33',
    railWoodLight: '#7c4829',
    railWoodMid: '#552d17',
    railWoodDark: '#30170a',
    hardwareMetal: '#d4a64a',
    hardwareHighlight: '#f7dc94',
    diamondInlay: '#f5e7c1',
    lineColor: 'rgba(255, 255, 255, 0.22)',
  },
  {
    id: 'tourBlue',
    name: 'Pro Tour Blue',
    subtitle: 'TV tournament electric blue & matte ebony',
    feltCenter: '#1e6fb8',
    feltMid: '#15548f',
    feltEdge: '#0c345c',
    cushionInner: '#104476',
    railWoodLight: '#334155',
    railWoodMid: '#1e293b',
    railWoodDark: '#0f172a',
    hardwareMetal: '#cbd5e1',
    hardwareHighlight: '#f8fafc',
    diamondInlay: '#e2e8f0',
    lineColor: 'rgba(224, 242, 254, 0.24)',
  },
  {
    id: 'burgundy',
    name: 'Velvet Lounge',
    subtitle: 'Deep crimson baize & dark mahogany',
    feltCenter: '#8f2438',
    feltMid: '#6b1829',
    feltEdge: '#430d18',
    cushionInner: '#561220',
    railWoodLight: '#6b3224',
    railWoodMid: '#461d14',
    railWoodDark: '#260d08',
    hardwareMetal: '#d9a441',
    hardwareHighlight: '#fde68a',
    diamondInlay: '#fef3c7',
    lineColor: 'rgba(255, 235, 238, 0.2)',
  },
  {
    id: 'obsidian',
    name: 'Obsidian Carbon',
    subtitle: 'Modern midnight slate & brushed steel',
    feltCenter: '#2a3342',
    feltMid: '#1e2633',
    feltEdge: '#121821',
    cushionInner: '#18202c',
    railWoodLight: '#2c3440',
    railWoodMid: '#181e27',
    railWoodDark: '#0b0e14',
    hardwareMetal: '#94a3b8',
    hardwareHighlight: '#e2e8f0',
    diamondInlay: '#38bdf8',
    lineColor: 'rgba(56, 189, 248, 0.24)',
  },
];

export function getTableTheme(id: TableThemeId): TableTheme {
  return TABLE_THEMES.find((t) => t.id === id) ?? TABLE_THEMES[0];
}

// 6 Pocket definitions recessed flush into the mitered rail corners and side pockets
export const POCKETS: PocketDef[] = [
  { id: 0, x: -13, y: -13, dropRadius: 26.2, visualRadius: 25, isCorner: true, label: 'Top-Left' },
  { id: 1, x: PLAY_W / 2, y: -21, dropRadius: 25.2, visualRadius: 23, isCorner: false, label: 'Top-Side' },
  { id: 2, x: PLAY_W + 13, y: -13, dropRadius: 26.2, visualRadius: 25, isCorner: true, label: 'Top-Right' },
  { id: 3, x: -13, y: PLAY_H + 13, dropRadius: 26.2, visualRadius: 25, isCorner: true, label: 'Bottom-Left' },
  { id: 4, x: PLAY_W / 2, y: PLAY_H + 21, dropRadius: 25.2, visualRadius: 23, isCorner: false, label: 'Bottom-Side' },
  { id: 5, x: PLAY_W + 13, y: PLAY_H + 13, dropRadius: 26.2, visualRadius: 25, isCorner: true, label: 'Bottom-Right' },
];

// Cushion mouth gaps where rubber rails meet the mitered pocket jaws (exact tangent to pocket circles!)
export const CORNER_GAP = 35;
export const SIDE_GAP = 27;
export const CUSHION_DEPTH = 22;

function makeRail(x1: number, y1: number, x2: number, y2: number, inwardHintX: number, inwardHintY: number, isJawWall = false): RailSegment {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  let nx = -dy / len;
  let ny = dx / len;
  if (nx * inwardHintX + ny * inwardHintY < 0) {
    nx = -nx;
    ny = -ny;
  }
  return { x1, y1, x2, y2, nx, ny, isJawWall };
}

/**
 * 6 main rubber cushions + 12 angled pocket throat jaws tangent to the recessed pocket circles.
 */
export const RAIL_SEGMENTS: RailSegment[] = [
  // Main 6 straight cushions
  makeRail(CORNER_GAP, 0, PLAY_W / 2 - SIDE_GAP, 0, 0, 1),
  makeRail(PLAY_W / 2 + SIDE_GAP, 0, PLAY_W - CORNER_GAP, 0, 0, 1),
  makeRail(CORNER_GAP, PLAY_H, PLAY_W / 2 - SIDE_GAP, PLAY_H, 0, -1),
  makeRail(PLAY_W / 2 + SIDE_GAP, PLAY_H, PLAY_W - CORNER_GAP, PLAY_H, 0, -1),
  makeRail(0, CORNER_GAP, 0, PLAY_H - CORNER_GAP, 1, 0),
  makeRail(PLAY_W, CORNER_GAP, PLAY_W, PLAY_H - CORNER_GAP, -1, 0),

  // Corner pocket angled throat walls (meeting circle (-13, -13, r=25) cleanly at ~10.3, -22)
  // Top-Left
  makeRail(CORNER_GAP, 0, 10, -CUSHION_DEPTH, -1, 1, true),
  makeRail(0, CORNER_GAP, -CUSHION_DEPTH, 10, 1, -1, true),
  // Top-Right
  makeRail(PLAY_W - CORNER_GAP, 0, PLAY_W - 10, -CUSHION_DEPTH, 1, 1, true),
  makeRail(PLAY_W, CORNER_GAP, PLAY_W + CUSHION_DEPTH, 10, -1, -1, true),
  // Bottom-Left
  makeRail(CORNER_GAP, PLAY_H, 10, PLAY_H + CUSHION_DEPTH, -1, -1, true),
  makeRail(0, PLAY_H - CORNER_GAP, -CUSHION_DEPTH, PLAY_H - 10, 1, 1, true),
  // Bottom-Right
  makeRail(PLAY_W - CORNER_GAP, PLAY_H, PLAY_W - 10, PLAY_H + CUSHION_DEPTH, 1, -1, true),
  makeRail(PLAY_W, PLAY_H - CORNER_GAP, PLAY_W + CUSHION_DEPTH, PLAY_H - 10, -1, 1, true),

  // Side pocket angled throat walls (meeting circle (500, -21, r=23) tangentially at +-23, -21)
  // Top-Side
  makeRail(PLAY_W / 2 - SIDE_GAP, 0, PLAY_W / 2 - 23, -CUSHION_DEPTH, 1, 0.2, true),
  makeRail(PLAY_W / 2 + SIDE_GAP, 0, PLAY_W / 2 + 23, -CUSHION_DEPTH, -1, 0.2, true),
  // Bottom-Side
  makeRail(PLAY_W / 2 - SIDE_GAP, PLAY_H, PLAY_W / 2 - 23, PLAY_H + CUSHION_DEPTH, 1, -0.2, true),
  makeRail(PLAY_W / 2 + SIDE_GAP, PLAY_H, PLAY_W / 2 + 23, PLAY_H + CUSHION_DEPTH, -1, -0.2, true),
];

// Rounded jaw vertices are handled natively by exact capsule-endpoint collision on RAIL_SEGMENTS
// (avoiding protruding speed-bumps along straight rails and duplicate double-colliders).
export const JAW_KNUCKLES: JawKnuckle[] = [];
