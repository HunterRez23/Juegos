import { CarId, CarSpec, CarStats, UpgradeLevels } from './types';

export const CAR_ROSTER: CarSpec[] = [
  {
    id: 'vipera',
    name: 'Vipera GT-R',
    archetype: 'Balanced',
    tagline: 'Razor-sharp all-rounder built for every circuit',
    primaryColor: '#f43f5e',
    secondaryColor: '#ffffff',
    accentColor: '#fb7185',
    number: '07',
    stats: {
      topSpeed: 890,
      accel: 860,
      handling: 4.55,
      grip: 10.2,
      driftBoost: 1.1,
      nitroPower: 1.26,
    },
    ratings: { speed: 8, accel: 8, handling: 8, drift: 8 },
  },
  {
    id: 'apex',
    name: 'Apex Drift RS',
    archetype: 'Drift Spec',
    tagline: 'Playful rear end that turns hairpins into turbo',
    primaryColor: '#06b6d4',
    secondaryColor: '#0f172a',
    accentColor: '#22d3ee',
    number: '86',
    stats: {
      topSpeed: 875,
      accel: 890,
      handling: 4.8,
      grip: 9.2,
      driftBoost: 1.4,
      nitroPower: 1.3,
    },
    ratings: { speed: 7, accel: 9, handling: 9, drift: 10 },
  },
  {
    id: 'titan',
    name: 'Titan V10',
    archetype: 'Top Speed',
    tagline: 'Brutal straight-line thrust with heavy momentum',
    primaryColor: '#f59e0b',
    secondaryColor: '#18181b',
    accentColor: '#fbbf24',
    number: '10',
    stats: {
      topSpeed: 940,
      accel: 920,
      handling: 4.2,
      grip: 9.6,
      driftBoost: 1.0,
      nitroPower: 1.31,
    },
    ratings: { speed: 10, accel: 9, handling: 7, drift: 7 },
  },
  {
    id: 'kaze',
    name: 'Kaze Aero',
    archetype: 'Corner Carver',
    tagline: 'Glue-like downforce for fearless late apexes',
    primaryColor: '#10b981',
    secondaryColor: '#ecfdf5',
    accentColor: '#34d399',
    number: '24',
    stats: {
      topSpeed: 870,
      accel: 875,
      handling: 5.0,
      grip: 11.6,
      driftBoost: 1.04,
      nitroPower: 1.24,
    },
    ratings: { speed: 7, accel: 8, handling: 10, drift: 7 },
  },
];

export const AI_DRIVERS = [
  { name: 'M. Rossi', carId: 'titan' as CarId, color: '#f97316', accent: '#fdba74', number: '12' },
  { name: 'K. Sato', carId: 'apex' as CarId, color: '#38bdf8', accent: '#7dd3fc', number: '22' },
  { name: 'E. Lindqvist', carId: 'kaze' as CarId, color: '#a855f7', accent: '#d8b4fe', number: '44' },
  { name: 'L. Navarro', carId: 'vipera' as CarId, color: '#eab308', accent: '#fde047', number: '19' },
  { name: 'R. Vance', carId: 'apex' as CarId, color: '#ec4899', accent: '#f9a8d4', number: '88' },
];

export const UPGRADE_COSTS = [250, 500, 900]; // Tier 1, Tier 2, Tier 3

export function getCarById(id: CarId): CarSpec {
  return CAR_ROSTER.find((c) => c.id === id) ?? CAR_ROSTER[0];
}

export function applyUpgradesToStats(base: CarStats, upgrades: UpgradeLevels): CarStats {
  return {
    topSpeed: base.topSpeed * (1 + upgrades.engine * 0.032),
    accel: base.accel * (1 + upgrades.engine * 0.045),
    handling: base.handling * (1 + upgrades.tires * 0.03),
    grip: base.grip * (1 + upgrades.tires * 0.045),
    driftBoost: base.driftBoost * (1 + upgrades.turbo * 0.09),
    nitroPower: base.nitroPower + upgrades.turbo * 0.025,
  };
}
