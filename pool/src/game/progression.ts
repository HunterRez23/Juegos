export type CueSkinId = 'house' | 'emerald' | 'carbon' | 'crimson' | 'gold' | 'neon';
export type JukeboxTrackId = 'jazz' | 'blues' | 'synth' | 'off';

export interface CueSkinDef {
  id: CueSkinId;
  name: string;
  tagline: string;
  price: number;
  tipHex: string;
  ferruleHex: string;
  shaftLight: string;
  shaftMid: string;
  shaftDark: string;
  jointHex: string;
  buttPrimary: string;
  buttSecondary: string;
  inlayHex: string;
  capHex: string;
  emissiveHex?: string;
  metalness?: number;
}

export interface JukeboxTrackDef {
  id: JukeboxTrackId;
  title: string;
  subtitle: string;
  accentHex: string;
}

export interface PlayerProfileState {
  cash: number;
  unlockedCues: CueSkinId[];
  equippedCue: CueSkinId;
  totalPots: number;
  totalRackWins: number;
  totalBrawlWins: number;
}

export const CUE_SKINS: CueSkinDef[] = [
  {
    id: 'house',
    name: 'House Maple',
    tagline: 'Kiln-dried rock maple & spliced ebony',
    price: 0,
    tipHex: '#0284c7',
    ferruleHex: '#f8fafc',
    shaftLight: '#f5d9a8',
    shaftMid: '#eac994',
    shaftDark: '#9c6f38',
    jointHex: '#dbe4ee',
    buttPrimary: '#1e293b',
    buttSecondary: '#0f172a',
    inlayHex: '#e5b97b',
    capHex: '#d4a64a',
  },
  {
    id: 'emerald',
    name: 'Emerald Hustler',
    tagline: 'British racing green lacquer & brushed brass',
    price: 100,
    tipHex: '#10b981',
    ferruleHex: '#fefce8',
    shaftLight: '#f7e1b5',
    shaftMid: '#ebd09a',
    shaftDark: '#a67c44',
    jointHex: '#e4b952',
    buttPrimary: '#065f46',
    buttSecondary: '#022c22',
    inlayHex: '#34d399',
    capHex: '#e4b952',
  },
  {
    id: 'carbon',
    name: 'Carbon Pro X',
    tagline: 'Low-deflection matte carbon shaft & cyan rings',
    price: 220,
    tipHex: '#38bdf8',
    ferruleHex: '#e2e8f0',
    shaftLight: '#334155',
    shaftMid: '#1e293b',
    shaftDark: '#090d16',
    jointHex: '#38bdf8',
    buttPrimary: '#0f172a',
    buttSecondary: '#020617',
    inlayHex: '#38bdf8',
    capHex: '#94a3b8',
    metalness: 0.35,
  },
  {
    id: 'crimson',
    name: 'Crimson Royal',
    tagline: 'Burled ruby rosewood & mother-of-pearl points',
    price: 350,
    tipHex: '#0284c7',
    ferruleHex: '#fffbeb',
    shaftLight: '#f8e5c2',
    shaftMid: '#ecd2a2',
    shaftDark: '#9a683a',
    jointHex: '#f5c542',
    buttPrimary: '#881337',
    buttSecondary: '#4c0519',
    inlayHex: '#fde68a',
    capHex: '#f5c542',
  },
  {
    id: 'gold',
    name: '24K Gold Viper',
    tagline: 'Obsidian carbon shaft & gleaming gold-foil butt',
    price: 550,
    tipHex: '#facc15',
    ferruleHex: '#fef08a',
    shaftLight: '#3f3f46',
    shaftMid: '#27272a',
    shaftDark: '#09090b',
    jointHex: '#facc15',
    buttPrimary: '#ca8a04',
    buttSecondary: '#713f12',
    inlayHex: '#fef08a',
    capHex: '#facc15',
    metalness: 0.72,
  },
  {
    id: 'neon',
    name: 'Neon Midnight',
    tagline: 'Satin midnight finish with glowing synthwave trim',
    price: 800,
    tipHex: '#c084fc',
    ferruleHex: '#e0f2fe',
    shaftLight: '#475569',
    shaftMid: '#1e1b4b',
    shaftDark: '#0f172a',
    jointHex: '#c084fc',
    buttPrimary: '#312e81',
    buttSecondary: '#1e1b4b',
    inlayHex: '#38bdf8',
    capHex: '#c084fc',
    emissiveHex: '#7c3aed',
    metalness: 0.45,
  },
];

