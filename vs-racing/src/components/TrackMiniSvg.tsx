import React, { useMemo } from 'react';
import { BuiltTrack } from '../game/types';

interface MinimapDot {
  id: string;
  x: number;
  y: number;
  color: string;
  isPlayer: boolean;
  playerSlot: 1 | 2 | null;
}

interface TrackMiniSvgProps {
  track: BuiltTrack;
  racers?: MinimapDot[];
  accent?: string;
  className?: string;
}

export const TrackMiniSvg: React.FC<TrackMiniSvgProps> = ({
  track,
  racers,
  accent,
  className = '',
}) => {
  const { pathD, viewBox, startPt, unit } = useMemo(() => {
    const pts = track.samples.filter((_, idx) => idx % 3 === 0);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }

    const span = Math.max(maxX - minX, maxY - minY, 1000);
    const pad = span * 0.085;
    const vb = `${minX - pad} ${minY - pad} ${maxX - minX + pad * 2} ${maxY - minY + pad * 2}`;
    const d =
      pts
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(0)},${p.y.toFixed(0)}`)
        .join(' ') + ' Z';

    return { pathD: d, viewBox: vb, startPt: track.samples[0], unit: span / 100 };
  }, [track]);

  const strokeColor = accent ?? track.def.theme.curbA;

  return (
    <svg viewBox={viewBox} className={`track-mini-svg ${className}`} aria-hidden="true">
      {/* Subtle outer road halo */}
      <path
        d={pathD}
        fill="none"
        stroke="rgba(255,255,255,0.16)"
        strokeWidth={unit * 4.4}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {/* Main track ribbon */}
      <path
        d={pathD}
        fill="none"
        stroke={strokeColor}
        strokeWidth={unit * 2.15}
        strokeLinejoin="round"
        strokeLinecap="round"
        opacity="0.92"
      />
      {/* Start/Finish marker */}
      <circle
        cx={startPt.x}
        cy={startPt.y}
        r={unit * 2.1}
        fill="#ffffff"
        stroke="#0f172a"
        strokeWidth={unit * 0.75}
      />
      {/* Live racer dots */}
      {racers?.map((r) => (
        <g key={r.id}>
          {r.isPlayer && (
            <circle
              cx={r.x}
              cy={r.y}
              r={unit * 4.0}
              fill="none"
              stroke={r.playerSlot === 2 ? '#22d3ee' : '#f43f5e'}
              strokeWidth={unit * 1.0}
              opacity="0.92"
            />
          )}
          <circle
            cx={r.x}
            cy={r.y}
            r={r.isPlayer ? unit * 2.6 : unit * 1.9}
            fill={r.isPlayer ? '#ffffff' : r.color}
            stroke="#090d16"
            strokeWidth={unit * 0.55}
          />
        </g>
      ))}
    </svg>
  );
};
