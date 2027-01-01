import {
  BoostZone,
  BumperDef,
  DeckRect,
  HoleDef,
  MoverDef,
  PortalPair,
  RectZone,
  WallSegment,
  WorldId,
  WorldThemeDef,
} from './types';

export const WORLD_THEMES: Record<WorldId, WorldThemeDef> = {
  meadows: {
    id: 'meadows',
    name: 'Emerald Meadows',
    subtitle: 'Classic resort greens, cedar rails & spinning windmills',
    badge: 'WORLD 1 · CLASSIC',
    skyTop: '#0f2838',
    skyBottom: '#1c4f57',
    fogColor: '#163d47',
    ambientLight: 0.72,
    sunColor: 0xfff6dc,
    turfPrimary: '#249454',
    turfStripe: '#1e7e46',
    wallColor: '#7c4a26',
    wallCapColor: '#a66b3c',
    bankAccent: '#e2b659',
    waterColor: '#1687a7',
    waterDeep: '#0a4b63',
    sandColor: '#e9d39c',
    accentHex: '#10b981',
    accentCss: '#10b981',
    propStyle: 'meadows',
  },
  sahara: {
    id: 'sahara',
    name: 'Sahara Dunes',
    subtitle: 'Sun-baked temple sandstone, deep bunkers & oasis portals',
    badge: 'WORLD 2 · DESERT',
    skyTop: '#311a18',
    skyBottom: '#7c4222',
    fogColor: '#5c311d',
    ambientLight: 0.75,
    sunColor: 0xffe4b5,
    turfPrimary: '#948636',
    turfStripe: '#7f732c',
    wallColor: '#b87644',
    wallCapColor: '#d99b66',
    bankAccent: '#fbbf24',
    waterColor: '#0ea5a4',
    waterDeep: '#0f5c63',
    sandColor: '#f3cb85',
    accentHex: '#f59e0b',
    accentCss: '#f59e0b',
    propStyle: 'sahara',
  },
  cyberputt: {
    id: 'cyberputt',
    name: 'Neon Cyberputt',
    subtitle: 'Glow rails, turbo boost strips, pinball bumpers & warps',
    badge: 'WORLD 3 · NEON',
    skyTop: '#060718',
    skyBottom: '#190e38',
    fogColor: '#100a26',
    ambientLight: 0.58,
    sunColor: 0x93c5fd,
    turfPrimary: '#131d36',
    turfStripe: '#0d1529',
    wallColor: '#1e1b4b',
    wallCapColor: '#22d3ee',
    bankAccent: '#f43f5e',
    waterColor: '#3b0764',
    waterDeep: '#1e0536',
    sandColor: '#4c1d95',
    accentHex: '#22d3ee',
    accentCss: '#22d3ee',
    isNeon: true,
    propStyle: 'cyberputt',
  },
  pirates: {
    id: 'pirates',
    name: "Pirate's Cove",
    subtitle: 'Island bridges, cannon bumpers, harbor currents & caves',
    badge: 'WORLD 4 · COVE',
    skyTop: '#0a1f33',
    skyBottom: '#174f63',
    fogColor: '#123d4f',
    ambientLight: 0.72,
    sunColor: 0xffefc9,
    turfPrimary: '#1f8a65',
    turfStripe: '#187051',
    wallColor: '#5c3c24',
    wallCapColor: '#825736',
    bankAccent: '#f59e0b',
    waterColor: '#0891b2',
    waterDeep: '#083344',
    sandColor: '#ead099',
    accentHex: '#f43f5e',
    accentCss: '#f43f5e',
    propStyle: 'pirates',
  },
};

export const WORLD_ORDER: WorldId[] = ['meadows', 'sahara', 'cyberputt', 'pirates'];

/** Helper: builds 4 perimeter walls around a rectangle, skipping open sides (`n`, `s`, `w`, `e`). */
function rectWalls(
  cx: number,
  cz: number,
  w: number,
  d: number,
  open: Partial<Record<'n' | 's' | 'w' | 'e', boolean>> = {},
): WallSegment[] {
  const x1 = cx - w / 2;
  const x2 = cx + w / 2;
  const z1 = cz - d / 2;
  const z2 = cz + d / 2;
  const out: WallSegment[] = [];
  if (!open.n) out.push({ x1, z1, x2, z2: z1 });
  if (!open.s) out.push({ x1, z1: z2, x2, z2 });
  if (!open.w) out.push({ x1, z1, x2: x1, z2 });
  if (!open.e) out.push({ x1: x2, z1, x2, z2 });
  return out;
}

/** Helper: builds a clean 90-degree L-shaped course from bottom-left (0, 6) -> top-left -> top-right! */
function buildLShape(opts: {
  leg1W: number;
  leg1D: number;
  leg2W: number;
  leg2D: number;
  turnDir: 'right' | 'left';
  chamfer?: number;
}): { decks: DeckRect[]; walls: WallSegment[] } {
  const { leg1W, leg1D, leg2W, leg2D, turnDir, chamfer = 1.2 } = opts;
  const hw1 = leg1W / 2;
  const topZ = -leg1D / 2;
  const botZ = leg1D / 2;
  const deck1: DeckRect = { x: 0, z: 0, w: leg1W, d: leg1D };
  const s = turnDir === 'right' ? 1 : -1;
  const leg2X = s * (hw1 + leg2W / 2);
  const leg2Z = topZ + leg2D / 2;
  const deck2: DeckRect = { x: leg2X, z: leg2Z, w: leg2W, d: leg2D };

  const outerX = -s * hw1;
  const innerX = s * hw1;
  const farX = s * (hw1 + leg2W);
  const leg2BotZ = topZ + leg2D;

  const walls: WallSegment[] = [
    // Bottom of leg 1
    { x1: -hw1, z1: botZ, x2: hw1, z2: botZ },
    // Outer vertical wall of leg 1 up to chamfer
    { x1: outerX, z1: botZ, x2: outerX, z2: topZ + chamfer },
    // Inner vertical wall of leg 1 up to leg2 bottom
    { x1: innerX, z1: botZ, x2: innerX, z2: leg2BotZ },
    // Angled outer bank corner!
    {
      x1: outerX,
      z1: topZ + chamfer,
      x2: outerX + s * chamfer,
      z2: topZ,
      isBank: true,
    },
    // Top long wall from chamfer to far end
    { x1: outerX + s * chamfer, z1: topZ, x2: farX, z2: topZ },
    // Far end wall of leg 2
    { x1: farX, z1: topZ, x2: farX, z2: leg2BotZ },
    // Bottom wall of leg 2
    { x1: innerX, z1: leg2BotZ, x2: farX, z2: leg2BotZ },
  ];

  return { decks: [deck1, deck2], walls };
}

