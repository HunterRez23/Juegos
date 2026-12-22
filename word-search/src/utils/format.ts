import { DIFFICULTY_CONFIGS } from '../engine/geometry';
import { Puzzle } from '../engine/types';

export function formatTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function buildShareSummary(params: {
  puzzle: Puzzle;
  elapsedSeconds: number;
  hintsUsed: number;
  mysteryMode: boolean;
  dailyStreak: number;
}): string {
  const { puzzle, elapsedSeconds, hintsUsed, mysteryMode, dailyStreak } = params;
  const diff = DIFFICULTY_CONFIGS[puzzle.difficulty];
  const header = puzzle.dateKey
    ? `LexiGrid Daily · ${puzzle.dateKey}`
    : `LexiGrid · ${puzzle.categoryName}`;

  const badges = [
    `⏱️ ${formatTime(elapsedSeconds)}`,
    `🧩 ${diff.label} (${puzzle.gridSize}×${puzzle.gridSize})`,
    hintsUsed === 0 ? '✨ Flawless (0 hints)' : `💡 ${hintsUsed} hint${hintsUsed === 1 ? '' : 's'}`,
  ];

  if (mysteryMode) {
    badges.push('🕶️ Mystery Mode');
  }
  if (puzzle.dateKey && dailyStreak > 0) {
    badges.push(`🔥 ${dailyStreak}d streak`);
  }

  const wordDots = '🟩'.repeat(Math.min(puzzle.placedWords.length, 14));

  return `${header}\n${badges.join(' · ')}\n${wordDots}`;
}
