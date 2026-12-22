import React, { useCallback, useState } from 'react';
import { GarageModal } from './components/GarageModal';
import { MainMenu } from './components/MainMenu';
import { GrandPrixStanding, RaceResultPayload, RaceView } from './components/RaceView';
import { UPGRADE_COSTS } from './game/cars';
import { loadProfile, saveProfile } from './game/storage';
import { TRACK_DEFINITIONS } from './game/tracks';
import {
  CarId,
  ControlScheme,
  DifficultyLevel,
  GameMode,
  PlayerProfile,
  TrackId,
  UpgradeLevels,
} from './game/types';

const GP_POINTS = [10, 8, 6, 4, 2, 1];

export const App: React.FC = () => {
  const [screen, setScreen] = useState<'menu' | 'race'>('menu');
  const [mode, setMode] = useState<GameMode>('quick');
  const [trackId, setTrackId] = useState<TrackId>('sunset');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('pro');
  const [p1CarId, setP1CarId] = useState<CarId>('vipera');
  const [p2CarId, setP2CarId] = useState<CarId>('apex');
  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const [showGarage, setShowGarage] = useState(false);

  // Grand Prix 4-race cup state
  const [gpRoundIndex, setGpRoundIndex] = useState<number | null>(null);
  const [gpStandings, setGpStandings] = useState<GrandPrixStanding[]>([]);

  const updateProfile = useCallback((updater: (prev: PlayerProfile) => PlayerProfile) => {
    setProfile((prev) => {
      const next = updater(prev);
      saveProfile(next);
      return next;
    });
  }, []);

  const handleToggleSound = useCallback(() => {
    updateProfile((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }));
  }, [updateProfile]);

  const handleControlSchemeChange = useCallback(
    (controlScheme: ControlScheme) => {
      updateProfile((prev) => ({ ...prev, controlScheme }));
    },
    [updateProfile],
  );

  const handleUpgrade = useCallback(
    (part: keyof UpgradeLevels) => {
      updateProfile((prev) => {
        const level = prev.upgrades[part];
        if (level >= 3) return prev;
        const cost = UPGRADE_COSTS[level];
        if (prev.credits < cost) return prev;
        return {
          ...prev,
          credits: prev.credits - cost,
          upgrades: {
            ...prev.upgrades,
            [part]: level + 1,
          },
        };
      });
    },
    [updateProfile],
  );

  const handleStartRace = useCallback(() => {
    if (mode === 'gp') {
      setGpRoundIndex(0);
      setGpStandings([]);
      setTrackId(TRACK_DEFINITIONS[0].id);
    } else {
      setGpRoundIndex(null);
      setGpStandings([]);
    }
    setScreen('race');
  }, [mode]);

  const handleRaceFinished = useCallback(
    (payload: RaceResultPayload) => {
      updateProfile((prev) => {
        const nextBestLaps = { ...prev.bestLaps };
        if (payload.p1BestLap !== null) {
          const existing = nextBestLaps[payload.trackId];
          if (existing === undefined || payload.p1BestLap < existing) {
            nextBestLaps[payload.trackId] = payload.p1BestLap;
          }
        }

        const nextTrophies = { ...prev.trophies };
        if (payload.mode !== 'timetrial') {
          const rankOrder = { gold: 3, silver: 2, bronze: 1 };
          const earned =
            payload.p1Position === 1
              ? 'gold'
              : payload.p1Position === 2
              ? 'silver'
              : payload.p1Position === 3
              ? 'bronze'
              : undefined;
          if (earned) {
            const existing = nextTrophies[payload.trackId];
            if (!existing || rankOrder[earned] > rankOrder[existing]) {
              nextTrophies[payload.trackId] = earned;
            }
          }
        }

        return {
          ...prev,
          credits: prev.credits + payload.creditsEarned,
          racesCompleted: prev.racesCompleted + 1,
          wins: prev.wins + (payload.p1Position === 1 && payload.mode !== 'timetrial' ? 1 : 0),
          bestLaps: nextBestLaps,
          trophies: nextTrophies,
        };
      });

      if (payload.mode === 'gp') {
        setGpStandings((prev) => {
          const map = new Map(prev.map((s) => [s.name, { ...s }]));
          payload.standings.forEach((row) => {
            const pts = GP_POINTS[row.position - 1] ?? 0;
            const existing = map.get(row.name);
            if (existing) {
              existing.points += pts;
            } else {
              map.set(row.name, {
                name: row.name,
                color: row.color,
                isPlayer: row.isPlayer,
                points: pts,
              });
            }
          });
          return Array.from(map.values()).sort((a, b) => b.points - a.points);
        });
      }
    },
    [updateProfile],
  );

  const handleNextGpRound = useCallback(() => {
    setGpRoundIndex((prev) => {
      if (prev === null) return null;
      const nextIdx = prev + 1;
      if (nextIdx < TRACK_DEFINITIONS.length) {
        setTrackId(TRACK_DEFINITIONS[nextIdx].id);
        return nextIdx;
      }
      return prev;
    });
  }, []);

  if (screen === 'race') {
    return (
      <RaceView
        key={`${trackId}-${mode}-${gpRoundIndex ?? 'single'}`}
        trackId={trackId}
        mode={mode}
        difficulty={difficulty}
        p1CarId={p1CarId}
        p2CarId={p2CarId}
        controlScheme={profile.controlScheme}
        upgrades={profile.upgrades}
        soundEnabled={profile.soundEnabled}
        gpRoundIndex={gpRoundIndex}
        gpStandings={gpStandings}
        onControlSchemeChange={handleControlSchemeChange}
        onToggleSound={handleToggleSound}
        onRaceFinished={handleRaceFinished}
        onNextGpRound={handleNextGpRound}
        onExitToMenu={() => setScreen('menu')}
      />
    );
  }

  return (
    <>
      <MainMenu
        mode={mode}
        trackId={trackId}
        difficulty={difficulty}
        p1CarId={p1CarId}
        p2CarId={p2CarId}
        controlScheme={profile.controlScheme}
        profile={profile}
        onModeChange={setMode}
        onTrackChange={setTrackId}
        onDifficultyChange={setDifficulty}
        onP1CarChange={setP1CarId}
        onP2CarChange={setP2CarId}
        onControlSchemeChange={handleControlSchemeChange}
        onOpenGarage={() => setShowGarage(true)}
        onToggleSound={handleToggleSound}
        onStartRace={handleStartRace}
      />
      <GarageModal
        open={showGarage}
        profile={profile}
        onUpgrade={handleUpgrade}
        onClose={() => setShowGarage(false)}
      />
    </>
  );
};

export default App;