/** Helper: builds a clean S-curve / chicane (south leg -> middle bridge -> north leg). */
function buildZShape(opts: {
  corridorW: number;
  shiftX: number;
  totalD: number;
}): { decks: DeckRect[]; walls: WallSegment[] } {
  const { corridorW, shiftX, totalD } = opts;
  const hw = corridorW / 2;
  const segD = totalD / 3;
  const zTop = -totalD / 2;
  const zMid1 = -segD / 2;
  const zMid2 = segD / 2;
  const zBot = totalD / 2;

  const d1: DeckRect = { x: 0, z: (zMid2 + zBot) / 2, w: corridorW, d: segD };
  const dMid: DeckRect = {
    x: shiftX / 2,
    z: 0,
    w: Math.abs(shiftX) + corridorW,
    d: segD,
  };
  const d2: DeckRect = { x: shiftX, z: (zTop + zMid1) / 2, w: corridorW, d: segD };

  const left1 = -hw;
  const right1 = hw;
  const left2 = shiftX - hw;
  const right2 = shiftX + hw;
  const minX = Math.min(left1, left2);
  const maxX = Math.max(right1, right2);

  const walls: WallSegment[] = [
    // South end & sides
    { x1: left1, z1: zBot, x2: right1, z2: zBot },
    { x1: left1, z1: zBot, x2: left1, z2: shiftX > 0 ? zMid1 : zMid2 },
    { x1: right1, z1: zBot, x2: right1, z2: shiftX > 0 ? zMid2 : zMid1 },
    // North end & sides
    { x1: left2, z1: zTop, x2: right2, z2: zTop },
    { x1: left2, z1: zTop, x2: left2, z2: shiftX > 0 ? zMid1 : zMid2 },
    { x1: right2, z1: zTop, x2: right2, z2: shiftX > 0 ? zMid2 : zMid1 },
    // Horizontal middle connector walls
    ...(shiftX > 0
      ? [
          { x1: minX, z1: zMid1, x2: left2, z2: zMid1 },
          { x1: right1, z1: zMid2, x2: maxX, z2: zMid2 },
          // 45° bank deflectors on the outer elbows!
          { x1: left1, z1: zMid1 + 0.9, x2: left1 + 0.9, z2: zMid1, isBank: true },
          { x1: right2, z1: zMid2 - 0.9, x2: right2 - 0.9, z2: zMid2, isBank: true },
        ]
      : [
          { x1: right2, z1: zMid1, x2: maxX, z2: zMid1 },
          { x1: minX, z1: zMid2, x2: left1, z2: zMid2 },
          { x1: right1, z1: zMid1 + 0.9, x2: right1 - 0.9, z2: zMid1, isBank: true },
          { x1: left2, z1: zMid2 - 0.9, x2: left2 + 0.9, z2: zMid2, isBank: true },
        ]),
  ];

  return { decks: [d1, dMid, d2], walls };
}

function makeHole(
  partial: Omit<
    HoleDef,
    'sandZones' | 'waterZones' | 'boostZones' | 'bumpers' | 'movers' | 'portals'
  > & {
    sandZones?: RectZone[];
    waterZones?: RectZone[];
    boostZones?: BoostZone[];
    bumpers?: BumperDef[];
    movers?: MoverDef[];
    portals?: PortalPair[];
  },
): HoleDef {
  return {
    sandZones: [],
    waterZones: [],
    boostZones: [],
    bumpers: [],
    movers: [],
    portals: [],
    ...partial,
  };
}

