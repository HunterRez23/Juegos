import { ColorSwatch } from './types';

export const FOUND_WORD_PALETTE: ColorSwatch[] = [
  {
    id: 'emerald',
    pillDark: 'rgba(16, 185, 129, 0.34)',
    pillLight: 'rgba(16, 185, 129, 0.24)',
    strokeDark: 'rgba(52, 211, 153, 0.85)',
    strokeLight: 'rgba(5, 150, 105, 0.72)',
    dot: '#10b981',
  },
  {
    id: 'sky',
    pillDark: 'rgba(14, 165, 233, 0.34)',
    pillLight: 'rgba(14, 165, 233, 0.23)',
    strokeDark: 'rgba(56, 189, 248, 0.88)',
    strokeLight: 'rgba(2, 132, 199, 0.72)',
    dot: '#0ea5e9',
  },
  {
    id: 'violet',
    pillDark: 'rgba(139, 92, 246, 0.36)',
    pillLight: 'rgba(139, 92, 246, 0.22)',
    strokeDark: 'rgba(167, 139, 250, 0.88)',
    strokeLight: 'rgba(124, 58, 237, 0.72)',
    dot: '#8b5cf6',
  },
  {
    id: 'rose',
    pillDark: 'rgba(244, 63, 94, 0.34)',
    pillLight: 'rgba(244, 63, 94, 0.21)',
    strokeDark: 'rgba(251, 113, 133, 0.88)',
    strokeLight: 'rgba(225, 29, 72, 0.72)',
    dot: '#f43f5e',
  },
  {
    id: 'amber',
    pillDark: 'rgba(245, 158, 11, 0.34)',
    pillLight: 'rgba(245, 158, 11, 0.25)',
    strokeDark: 'rgba(251, 191, 36, 0.88)',
    strokeLight: 'rgba(217, 119, 6, 0.75)',
    dot: '#f59e0b',
  },
  {
    id: 'cyan',
    pillDark: 'rgba(6, 182, 212, 0.34)',
    pillLight: 'rgba(6, 182, 212, 0.24)',
    strokeDark: 'rgba(34, 211, 238, 0.88)',
    strokeLight: 'rgba(8, 145, 178, 0.72)',
    dot: '#06b6d4',
  },
  {
    id: 'fuchsia',
    pillDark: 'rgba(217, 70, 239, 0.33)',
    pillLight: 'rgba(217, 70, 239, 0.2)',
    strokeDark: 'rgba(232, 121, 249, 0.88)',
    strokeLight: 'rgba(192, 38, 211, 0.72)',
    dot: '#d946ef',
  },
  {
    id: 'orange',
    pillDark: 'rgba(249, 115, 22, 0.34)',
    pillLight: 'rgba(249, 115, 22, 0.23)',
    strokeDark: 'rgba(251, 146, 60, 0.88)',
    strokeLight: 'rgba(234, 88, 12, 0.72)',
    dot: '#f97316',
  },
  {
    id: 'lime',
    pillDark: 'rgba(132, 204, 22, 0.33)',
    pillLight: 'rgba(132, 204, 22, 0.24)',
    strokeDark: 'rgba(163, 230, 53, 0.86)',
    strokeLight: 'rgba(101, 163, 13, 0.75)',
    dot: '#84cc16',
  },
  {
    id: 'indigo',
    pillDark: 'rgba(99, 102, 241, 0.36)',
    pillLight: 'rgba(99, 102, 241, 0.22)',
    strokeDark: 'rgba(129, 140, 248, 0.88)',
    strokeLight: 'rgba(79, 70, 229, 0.74)',
    dot: '#6366f1',
  },
  {
    id: 'teal',
    pillDark: 'rgba(20, 184, 166, 0.34)',
    pillLight: 'rgba(20, 184, 166, 0.23)',
    strokeDark: 'rgba(45, 212, 191, 0.88)',
    strokeLight: 'rgba(13, 148, 136, 0.74)',
    dot: '#14b8a6',
  },
  {
    id: 'pink',
    pillDark: 'rgba(236, 72, 153, 0.34)',
    pillLight: 'rgba(236, 72, 153, 0.21)',
    strokeDark: 'rgba(244, 114, 182, 0.88)',
    strokeLight: 'rgba(219, 39, 119, 0.72)',
    dot: '#ec4899',
  },
];

export function getSwatch(index: number): ColorSwatch {
  return FOUND_WORD_PALETTE[((index % FOUND_WORD_PALETTE.length) + FOUND_WORD_PALETTE.length) % FOUND_WORD_PALETTE.length];
}
