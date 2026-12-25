import { DifficultyConfig, MazeDifficultyId, PenColorId } from './types';

export const DIFFICULTIES: Record<MazeDifficultyId, DifficultyConfig> = {
  easy: { id: 'easy', label: 'Easy', cols: 12, rows: 10 },
  medium: { id: 'medium', label: 'Medium', cols: 20, rows: 14 },
  hard: { id: 'hard', label: 'Hard', cols: 30, rows: 20 },
  giant: { id: 'giant', label: 'Giant', cols: 42, rows: 28 },
};

export const DIFFICULTY_ORDER: MazeDifficultyId[] = ['easy', 'medium', 'hard', 'giant'];

export const PEN_COLORS: Record<PenColorId, { id: PenColorId; label: string; hex: string }> = {
  pencil: { id: 'pencil', label: 'Pencil', hex: '#52525b' },
  red: { id: 'red', label: 'Red Pen', hex: '#dc2626' },
  blue: { id: 'blue', label: 'Blue Pen', hex: '#2563eb' },
};

export const PEN_ORDER: PenColorId[] = ['pencil', 'red', 'blue'];