// ============================================================================
// WORLD 1: EMERALD MEADOWS (9 Handcrafted Classic Resort Holes)
// ============================================================================
const MEADOWS_HOLES: HoleDef[] = [
  // Hole 1: Clean warm-up with gentle decorative center bank split
  makeHole({
    index: 0,
    worldId: 'meadows',
    name: 'Garden Welcome',
    par: 2,
    tip: 'Smooth straight putt or gently bank past the cedar post.',
    tee: { x: 0, z: 4.5 },
    cup: { x: 0, z: -4.5 },
    decks: [{ x: 0, z: 0, w: 4.4, d: 11.4 }],
    walls: [
      ...rectWalls(0, 0, 4.4, 11.4),
      { x1: -0.65, z1: 0, x2: 0.65, z2: 0, isBank: true },
    ],
    bumpers: [{ x: -1.35, z: -1.8, r: 0.34 }, { x: 1.35, z: -1.8, r: 0.34 }],
  }),

  // Hole 2: Classic 90-degree Bank Corner
  (() => {
    const g = buildLShape({ leg1W: 3.6, leg1D: 9.6, leg2W: 6.2, leg2D: 3.6, turnDir: 'right', chamfer: 1.4 });
    return makeHole({
      index: 1,
      worldId: 'meadows',
      name: 'Cedar Bank Corner',
      par: 2,
      tip: 'Aim right at the angled gold bank board for a clean hole-in-one line!',
      tee: { x: 0, z: 3.5 },
      cup: { x: 6.4, z: -3.0 },
      decks: g.decks,
      walls: g.walls,
      sandZones: [{ x: 3.4, z: -1.75, w: 2.0, d: 1.0 }],
    });
  })(),

  // Hole 3: Classic Spinning Windmill
  makeHole({
    index: 2,
    worldId: 'meadows',
    name: 'Old Mill Crossing',
    par: 3,
    tip: 'Time your shot between the rotating windmill blades.',
    tee: { x: 0, z: 5.2 },
    cup: { x: 0, z: -5.2 },
    decks: [{ x: 0, z: 0, w: 4.8, d: 13.0 }],
    walls: [
      ...rectWalls(0, 0, 4.8, 13.0),
      // Side walls funneling into the windmill tunnel
      { x1: -2.4, z1: 0, x2: -1.15, z2: 0 },
      { x1: 1.15, z1: 0, x2: 2.4, z2: 0 },
    ],
    movers: [
      { id: 'w1', kind: 'windmill', x: 0, z: 0.15, halfW: 1.15, halfD: 0.16, speed: 1.65, phase: 0 },
    ],
    sandZones: [{ x: -1.55, z: -3.6, w: 1.2, d: 2.0 }, { x: 1.55, z: -3.6, w: 1.2, d: 2.0 }],
  }),

  // Hole 4: Over the Hill (Real 3D Ramp Up -> Plateau -> Ramp Down!)
  makeHole({
    index: 3,
    worldId: 'meadows',
    name: 'Emerald Ridge',
    par: 3,
    tip: 'Give it firm speed to crest the hill — too soft and gravity rolls you back!',
    tee: { x: 0, z: 6.2 },
    cup: { x: 0, z: -6.2 },
    decks: [
      { x: 0, z: 5.0, w: 4.4, d: 4.4, yStart: 0, yEnd: 0 },
      { x: 0, z: 1.4, w: 4.4, d: 2.8, yStart: 0, yEnd: 0.72, slopeDir: '-z' },
      { x: 0, z: -1.1, w: 4.4, d: 2.2, yStart: 0.72, yEnd: 0.72 },
      { x: 0, z: -3.4, w: 4.4, d: 2.4, yStart: 0.72, yEnd: 0.18, slopeDir: '-z' },
      { x: 0, z: -6.1, w: 4.4, d: 3.0, yStart: 0.18, yEnd: 0.18 },
    ],
    walls: [
      ...rectWalls(0, -0.2, 4.4, 14.8),
      { x1: -2.2, z1: -6.6, x2: -1.2, z2: -7.6, isBank: true },
      { x1: 2.2, z1: -6.6, x2: 1.2, z2: -7.6, isBank: true },
    ],
    bumpers: [{ x: 0, z: -1.1, r: 0.42 }],
  }),

  // Hole 5: Split Koi Pond Island
  makeHole({
    index: 4,
    worldId: 'meadows',
    name: 'Twin Koi Bridges',
    par: 3,
    tip: 'Pick the left or right stone lane around the central koi pond!',
    tee: { x: 0, z: 5.8 },
    cup: { x: 0, z: -5.8 },
    decks: [{ x: 0, z: 0, w: 6.2, d: 14.0 }],
    walls: [
      ...rectWalls(0, 0, 6.2, 14.0),
      // Angled bow divider in front of pond
      { x1: 0, z1: 2.8, x2: -1.15, z2: 1.7, isBank: true },
      { x1: 0, z1: 2.8, x2: 1.15, z2: 1.7, isBank: true },
    ],
    waterZones: [{ x: 0, z: -0.3, w: 2.4, d: 4.4 }],
    movers: [
      { id: 's1', kind: 'slider', x: -2.15, z: -0.3, halfW: 0.48, halfD: 0.16, moveX: 0.45, moveZ: 0, speed: 1.8, phase: 0 },
      { id: 's2', kind: 'slider', x: 2.15, z: -0.3, halfW: 0.48, halfD: 0.16, moveX: 0.45, moveZ: 0, speed: 1.8, phase: Math.PI },
    ],
  }),

  // Hole 6: S-Curve Meadow Chicane
  (() => {
    const g = buildZShape({ corridorW: 3.4, shiftX: 5.6, totalD: 12.6 });
    return makeHole({
      index: 5,
      worldId: 'meadows',
      name: 'Willow Chicane',
      par: 3,
      tip: 'Use the angled bank corners to bounce smoothly through the S-bend.',
      tee: { x: 0, z: 5.0 },
      cup: { x: 5.6, z: -5.0 },
      decks: g.decks,
      walls: g.walls,
      bumpers: [{ x: 2.8, z: 0, r: 0.45 }],
      sandZones: [{ x: 5.6, z: -2.2, w: 1.6, d: 1.1 }],
    });
  })(),

  // Hole 7: Pinball Meadow Bowl
  makeHole({
    index: 6,
    worldId: 'meadows',
    name: 'Acorn Pinball',
    par: 3,
    tip: 'Thread the bumpers or ricochet off the side banks to drop softly into the cup.',
    tee: { x: 0, z: 5.5 },
    cup: { x: 0, z: -5.3 },
    decks: [{ x: 0, z: 0, w: 6.4, d: 13.4 }],
    walls: [
      ...rectWalls(0, 0, 6.4, 13.4),
      { x1: -3.2, z1: -5.3, x2: -1.8, z2: -6.7, isBank: true },
      { x1: 3.2, z1: -5.3, x2: 1.8, z2: -6.7, isBank: true },
    ],
    bumpers: [
      { x: 0, z: 1.6, r: 0.48 },
      { x: -1.55, z: 0.1, r: 0.46 },
      { x: 1.55, z: 0.1, r: 0.46 },
      { x: -0.95, z: -2.1, r: 0.42 },
      { x: 0.95, z: -2.1, r: 0.42 },
    ],
    boostZones: [{ x: 0, z: 3.5, w: 1.4, d: 1.6, dirX: 0, dirZ: -1, strength: 5.5 }],
  }),

  // Hole 8: Elevated Green + Portal Shortcut
  makeHole({
    index: 7,
    worldId: 'meadows',
    name: 'Fairy Ring Warp',
    par: 3,
    tip: 'Roll into the emerald portal on the left to warp straight onto the upper plateau!',
    tee: { x: 0, z: 5.6 },
    cup: { x: 0, z: -5.4 },
    decks: [
      { x: 0, z: 3.5, w: 5.6, d: 6.6, yStart: 0, yEnd: 0 },
      { x: 1.55, z: -0.9, w: 2.5, d: 2.2, yStart: 0, yEnd: 0.65, slopeDir: '-z' },
      { x: 0, z: -4.4, w: 5.6, d: 4.8, yStart: 0.65, yEnd: 0.65 },
    ],
    walls: [
      ...rectWalls(0, 3.5, 5.6, 6.6, { n: true }),
      { x1: -2.8, z1: 0.2, x2: 0.3, z2: 0.2 },
      { x1: 0.3, z1: 0.2, x2: 0.3, z2: -2.0 },
      { x1: 2.8, z1: 0.2, x2: 2.8, z2: -2.0 },
      ...rectWalls(0, -4.4, 5.6, 4.8, { s: true }),
      { x1: -2.8, z1: -2.0, x2: 0.3, z2: -2.0 },
    ],
    portals: [{ id: 'm8', ax: -1.65, az: 1.4, bx: -1.65, bz: -3.5, r: 0.44, color: '#34d399' }],
    sandZones: [{ x: 1.55, z: -4.6, w: 1.5, d: 1.8 }],
  }),

  // Hole 9: Meadows Championship Finale (Double Slope + Windmill + Slider!)
  makeHole({
    index: 8,
    worldId: 'meadows',
    name: 'Grand Pavilion Finale',
    par: 4,
    tip: 'Clear the sliding gate, climb the terrace, and beat the final windmill for Birdie!',
    tee: { x: 0, z: 7.4 },
    cup: { x: 0, z: -7.2 },
    decks: [
      { x: 0, z: 5.4, w: 5.6, d: 6.2, yStart: 0, yEnd: 0 },
      { x: 0, z: 1.1, w: 4.2, d: 2.4, yStart: 0, yEnd: 0.6, slopeDir: '-z' },
      { x: 0, z: -4.4, w: 5.8, d: 8.6, yStart: 0.6, yEnd: 0.6 },
    ],
    walls: [
      ...rectWalls(0, 5.4, 5.6, 6.2, { n: true }),
      { x1: -2.8, z1: 2.3, x2: -2.1, z2: 2.3 },
      { x1: 2.1, z1: 2.3, x2: 2.8, z2: 2.3 },
      { x1: -2.1, z1: 2.3, x2: -2.1, z2: -0.1 },
      { x1: 2.1, z1: 2.3, x2: 2.1, z2: -0.1 },
      ...rectWalls(0, -4.4, 5.8, 8.6, { s: true }),
      { x1: -2.9, z1: -0.1, x2: -2.1, z2: -0.1 },
      { x1: 2.1, z1: -0.1, x2: 2.9, z2: -0.1 },
      { x1: -2.9, z1: -7.5, x2: -1.7, z2: -8.7, isBank: true },
      { x1: 2.9, z1: -7.5, x2: 1.7, z2: -8.7, isBank: true },
    ],
    movers: [
      { id: 'f1', kind: 'slider', x: 0, z: 3.7, halfW: 1.0, halfD: 0.16, moveX: 1.45, moveZ: 0, speed: 1.7, phase: 0 },
      { id: 'f2', kind: 'windmill', x: 0, z: -3.2, halfW: 1.25, halfD: 0.16, speed: 1.85, phase: 0.7 },
    ],
    sandZones: [{ x: -2.0, z: -5.6, w: 1.3, d: 2.2 }, { x: 2.0, z: -5.6, w: 1.3, d: 2.2 }],
  }),
];

