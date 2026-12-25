import { DifficultyConfig, MazeDifficultyId, PenColorId } from './types';

export const DIFFICULTIES: Record<MazeDifficultyId, DifficultyConfig> = {
  easy: { id: 'easy', label: 'Easy', cols: 12, rows: 10 },
  medium: { id: 'medium', label: 'Medium', cols: 20, rows: 14 },
  hard: { id: 'hard', label: 'Hard', cols: 30, rows: 20 },
  giant: { id: 'giant', label: 'Giant', cols: 42, rows: 28 },
};

export const DIFFICULTY_ORDER: MazeDifficultyId[] = ['easy', 'medium', 'hard', 'giant'];

export const PEN_COLORS: Record<
  PenColorId,
  { id: PenColorId; label: string; hex: string; softRgba: string }
> = {
  blue: { id: 'blue', label: 'Ocean Blue', hex: '#2563eb', softRgba: 'rgba(37, 99, 235, 0.16)' },
  red: { id: 'red', label: 'Coral Red', hex: '#e11d48', softRgba: 'rgba(225, 29, 72, 0.16)' },
  emerald: { id: 'emerald', label: 'Emerald', hex: '#059669', softRgba: 'rgba(5, 150, 105, 0.16)' },
  pencil: { id: 'pencil', label: 'Graphite', hex: '#475569', softRgba: 'rgba(71, 85, 105, 0.16)' },
};

export const PEN_ORDER: PenColorId[] = ['blue', 'red', 'emerald', 'pencil'];
