import { GhostRecording, PlayerProfile, TrackId } from './types';

const PROFILE_KEY = 'apexvs2.profile.v1';
const GHOST_PREFIX = 'apexvs2.ghost.v2.';

export const DEFAULT_PROFILE: PlayerProfile = {
  credits: 300,
  upgrades: { engine: 0, tires: 0, turbo: 0 },
  bestLaps: {},
  trophies: {},
  racesCompleted: 0,
  wins: 0,
  soundEnabled: true,
  controlScheme: 'mouse',
};

export function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return { ...DEFAULT_PROFILE, upgrades: { ...DEFAULT_PROFILE.upgrades }, bestLaps: {}, trophies: {} };
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    return {
      ...DEFAULT_PROFILE,
      ...parsed,
      upgrades: {
        ...DEFAULT_PROFILE.upgrades,
        ...(parsed.upgrades ?? {}),
      },
      bestLaps: { ...(parsed.bestLaps ?? {}) },
      trophies: { ...(parsed.trophies ?? {}) },
    };
  } catch {
    return { ...DEFAULT_PROFILE, upgrades: { ...DEFAULT_PROFILE.upgrades }, bestLaps: {}, trophies: {} };
  }
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore quota errors
  }
}

export function loadGhost(trackId: TrackId): GhostRecording | null {
  try {
    const raw = localStorage.getItem(`${GHOST_PREFIX}${trackId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GhostRecording;
    if (!parsed || !Array.isArray(parsed.frames) || parsed.frames.length < 2) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveGhost(recording: GhostRecording): void {
  try {
    localStorage.setItem(`${GHOST_PREFIX}${recording.trackId}`, JSON.stringify(recording));
  } catch {
    // ignore quota errors
  }
}

export function formatLapTime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return '--:--.--';
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const hundredths = Math.floor((safe * 100) % 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}
