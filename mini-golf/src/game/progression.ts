import {
  BallSkinDef,
  BallSkinId,
  PlayerProfile,
  TrailStyleDef,
  TrailStyleId,
  WorldId,
} from './types';

export const BALL_SKINS: BallSkinDef[] = [
  {
    id: 'classic',
    name: 'Pro Tour White',
    price: 0,
    baseColor: '#f8fafc',
    accentColor: '#94a3b8',
    pattern: 'dimple',
  },
  {
    id: 'emeraldStar',
    name: 'Meadow Emerald',
    price: 120,
    baseColor: '#ecfdf5',
    accentColor: '#10b981',
    pattern: 'star',
  },
  {
    id: 'oceanPearl',
    name: 'Cove Pearl',
    price: 160,
    baseColor: '#e0f2fe',
    accentColor: '#0284c7',
    pattern: 'stripe',
  },
  {
    id: 'cyberCore',
    name: 'Neon Cyber',
    price: 220,
    baseColor: '#0f172a',
    accentColor: '#22d3ee',
    pattern: 'rings',
  },
  {
    id: 'magma',
    name: 'Sahara Magma',
    price: 260,
    baseColor: '#1c1917',
    accentColor: '#f97316',
    pattern: 'swirl',
  },
  {
    id: 'goldTour',
    name: '24K Trophy Gold',
    price: 340,
    baseColor: '#fef08a',
    accentColor: '#ca8a04',
    pattern: 'dimple',
  },
  {
    id: 'galaxy',
    name: 'Nebula Swirl',
    price: 420,
    baseColor: '#1e1b4b',
    accentColor: '#c084fc',
    pattern: 'swirl',
  },
  {
    id: 'pirateGold',
    name: 'Captain Dubloon',
    price: 500,
    baseColor: '#292524',
    accentColor: '#facc15',
    pattern: 'skull',
  },
];

export const TRAIL_STYLES: TrailStyleDef[] = [
  { id: 'clean', name: 'Tour White', price: 0, color: '#f8fafc' },
  { id: 'emerald', name: 'Fairway Mint', price: 90, color: '#34d399' },
  { id: 'cyan', name: 'Laser Cyan', price: 140, color: '#22d3ee' },
  { id: 'gold', name: 'Champion Gold', price: 210, color: '#facc15' },
  { id: 'plasma', name: 'Synth Plasma', price: 280, color: '#f472b6', secondary: '#22d3ee' },
  { id: 'rainbow', name: 'Prismatic Arc', price: 380, color: '#38bdf8', secondary: '#f43f5e' },
];

const STORAGE_KEY = 'fairway3d_profile_v1';

export function getBallSkin(id: BallSkinId): BallSkinDef {
  return BALL_SKINS.find((s) => s.id === id) ?? BALL_SKINS[0];
}

export function getTrailStyle(id: TrailStyleId): TrailStyleDef {
  return TRAIL_STYLES.find((t) => t.id === id) ?? TRAIL_STYLES[0];
}

export function defaultProfile(): PlayerProfile {
  return {
    coins: 150,
    ownedSkins: ['classic'],
    equippedSkin: 'classic',
    ownedTrails: ['clean'],
    equippedTrail: 'clean',
    bestScores: {},
    holesInOne: 0,
    coursesCompleted: 0,
  };
}

export function loadProfile(): PlayerProfile {
  if (typeof window === 'undefined') return defaultProfile();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultProfile();
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    const base = defaultProfile();
    return {
      coins: typeof parsed.coins === 'number' ? parsed.coins : base.coins,
      ownedSkins: Array.isArray(parsed.ownedSkins) && parsed.ownedSkins.length > 0 ? parsed.ownedSkins : base.ownedSkins,
      equippedSkin: parsed.equippedSkin ?? base.equippedSkin,
      ownedTrails: Array.isArray(parsed.ownedTrails) && parsed.ownedTrails.length > 0 ? parsed.ownedTrails : base.ownedTrails,
      equippedTrail: parsed.equippedTrail ?? base.equippedTrail,
      bestScores: parsed.bestScores ?? {},
      holesInOne: parsed.holesInOne ?? 0,
      coursesCompleted: parsed.coursesCompleted ?? 0,
    };
  } catch {
    return defaultProfile();
  }
}

export function saveProfile(profile: PlayerProfile): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
}

export function buyOrEquipSkin(profile: PlayerProfile, skinId: BallSkinId): PlayerProfile {
  const skin = getBallSkin(skinId);
  if (profile.ownedSkins.includes(skinId)) {
    return { ...profile, equippedSkin: skinId };
  }
  if (profile.coins < skin.price) return profile;
  return {
    ...profile,
    coins: profile.coins - skin.price,
    ownedSkins: [...profile.ownedSkins, skinId],
    equippedSkin: skinId,
  };
}

export function buyOrEquipTrail(profile: PlayerProfile, trailId: TrailStyleId): PlayerProfile {
  const trail = getTrailStyle(trailId);
  if (profile.ownedTrails.includes(trailId)) {
    return { ...profile, equippedTrail: trailId };
  }
  if (profile.coins < trail.price) return profile;
  return {
    ...profile,
    coins: profile.coins - trail.price,
    ownedTrails: [...profile.ownedTrails, trailId],
    equippedTrail: trailId,
  };
}

export function getHoleScoreCallout(strokes: number, par: number): {
  label: string;
  coins: number;
  tone: 'celebrate' | 'good' | 'neutral' | 'warn';
} {
  if (strokes === 1) return { label: 'HOLE IN ONE!', coins: 120, tone: 'celebrate' };
  const diff = strokes - par;
  if (diff <= -3) return { label: 'ALBATROSS!', coins: 100, tone: 'celebrate' };
  if (diff === -2) return { label: 'EAGLE!', coins: 75, tone: 'celebrate' };
  if (diff === -1) return { label: 'BIRDIE!', coins: 45, tone: 'good' };
  if (diff === 0) return { label: 'PAR', coins: 25, tone: 'good' };
  if (diff === 1) return { label: 'BOGEY', coins: 12, tone: 'neutral' };
  if (diff === 2) return { label: 'DOUBLE BOGEY', coins: 8, tone: 'warn' };
  return { label: `+${diff}`, coins: 5, tone: 'warn' };
}

export function recordCourseBest(
  profile: PlayerProfile,
  worldId: WorldId,
  totalStrokes: number,
): PlayerProfile {
  const prevBest = profile.bestScores[worldId];
  const nextBest = prevBest === undefined ? totalStrokes : Math.min(prevBest, totalStrokes);
  return {
    ...profile,
    coins: profile.coins + 80,
    coursesCompleted: profile.coursesCompleted + 1,
    bestScores: { ...profile.bestScores, [worldId]: nextBest },
  };
}