// ============================================================================
// WORLD 2: SAHARA DUNES (9 Handcrafted Desert Temple Holes)
// ============================================================================
const SAHARA_HOLES: HoleDef[] = [
  makeHole({
    index: 0,
    worldId: 'sahara',
    name: 'Sun Gate Approach',
    par: 2,
    tip: 'Avoid the soft golden sand bunkers flanking the runway.',
    tee: { x: 0, z: 5.0 },
    cup: { x: 0, z: -5.0 },
    decks: [{ x: 0, z: 0, w: 5.0, d: 12.6 }],
    walls: rectWalls(0, 0, 5.0, 12.6),
    sandZones: [
      { x: -1.45, z: 1.0, w: 1.7, d: 2.8 },
      { x: 1.45, z: -1.4, w: 1.7, d: 2.8 },
    ],
    bumpers: [{ x: 0, z: -0.2, r: 0.36 }],
  }),

  (() => {
    const g = buildLShape({ leg1W: 3.6, leg1D: 10.0, leg2W: 6.4, leg2D: 3.6, turnDir: 'left', chamfer: 1.5 });
    return makeHole({
      index: 1,
      worldId: 'sahara',
      name: 'Mirage Elbow',
      par: 3,
      tip: 'Ride the boost carpet into the sandstone bank to clear the oasis bunker!',
      tee: { x: 0, z: 3.6 },
      cup: { x: -6.6, z: -3.2 },
      decks: g.decks,
      walls: g.walls,
      boostZones: [{ x: 0, z: 0.6, w: 1.4, d: 2.2, dirX: 0, dirZ: -1, strength: 6.5 }],
      sandZones: [{ x: -3.4, z: -3.2, w: 2.2, d: 1.6 }],
    });
  })(),

  makeHole({
    index: 2,
    worldId: 'sahara',
    name: 'Pyramid Ramp',
    par: 3,
    tip: 'Climb the steep stepped pyramid slope — aim center to avoid the side traps.',
    tee: { x: 0, z: 6.2 },
    cup: { x: 0, z: -5.8 },
    decks: [
      { x: 0, z: 5.0, w: 4.8, d: 4.2, yStart: 0, yEnd: 0 },
      { x: 0, z: 1.2, w: 4.8, d: 3.4, yStart: 0, yEnd: 0.92, slopeDir: '-z' },
      { x: 0, z: -1.6, w: 4.8, d: 2.2, yStart: 0.92, yEnd: 0.92 },
      { x: 0, z: -4.9, w: 4.8, d: 4.4, yStart: 0.92, yEnd: 0.35, slopeDir: '-z' },
    ],
    walls: rectWalls(0, 0, 4.8, 14.2),
    sandZones: [{ x: -1.6, z: -1.6, w: 1.2, d: 1.8 }, { x: 1.6, z: -1.6, w: 1.2, d: 1.8 }],
  }),

  makeHole({
    index: 3,
    worldId: 'sahara',
    name: 'Oasis Twin Gates',
    par: 3,
    tip: 'Slip past the sandstone sliding doors without touching the oasis pool.',
    tee: { x: 0, z: 5.8 },
    cup: { x: 0, z: -5.8 },
    decks: [{ x: 0, z: 0, w: 6.2, d: 14.0 }],
    walls: rectWalls(0, 0, 6.2, 14.0),
    waterZones: [
      { x: -1.9, z: 0.2, w: 1.8, d: 3.4 },
      { x: 1.9, z: 0.2, w: 1.8, d: 3.4 },
    ],
    movers: [
      { id: 'sg1', kind: 'slider', x: 0, z: 2.7, halfW: 0.95, halfD: 0.18, moveX: 1.6, moveZ: 0, speed: 1.9, phase: 0 },
      { id: 'sg2', kind: 'slider', x: 0, z: -2.4, halfW: 0.95, halfD: 0.18, moveX: 1.6, moveZ: 0, speed: 1.9, phase: Math.PI },
    ],
  }),

  makeHole({
    index: 4,
    worldId: 'sahara',
    name: 'Sphinx Portal',
    par: 3,
    tip: 'Two temple portals wait ahead — the left warp drops closer to the pin!',
    tee: { x: 0, z: 5.4 },
    cup: { x: 0, z: -5.6 },
    decks: [
      { x: 0, z: 3.4, w: 5.4, d: 6.4 },
      { x: 0, z: -4.2, w: 5.4, d: 5.2 },
    ],
    walls: [
      ...rectWalls(0, 3.4, 5.4, 6.4),
      ...rectWalls(0, -4.2, 5.4, 5.2),
    ],
    portals: [
      { id: 'sp1', ax: -1.5, az: 1.4, bx: -1.5, bz: -3.2, r: 0.46, color: '#fbbf24' },
      { id: 'sp2', ax: 1.5, az: 1.4, bx: 1.6, bz: -2.4, r: 0.46, color: '#38bdf8' },
    ],
    sandZones: [{ x: 1.3, z: -4.2, w: 1.8, d: 1.6 }],
    bumpers: [{ x: 0, z: 2.8, r: 0.42 }],
  }),

  (() => {
    const g = buildZShape({ corridorW: 3.6, shiftX: -6.0, totalD: 13.2 });
    return makeHole({
      index: 5,
      worldId: 'sahara',
      name: 'Canyon Switchback',
      par: 3,
      tip: 'Use the gold bank walls and stay tight around the canyon spinner.',
      tee: { x: 0, z: 5.2 },
      cup: { x: -6.0, z: -5.2 },
      decks: g.decks,
      walls: g.walls,
      movers: [
        { id: 'cs1', kind: 'spinner', x: -3.0, z: 0, halfW: 1.25, halfD: 0.16, speed: 1.75, phase: 0 },
      ],
      sandZones: [{ x: -6.0, z: -2.2, w: 1.7, d: 1.2 }],
    });
  })(),

  makeHole({
    index: 6,
    worldId: 'sahara',
    name: 'Dune Bowl',
    par: 3,
    tip: 'Banked side slopes funnel your ball into the central sunken oasis green!',
    tee: { x: 0, z: 6.0 },
    cup: { x: 0, z: -5.4 },
    decks: [
      { x: 0, z: 4.9, w: 6.0, d: 4.4, yStart: 0.35, yEnd: 0.35 },
      { x: -1.9, z: 0.2, w: 2.2, d: 5.0, yStart: 0.62, yEnd: 0.0, slopeDir: '+x' },
      { x: 0, z: 0.2, w: 1.6, d: 5.0, yStart: 0.0, yEnd: 0.0 },
      { x: 1.9, z: 0.2, w: 2.2, d: 5.0, yStart: 0.0, yEnd: 0.62, slopeDir: '+x' },
      { x: 0, z: -4.7, w: 6.0, d: 4.8, yStart: 0.0, yEnd: 0.0 },
    ],
    walls: rectWalls(0, 0, 6.0, 14.2),
    bumpers: [{ x: -1.2, z: -3.2, r: 0.42 }, { x: 1.2, z: -3.2, r: 0.42 }],
    sandZones: [{ x: 0, z: 0.4, w: 1.3, d: 2.2 }],
  }),

  makeHole({
    index: 7,
    worldId: 'sahara',
    name: 'Scarab Pinball',
    par: 3,
    tip: 'Bounce through the temple pillars with a turbo launch!',
    tee: { x: 0, z: 5.8 },
    cup: { x: 0, z: -5.6 },
    decks: [{ x: 0, z: 0, w: 6.4, d: 14.0 }],
    walls: [
      ...rectWalls(0, 0, 6.4, 14.0),
      { x1: -3.2, z1: -5.4, x2: -1.6, z2: -7.0, isBank: true },
      { x1: 3.2, z1: -5.4, x2: 1.6, z2: -7.0, isBank: true },
    ],
    boostZones: [{ x: 0, z: 3.7, w: 1.6, d: 1.8, dirX: 0, dirZ: -1, strength: 7.0 }],
    bumpers: [
      { x: -1.6, z: 1.2, r: 0.48, color: '#f59e0b' },
      { x: 1.6, z: 1.2, r: 0.48, color: '#f59e0b' },
      { x: 0, z: -0.6, r: 0.55, color: '#fbbf24' },
      { x: -1.5, z: -2.6, r: 0.45, color: '#f59e0b' },
      { x: 1.5, z: -2.6, r: 0.45, color: '#f59e0b' },
    ],
    waterZones: [{ x: -2.5, z: -0.6, w: 1.0, d: 2.4 }, { x: 2.5, z: -0.6, w: 1.0, d: 2.4 }],
  }),

  makeHole({
    index: 8,
    worldId: 'sahara',
    name: 'Pharaoh Sanctuary',
    par: 4,
    tip: 'Warp past the chasm, crest the golden ramp, and slip past the final guardian!',
    tee: { x: 0, z: 6.8 },
    cup: { x: 0, z: -7.0 },
    decks: [
      { x: 0, z: 5.0, w: 5.2, d: 5.4, yStart: 0, yEnd: 0 },
      { x: 0, z: -0.2, w: 5.4, d: 4.0, yStart: 0, yEnd: 0 },
      { x: 0, z: -3.5, w: 4.4, d: 2.6, yStart: 0, yEnd: 0.68, slopeDir: '-z' },
      { x: 0, z: -6.8, w: 5.6, d: 4.0, yStart: 0.68, yEnd: 0.68 },
    ],
    walls: [
      ...rectWalls(0, 5.0, 5.2, 5.4),
      ...rectWalls(0, -0.2, 5.4, 4.0, { n: true }),
      { x1: -2.7, z1: -2.2, x2: -2.2, z2: -2.2 },
      { x1: 2.2, z1: -2.2, x2: 2.7, z2: -2.2 },
      { x1: -2.2, z1: -2.2, x2: -2.2, z2: -4.8 },
      { x1: 2.2, z1: -2.2, x2: 2.2, z2: -4.8 },
      ...rectWalls(0, -6.8, 5.6, 4.0, { s: true }),
      { x1: -2.8, z1: -4.8, x2: -2.2, z2: -4.8 },
      { x1: 2.2, z1: -4.8, x2: 2.8, z2: -4.8 },
    ],
    portals: [{ id: 'ph9', ax: 0, az: 3.3, bx: 0, bz: 0.9, r: 0.48, color: '#fbbf24' }],
    movers: [
      { id: 'pm1', kind: 'slider', x: 0, z: -5.4, halfW: 0.95, halfD: 0.16, moveX: 1.5, moveZ: 0, speed: 2.0, phase: 0 },
    ],
    sandZones: [{ x: -1.8, z: -0.6, w: 1.3, d: 2.0 }, { x: 1.8, z: -0.6, w: 1.3, d: 2.0 }],
  }),
];