export const JUKEBOX_TRACKS: JukeboxTrackDef[] = [
  {
    id: 'jazz',
    title: 'Late-Night Jazz Lounge',
    subtitle: 'Upright walking bass & warm Rhodes chords',
    accentHex: '#f59e0b',
  },
  {
    id: 'blues',
    title: 'Delta Pool-Hall Blues',
    subtitle: '12-bar gritty blues groove & brushed snare',
    accentHex: '#34d399',
  },
  {
    id: 'synth',
    title: 'Neon After-Hours',
    subtitle: 'Chill midnight synth arpeggio',
    accentHex: '#c084fc',
  },
  {
    id: 'off',
    title: 'Jukebox Off',
    subtitle: 'Quiet billiards acoustics only',
    accentHex: '#94a3b8',
  },
];

export function getCueSkin(id: CueSkinId): CueSkinDef {
  return CUE_SKINS.find((c) => c.id === id) ?? CUE_SKINS[0];
}

export function getJukeboxTrack(id: JukeboxTrackId): JukeboxTrackDef {
  return JUKEBOX_TRACKS.find((t) => t.id === id) ?? JUKEBOX_TRACKS[0];
}

export function getNextJukeboxTrackId(current: JukeboxTrackId): JukeboxTrackId {
  const idx = JUKEBOX_TRACKS.findIndex((t) => t.id === current);
  return JUKEBOX_TRACKS[(idx + 1) % JUKEBOX_TRACKS.length].id;
}

const STORAGE_KEY = 'breakpoint_pool_profile_v1';

export function createDefaultProfile(): PlayerProfileState {
  return {
    cash: 60, // Friendly starter bankroll so first rack win unlocks Emerald Hustler!
    unlockedCues: ['house'],
    equippedCue: 'house',
    totalPots: 0,
    totalRackWins: 0,
    totalBrawlWins: 0,
  };
}

export function loadPlayerProfile(): PlayerProfileState {
  if (typeof window === 'undefined') return createDefaultProfile();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProfile();
    const parsed = JSON.parse(raw) as Partial<PlayerProfileState>;
    const validIds = new Set<CueSkinId>(CUE_SKINS.map((c) => c.id));
    const unlocked: CueSkinId[] = Array.isArray(parsed.unlockedCues)
      ? parsed.unlockedCues.filter((id): id is CueSkinId => validIds.has(id as CueSkinId))
      : ['house'];
    if (!unlocked.includes('house')) unlocked.unshift('house');
    const equipped: CueSkinId =
      parsed.equippedCue && unlocked.includes(parsed.equippedCue) ? parsed.equippedCue : 'house';
    return {
      cash: typeof parsed.cash === 'number' && Number.isFinite(parsed.cash) ? Math.max(0, Math.floor(parsed.cash)) : 60,
      unlockedCues: unlocked,
      equippedCue: equipped,
      totalPots: typeof parsed.totalPots === 'number' ? Math.max(0, parsed.totalPots) : 0,
      totalRackWins: typeof parsed.totalRackWins === 'number' ? Math.max(0, parsed.totalRackWins) : 0,
      totalBrawlWins: typeof parsed.totalBrawlWins === 'number' ? Math.max(0, parsed.totalBrawlWins) : 0,
    };
  } catch {
    return createDefaultProfile();
  }
}

export function savePlayerProfile(profile: PlayerProfileState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore private browsing quota errors
  }
}

export function buyOrEquipCue(
  profile: PlayerProfileState,
  skinId: CueSkinId,
): { profile: PlayerProfileState; purchased: boolean; error?: string } {
  const skin = getCueSkin(skinId);
  if (profile.unlockedCues.includes(skin.id)) {
    return {
      profile: { ...profile, equippedCue: skin.id },
      purchased: false,
    };
  }
  if (profile.cash < skin.price) {
    return {
      profile,
      purchased: false,
      error: `Need $${skin.price - profile.cash} more`,
    };
  }
  return {
    profile: {
      ...profile,
      cash: profile.cash - skin.price,
      unlockedCues: [...profile.unlockedCues, skin.id],
      equippedCue: skin.id,
    },
    purchased: true,
  };
}