// ============================================================================
// WORLD 3: NEON CYBERPUTT (9 Handcrafted Synthwave Glow Holes)
// ============================================================================
const CYBERPUTT_HOLES: HoleDef[] = [
  makeHole({
    index: 0,
    worldId: 'cyberputt',
    name: 'Hyperdrive Strip',
    par: 2,
    tip: 'Tap gently onto the cyan turbo pad — let the accelerator carry it home!',
    tee: { x: 0, z: 5.5 },
    cup: { x: 0, z: -5.5 },
    decks: [{ x: 0, z: 0, w: 4.4, d: 13.4 }],
    walls: rectWalls(0, 0, 4.4, 13.4),
    boostZones: [{ x: 0, z: 1.5, w: 1.6, d: 3.0, dirX: 0, dirZ: -1, strength: 8.0 }],
    bumpers: [{ x: -1.4, z: -2.2, r: 0.36, color: '#f43f5e' }, { x: 1.4, z: -2.2, r: 0.36, color: '#f43f5e' }],
  }),

  makeHole({
    index: 1,
    worldId: 'cyberputt',
    name: 'Quantum Split',
    par: 2,
    tip: 'Enter the magenta warp on the right or bank hard around the divider!',
    tee: { x: 0, z: 5.2 },
    cup: { x: 0, z: -5.2 },
    decks: [{ x: 0, z: 0, w: 5.8, d: 12.8 }],
    walls: [
      ...rectWalls(0, 0, 5.8, 12.8),
      { x1: -2.9, z1: 0, x2: 0.8, z2: 0, isBank: true },
    ],
    portals: [{ id: 'c2', ax: -1.6, az: 1.8, bx: -1.6, bz: -2.4, r: 0.48, color: '#ec4899' }],
    bumpers: [{ x: 1.85, z: 0, r: 0.42, color: '#22d3ee' }],
  }),

  (() => {
    const g = buildLShape({ leg1W: 3.6, leg1D: 10.4, leg2W: 6.6, leg2D: 3.6, turnDir: 'right', chamfer: 1.5 });
    return makeHole({
      index: 2,
      worldId: 'cyberputt',
      name: 'Laser Ricochet',
      par: 3,
      tip: 'Turbo straight into the 45° neon deflector to rocket down the wing!',
      tee: { x: 0, z: 3.8 },
      cup: { x: 6.8, z: -3.4 },
      decks: g.decks,
      walls: g.walls,
      boostZones: [
        { x: 0, z: 0.5, w: 1.5, d: 2.2, dirX: 0, dirZ: -1, strength: 7.5 },
        { x: 3.8, z: -3.4, w: 2.0, d: 1.4, dirX: 1, dirZ: 0, strength: 6.5 },
      ],
      movers: [
        { id: 'lr1', kind: 'slider', x: 5.1, z: -3.4, halfW: 0.16, halfD: 0.72, moveX: 0, moveZ: 0.85, speed: 2.2, phase: 0 },
      ],
    });
  })(),

  makeHole({
    index: 3,
    worldId: 'cyberputt',
    name: 'Pinball Reactor',
    par: 3,
    tip: 'High-bounce neon bumpers will supercharge your shot — aim clean!',
    tee: { x: 0, z: 5.8 },
    cup: { x: 0, z: -5.6 },
    decks: [{ x: 0, z: 0, w: 6.8, d: 14.0 }],
    walls: [
      ...rectWalls(0, 0, 6.8, 14.0),
      { x1: -3.4, z1: -5.4, x2: -1.8, z2: -7.0, isBank: true },
      { x1: 3.4, z1: -5.4, x2: 1.8, z2: -7.0, isBank: true },
    ],
    bumpers: [
      { x: 0, z: 2.0, r: 0.52, bounce: 1.45, color: '#22d3ee' },
      { x: -1.8, z: 0.4, r: 0.5, bounce: 1.45, color: '#f43f5e' },
      { x: 1.8, z: 0.4, r: 0.5, bounce: 1.45, color: '#f43f5e' },
      { x: 0, z: -1.2, r: 0.52, bounce: 1.45, color: '#a855f7' },
      { x: -1.6, z: -3.0, r: 0.46, bounce: 1.4, color: '#22d3ee' },
      { x: 1.6, z: -3.0, r: 0.46, bounce: 1.4, color: '#22d3ee' },
    ],
  }),

  makeHole({
    index: 4,
    worldId: 'cyberputt',
    name: 'Neon Overpass',
    par: 3,
    tip: 'Ride the boost ramp straight onto the sky deck — stay inside the rails!',
    tee: { x: 0, z: 6.4 },
    cup: { x: 0, z: -6.2 },
    decks: [
      { x: 0, z: 5.0, w: 4.8, d: 4.6, yStart: 0, yEnd: 0 },
      { x: 0, z: 0.7, w: 3.2, d: 4.0, yStart: 0, yEnd: 0.9, slopeDir: '-z' },
      { x: 0, z: -4.4, w: 5.2, d: 6.2, yStart: 0.9, yEnd: 0.9 },
    ],
    walls: [
      ...rectWalls(0, 5.0, 4.8, 4.6, { n: true }),
      { x1: -2.4, z1: 2.7, x2: -1.6, z2: 2.7 },
      { x1: 1.6, z1: 2.7, x2: 2.4, z2: 2.7 },
      // Narrow sky-bridge rails
      { x1: -1.6, z1: 2.7, x2: -1.6, z2: -1.3 },
      { x1: 1.6, z1: 2.7, x2: 1.6, z2: -1.3 },
      ...rectWalls(0, -4.4, 5.2, 6.2, { s: true }),
      { x1: -2.6, z1: -1.3, x2: -1.6, z2: -1.3 },
      { x1: 1.6, z1: -1.3, x2: 2.6, z2: -1.3 },
    ],
    boostZones: [{ x: 0, z: 1.2, w: 1.5, d: 2.2, dirX: 0, dirZ: -1, strength: 8.5 }],
    movers: [
      { id: 'no1', kind: 'spinner', x: 0, z: -3.5, halfW: 1.3, halfD: 0.16, speed: 2.1, phase: 0 },
    ],
  }),

  makeHole({
    index: 5,
    worldId: 'cyberputt',
    name: 'Portal Relay',
    par: 3,
    tip: 'Jump across three floating neon islands using dual warp pads!',
    tee: { x: -3.2, z: 4.8 },
    cup: { x: 3.2, z: -4.8 },
    decks: [
      { x: -3.2, z: 3.0, w: 4.2, d: 5.4 },
      { x: 0, z: 0, w: 4.0, d: 4.2 },
      { x: 3.2, z: -3.0, w: 4.2, d: 5.4 },
    ],
    walls: [
      ...rectWalls(-3.2, 3.0, 4.2, 5.4),
      ...rectWalls(0, 0, 4.0, 4.2),
      ...rectWalls(3.2, -3.0, 4.2, 5.4),
    ],
    portals: [
      { id: 'pr1', ax: -3.2, az: 1.3, bx: 0, bz: 1.2, r: 0.46, color: '#22d3ee' },
      { id: 'pr2', ax: 0, az: -1.2, bx: 3.2, bz: -1.3, r: 0.46, color: '#f43f5e' },
    ],
    bumpers: [{ x: 0, z: 0, r: 0.42, color: '#a855f7' }],
  }),

  (() => {
    const g = buildZShape({ corridorW: 3.4, shiftX: 6.2, totalD: 13.4 });
    return makeHole({
      index: 6,
      worldId: 'cyberputt',
      name: 'Synthwave Zig-Zag',
      par: 3,
      tip: 'Chain the boost pads through the neon chicane!',
      tee: { x: 0, z: 5.4 },
      cup: { x: 6.2, z: -5.4 },
      decks: g.decks,
      walls: g.walls,
      boostZones: [
        { x: 0, z: 2.2, w: 1.4, d: 2.0, dirX: 0, dirZ: -1, strength: 7.0 },
        { x: 3.1, z: 0, w: 2.4, d: 1.4, dirX: 1, dirZ: 0, strength: 7.5 },
      ],
      movers: [
        { id: 'sz1', kind: 'slider', x: 6.2, z: -2.6, halfW: 0.78, halfD: 0.16, moveX: 0.8, moveZ: 0, speed: 2.3, phase: 0 },
      ],
    });
  })(),

  makeHole({
    index: 7,
    worldId: 'cyberputt',
    name: 'Dual Turbine',
    par: 4,
    tip: 'Two counter-rotating laser spinners guard the final corridor.',
    tee: { x: 0, z: 6.4 },
    cup: { x: 0, z: -6.4 },
    decks: [{ x: 0, z: 0, w: 5.6, d: 15.2 }],
    walls: rectWalls(0, 0, 5.6, 15.2),
    movers: [
      { id: 'dt1', kind: 'spinner', x: -1.1, z: 2.0, halfW: 1.25, halfD: 0.15, speed: 2.1, phase: 0 },
      { id: 'dt2', kind: 'spinner', x: 1.1, z: -2.0, halfW: 1.25, halfD: 0.15, speed: -2.1, phase: 1.1 },
    ],
    sandZones: [{ x: -1.9, z: -4.2, w: 1.4, d: 2.0 }, { x: 1.9, z: -4.2, w: 1.4, d: 2.0 }],
    boostZones: [{ x: 0, z: 4.5, w: 1.4, d: 1.6, dirX: 0, dirZ: -1, strength: 6.0 }],
  }),

  makeHole({
    index: 8,
    worldId: 'cyberputt',
    name: 'Mainframe Core',
    par: 4,
    tip: 'Ride the ramp, warp across the void, and bank around the core bumper!',
    tee: { x: 0, z: 7.2 },
    cup: { x: 0, z: -7.2 },
    decks: [
      { x: 0, z: 5.2, w: 5.4, d: 6.0, yStart: 0, yEnd: 0 },
      { x: 0, z: 0.9, w: 4.2, d: 2.6, yStart: 0, yEnd: 0.72, slopeDir: '-z' },
      { x: 0, z: -5.2, w: 6.2, d: 6.2, yStart: 0.72, yEnd: 0.72 },
    ],
    walls: [
      ...rectWalls(0, 5.2, 5.4, 6.0, { n: true }),
      { x1: -2.7, z1: 2.2, x2: -2.1, z2: 2.2 },
      { x1: 2.1, z1: 2.2, x2: 2.7, z2: 2.2 },
      { x1: -2.1, z1: 2.2, x2: -2.1, z2: -0.4 },
      { x1: 2.1, z1: 2.2, x2: 2.1, z2: -0.4 },
      { x1: -2.1, z1: -0.4, x2: 2.1, z2: -0.4 },
      ...rectWalls(0, -5.2, 6.2, 6.2),
      { x1: -3.1, z1: -6.9, x2: -1.7, z2: -8.3, isBank: true },
      { x1: 3.1, z1: -6.9, x2: 1.7, z2: -8.3, isBank: true },
    ],
    portals: [{ id: 'mc9', ax: 0, az: 0.3, bx: 0, bz: -3.0, r: 0.48, color: '#22d3ee' }],
    bumpers: [
      { x: -1.5, z: -5.2, r: 0.46, bounce: 1.4, color: '#f43f5e' },
      { x: 1.5, z: -5.2, r: 0.46, bounce: 1.4, color: '#f43f5e' },
    ],
    movers: [
      { id: 'mc1', kind: 'slider', x: 0, z: 3.4, halfW: 0.95, halfD: 0.16, moveX: 1.4, moveZ: 0, speed: 2.2, phase: 0 },
    ],
  }),
];

// ============================================================================
// WORLD 4: PIRATE'S COVE (9 Handcrafted Tropical Island & Harbor Holes)
// ============================================================================
const PIRATES_HOLES: HoleDef[] = [
  makeHole({
    index: 0,
    worldId: 'pirates',
    name: 'Harbor Pier',
    par: 2,
    tip: 'Watch the open water edges along the narrow mid-dock!',
    tee: { x: 0, z: 5.2 },
    cup: { x: 0, z: -5.2 },
    decks: [
      { x: 0, z: 4.0, w: 4.6, d: 4.6 },
      { x: 0, z: 0, w: 2.5, d: 3.4 },
      { x: 0, z: -4.0, w: 4.6, d: 4.6 },
    ],
    walls: [
      ...rectWalls(0, 4.0, 4.6, 4.6, { n: true }),
      { x1: -2.3, z1: 1.7, x2: -1.25, z2: 1.7 },
      { x1: 1.25, z1: 1.7, x2: 2.3, z2: 1.7 },
      // Open-water pier sides! No rails on the mid-bridge!
      ...rectWalls(0, -4.0, 4.6, 4.6, { s: true }),
      { x1: -2.3, z1: -1.7, x2: -1.25, z2: -1.7 },
      { x1: 1.25, z1: -1.7, x2: 2.3, z2: -1.7 },
    ],
    bumpers: [{ x: -1.4, z: -3.6, r: 0.36 }, { x: 1.4, z: -3.6, r: 0.36 }],
  }),

  (() => {
    const g = buildLShape({ leg1W: 3.8, leg1D: 9.8, leg2W: 6.4, leg2D: 3.8, turnDir: 'right', chamfer: 1.5 });
    return makeHole({
      index: 1,
      worldId: 'pirates',
      name: 'Cannonball Bend',
      par: 3,
      tip: 'Ricochet off the brass fort corner past the spinning ship wheel!',
      tee: { x: 0, z: 3.6 },
      cup: { x: 6.6, z: -3.0 },
      decks: g.decks,
      walls: g.walls,
      movers: [
        { id: 'cb1', kind: 'spinner', x: 3.4, z: -3.0, halfW: 1.05, halfD: 0.16, speed: 1.7, phase: 0 },
      ],
      bumpers: [{ x: 0.5, z: -1.4, r: 0.42, color: '#f59e0b' }],
    });
  })(),

  makeHole({
    index: 2,
    worldId: 'pirates',
    name: 'Drawbridge Keep',
    par: 3,
    tip: 'Climb the steep castle drawbridge with enough speed to clear the crest!',
    tee: { x: 0, z: 6.2 },
    cup: { x: 0, z: -6.0 },
    decks: [
      { x: 0, z: 4.9, w: 4.8, d: 4.6, yStart: 0, yEnd: 0 },
      { x: 0, z: 1.0, w: 3.2, d: 3.2, yStart: 0, yEnd: 0.85, slopeDir: '-z' },
      { x: 0, z: -1.9, w: 3.2, d: 2.6, yStart: 0.85, yEnd: 0.25, slopeDir: '-z' },
      { x: 0, z: -5.4, w: 5.0, d: 4.4, yStart: 0.25, yEnd: 0.25 },
    ],
    walls: [
      ...rectWalls(0, 4.9, 4.8, 4.6, { n: true }),
      { x1: -2.4, z1: 2.6, x2: -1.6, z2: 2.6 },
      { x1: 1.6, z1: 2.6, x2: 2.4, z2: 2.6 },
      { x1: -1.6, z1: 2.6, x2: -1.6, z2: -3.2 },
      { x1: 1.6, z1: 2.6, x2: 1.6, z2: -3.2 },
      ...rectWalls(0, -5.4, 5.0, 4.4, { s: true }),
      { x1: -2.5, z1: -3.2, x2: -1.6, z2: -3.2 },
      { x1: 1.6, z1: -3.2, x2: 2.5, z2: -3.2 },
    ],
    sandZones: [{ x: -1.6, z: -5.5, w: 1.3, d: 2.0 }, { x: 1.6, z: -5.5, w: 1.3, d: 2.0 }],
  }),

  makeHole({
    index: 3,
    worldId: 'pirates',
    name: "Smuggler's Cove",
    par: 3,
    tip: 'Enter the glowing sea-cave portal to skip straight onto Treasure Island!',
    tee: { x: 0, z: 5.6 },
    cup: { x: 0, z: -5.6 },
    decks: [
      { x: 0, z: 3.8, w: 5.4, d: 5.8 },
      { x: 0, z: -4.0, w: 5.6, d: 5.6 },
    ],
    walls: [
      ...rectWalls(0, 3.8, 5.4, 5.8),
      ...rectWalls(0, -4.0, 5.6, 5.6),
    ],
    portals: [{ id: 'sc4', ax: 0, az: 1.9, bx: 0, bz: -2.2, r: 0.5, color: '#06b6d4' }],
    movers: [
      { id: 'sc_m1', kind: 'slider', x: 0, z: -4.0, halfW: 1.0, halfD: 0.16, moveX: 1.45, moveZ: 0, speed: 1.95, phase: 0 },
    ],
    sandZones: [{ x: -1.7, z: 2.2, w: 1.4, d: 2.0 }, { x: 1.7, z: 2.2, w: 1.4, d: 2.0 }],
  }),

  makeHole({
    index: 4,
    worldId: 'pirates',
    name: 'Lagoon Split',
    par: 3,
    tip: 'Left bridge has a tidal speed current; right bridge is wider and safer!',
    tee: { x: 0, z: 6.0 },
    cup: { x: 0, z: -6.0 },
    decks: [
      { x: 0, z: 4.9, w: 6.4, d: 4.2 },
      { x: -2.15, z: 0, w: 1.9, d: 5.6 },
      { x: 2.05, z: 0, w: 2.3, d: 5.6 },
      { x: 0, z: -4.9, w: 6.4, d: 4.2 },
    ],
    walls: [
      ...rectWalls(0, 4.9, 6.4, 4.2, { n: true }),
      { x1: -1.2, z1: 2.8, x2: 0.9, z2: 2.8 },
      { x1: -3.1, z1: 2.8, x2: -3.1, z2: -2.8 },
      { x1: 3.2, z1: 2.8, x2: 3.2, z2: -2.8 },
      ...rectWalls(0, -4.9, 6.4, 4.2, { s: true }),
      { x1: -1.2, z1: -2.8, x2: 0.9, z2: -2.8 },
    ],
    boostZones: [{ x: -2.15, z: 0.2, w: 1.3, d: 2.6, dirX: 0, dirZ: -1, strength: 7.5 }],
    sandZones: [{ x: 2.05, z: 0, w: 1.5, d: 1.6 }],
    bumpers: [{ x: 0, z: -4.2, r: 0.44, color: '#f59e0b' }],
  }),

  (() => {
    const g = buildZShape({ corridorW: 3.6, shiftX: -5.8, totalD: 13.0 });
    return makeHole({
      index: 5,
      worldId: 'pirates',
      name: 'Kraken Switchback',
      par: 3,
      tip: 'Bank hard around the driftwood corners and dodge the cannon bumpers.',
      tee: { x: 0, z: 5.2 },
      cup: { x: -5.8, z: -5.2 },
      decks: g.decks,
      walls: g.walls,
      bumpers: [
        { x: -1.6, z: 0.4, r: 0.45, color: '#f43f5e' },
        { x: -4.2, z: -0.4, r: 0.45, color: '#f43f5e' },
      ],
      sandZones: [{ x: -5.8, z: -2.4, w: 1.6, d: 1.2 }],
    });
  })(),

  makeHole({
    index: 6,
    worldId: 'pirates',
    name: 'Shipwreck Windmill',
    par: 3,
    tip: 'Time the mast windmill blades and watch the harbor ponds on the far green!',
    tee: { x: 0, z: 6.0 },
    cup: { x: 0, z: -6.0 },
    decks: [{ x: 0, z: 0, w: 6.0, d: 14.4 }],
    walls: [
      ...rectWalls(0, 0, 6.0, 14.4),
      { x1: -3.0, z1: 0.4, x2: -1.3, z2: 0.4 },
      { x1: 1.3, z1: 0.4, x2: 3.0, z2: 0.4 },
    ],
    movers: [
      { id: 'sw1', kind: 'windmill', x: 0, z: 0.55, halfW: 1.25, halfD: 0.16, speed: 1.9, phase: 0.3 },
    ],
    waterZones: [
      { x: -2.15, z: -3.8, w: 1.3, d: 2.8 },
      { x: 2.15, z: -3.8, w: 1.3, d: 2.8 },
    ],
  }),

  makeHole({
    index: 7,
    worldId: 'pirates',
    name: 'Tidal Pinball Fort',
    par: 3,
    tip: 'Ride the tidal current straight through the cannonball bumper gauntlet!',
    tee: { x: 0, z: 6.0 },
    cup: { x: 0, z: -5.8 },
    decks: [{ x: 0, z: 0, w: 6.6, d: 14.2 }],
    walls: [
      ...rectWalls(0, 0, 6.6, 14.2),
      { x1: -3.3, z1: -5.5, x2: -1.7, z2: -7.1, isBank: true },
      { x1: 3.3, z1: -5.5, x2: 1.7, z2: -7.1, isBank: true },
    ],
    boostZones: [{ x: 0, z: 3.8, w: 1.6, d: 2.0, dirX: 0, dirZ: -1, strength: 7.2 }],
    bumpers: [
      { x: -1.6, z: 1.2, r: 0.48, bounce: 1.38, color: '#f59e0b' },
      { x: 1.6, z: 1.2, r: 0.48, bounce: 1.38, color: '#f59e0b' },
      { x: 0, z: -0.7, r: 0.52, bounce: 1.42, color: '#f43f5e' },
      { x: -1.6, z: -2.8, r: 0.46, bounce: 1.38, color: '#f59e0b' },
      { x: 1.6, z: -2.8, r: 0.46, bounce: 1.38, color: '#f59e0b' },
    ],
  }),

  makeHole({
    index: 8,
    worldId: 'pirates',
    name: "Captain's Treasure Vault",
    par: 4,
    tip: 'Cross the pier, climb the fort deck, warp into the vault, and claim victory!',
    tee: { x: 0, z: 7.4 },
    cup: { x: 0, z: -7.4 },
    decks: [
      { x: 0, z: 5.8, w: 4.8, d: 4.8, yStart: 0, yEnd: 0 },
      { x: 0, z: 2.0, w: 3.0, d: 2.8, yStart: 0, yEnd: 0.65, slopeDir: '-z' },
      { x: 0, z: -0.5, w: 4.8, d: 2.2, yStart: 0.65, yEnd: 0.65 },
      { x: 0, z: -6.0, w: 6.0, d: 5.4, yStart: 0.65, yEnd: 0.65 },
    ],
    walls: [
      ...rectWalls(0, 5.8, 4.8, 4.8, { n: true }),
      { x1: -2.4, z1: 3.4, x2: -1.5, z2: 3.4 },
      { x1: 1.5, z1: 3.4, x2: 2.4, z2: 3.4 },
      { x1: -1.5, z1: 3.4, x2: -1.5, z2: 0.6 },
      { x1: 1.5, z1: 3.4, x2: 1.5, z2: 0.6 },
      ...rectWalls(0, -0.5, 4.8, 2.2, { s: true }),
      { x1: -2.4, z1: 0.6, x2: -1.5, z2: 0.6 },
      { x1: 1.5, z1: 0.6, x2: 2.4, z2: 0.6 },
      ...rectWalls(0, -6.0, 6.0, 5.4),
      { x1: -3.0, z1: -7.4, x2: -1.7, z2: -8.7, isBank: true },
      { x1: 3.0, z1: -7.4, x2: 1.7, z2: -8.7, isBank: true },
    ],
    portals: [{ id: 'ct9', ax: 0, az: -0.6, bx: 0, bz: -4.1, r: 0.48, color: '#facc15' }],
    movers: [
      { id: 'ct_m1', kind: 'windmill', x: 0, z: -5.6, halfW: 1.2, halfD: 0.16, speed: 2.0, phase: 0 },
    ],
    sandZones: [{ x: -1.9, z: -6.4, w: 1.3, d: 2.2 }, { x: 1.9, z: -6.4, w: 1.3, d: 2.2 }],
  }),
];

export const WORLD_COURSES: Record<WorldId, HoleDef[]> = {
  meadows: MEADOWS_HOLES,
  sahara: SAHARA_HOLES,
  cyberputt: CYBERPUTT_HOLES,
  pirates: PIRATES_HOLES,
};

export function getWorldCourse(worldId: WorldId): HoleDef[] {
  return WORLD_COURSES[worldId] ?? MEADOWS_HOLES;
}

export function getCourseTotalPar(worldId: WorldId): number {
  return getWorldCourse(worldId).reduce((sum, h) => sum + h.par, 0);
}
