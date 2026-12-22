import React from 'react';
import { CarSpec } from '../game/types';

interface CarPreviewSvgProps {
  car: CarSpec;
  className?: string;
}

function getSilhouettePath(id: CarSpec['id']): string {
  if (id === 'titan') {
    return 'M -26 -12 L -14 -14.2 Q -2 -11.2 8 -14.2 Q 22 -13.8 28 -5.5 Q 30 0 28 5.5 Q 22 13.8 8 14.2 Q -2 11.2 -14 14.2 L -26 12 Q -28 0 -26 -12 Z';
  }
  if (id === 'kaze') {
    return 'M -25 -13.5 L -10 -14 Q 2 -12.5 11 -13 Q 22 -11 29 -3.5 Q 30 0 29 3.5 Q 22 11 11 13 Q 2 12.5 -10 14 L -25 13.5 Q -27 0 -25 -13.5 Z';
  }
  if (id === 'apex') {
    return 'M -25 -13 L -17 -14.2 L -8 -13.6 L 8 -13.2 L 18 -13.8 Q 27 -11.5 27.5 -4 L 27.5 4 Q 27 11.5 18 13.8 L 8 13.2 L -8 13.6 L -17 14.2 L -25 13 Q -27 0 -25 -13 Z';
  }
  return 'M -25 -12.8 Q -15 -14.6 -5 -12.8 Q 6 -12.5 16 -13.6 Q 26 -11.8 28 -4.5 Q 29 0 28 4.5 Q 26 11.8 16 13.6 Q 6 12.5 -5 12.8 Q -15 14.6 -25 12.8 Q -27.5 0 -25 -12.8 Z';
}

export const CarPreviewSvg: React.FC<CarPreviewSvgProps> = ({ car, className = '' }) => {
  const gradId = `car-paint-${car.id}`;
  const glassId = `car-glass-${car.id}`;
  const clipId = `car-clip-${car.id}`;
  const silhouette = getSilhouettePath(car.id);

  return (
    <svg viewBox="-34 -20 68 40" className={`car-preview-svg ${className}`} aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={car.primaryColor} stopOpacity="0.55" />
          <stop offset="25%" stopColor={car.primaryColor} />
          <stop offset="50%" stopColor={car.accentColor} />
          <stop offset="78%" stopColor={car.primaryColor} />
          <stop offset="100%" stopColor="#090d16" stopOpacity="0.88" />
        </linearGradient>
        <linearGradient id={glassId} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.65" />
          <stop offset="50%" stopColor="#38bdf8" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#0f172a" stopOpacity="0.1" />
        </linearGradient>
        <clipPath id={clipId}>
          <path d={silhouette} />
        </clipPath>
      </defs>

      {/* Soft grounded shadow */}
      <path d={silhouette} fill="rgba(0,0,0,0.45)" transform="translate(2.5, 4)" />

      {/* Carbon front splitter & rear diffuser */}
      <rect x="21" y="-12.5" width="9" height="25" rx="3" fill="#0f172a" />
      <rect x="28.5" y="-10.5" width="1.5" height="21" fill={car.accentColor} />
      <rect x="-29" y="-9.5" width="5" height="19" fill="#0b1120" />
      <rect x="-29.5" y="-6.2" width="3" height="2.6" fill="#cbd5e1" />
      <rect x="-29.5" y="3.6" width="3" height="2.6" fill="#cbd5e1" />

      {/* Performance tires */}
      <rect x="9" y="-16.2" width="12.5" height="6" rx="2" fill="#090d16" />
      <rect x="9" y="10.2" width="12.5" height="6" rx="2" fill="#090d16" />
      <rect x="-20.5" y="-16.5" width="12.5" height="6" rx="2" fill="#090d16" />
      <rect x="-20.5" y="10.5" width="12.5" height="6" rx="2" fill="#090d16" />

      {/* Sculpted metallic body */}
      <path d={silhouette} fill={`url(#${gradId})`} stroke="rgba(255,255,255,0.34)" strokeWidth="1" />

      {/* Clipped livery details */}
      <g clipPath={`url(#${clipId})`}>
        {car.id === 'apex' ? (
          <>
            <path d="M 8 -9 L 26 -7.5 L 26 7.5 L 8 9 Z" fill="#111827" />
            <rect x="14" y="-4.4" width="6.5" height="2" fill="rgba(255,255,255,0.18)" />
            <rect x="14" y="2.4" width="6.5" height="2" fill="rgba(255,255,255,0.18)" />
            <rect x="-24" y="-14.2" width="50" height="2" fill={car.accentColor} />
            <rect x="-24" y="12.2" width="50" height="2" fill={car.accentColor} />
          </>
        ) : car.id === 'titan' ? (
          <>
            <rect x="-26" y="-4.6" width="54" height="2.8" fill={car.secondaryColor} />
            <rect x="-26" y="1.8" width="54" height="2.8" fill={car.secondaryColor} />
            <rect x="-26" y="-0.7" width="54" height="1.4" fill={car.accentColor} />
          </>
        ) : car.id === 'kaze' ? (
          <>
            <rect x="-26" y="-2.2" width="54" height="4.4" fill={car.secondaryColor} opacity="0.88" />
            <rect x="-8" y="-13.5" width="13" height="3.6" rx="1.8" fill="#090d16" />
            <rect x="-8" y="9.9" width="13" height="3.6" rx="1.8" fill="#090d16" />
          </>
        ) : (
          <>
            <rect x="-26" y="-4.2" width="54" height="2.8" fill={car.secondaryColor} opacity="0.9" />
            <rect x="-26" y="1.4" width="54" height="2.8" fill={car.secondaryColor} opacity="0.9" />
            <rect x="13" y="-8.5" width="6.5" height="2.5" rx="1" fill="rgba(10,15,26,0.65)" />
            <rect x="13" y="6" width="6.5" height="2.5" rx="1" fill="rgba(10,15,26,0.65)" />
          </>
        )}
      </g>

      {/* Side mirrors */}
      <ellipse cx="6.5" cy="-13.6" rx="2.3" ry="3.5" fill={car.primaryColor} transform="rotate(-20 6.5 -13.6)" />
      <ellipse cx="6.5" cy="13.6" rx="2.3" ry="3.5" fill={car.primaryColor} transform="rotate(20 6.5 13.6)" />

      {/* Panoramic cockpit greenhouse */}
      <path
        d="M -14 -7.2 Q -2 -9.8 11.5 -7.8 Q 15.5 0 11.5 7.8 Q -2 9.8 -14 7.2 Q -16.5 0 -14 -7.2 Z"
        fill="#070c17"
      />
      <path
        d="M 4 -7.4 Q 10 -7.4 12.2 -5.6 Q 14.5 0 12.2 5.6 Q 10 7.4 4 7.4 Q 6.5 0 4 -7.4 Z"
        fill={`url(#${glassId})`}
      />

      {/* Sculpted roof */}
      <rect x="-8.5" y="-5.6" width="11" height="11.2" rx="3.4" fill={`url(#${gradId})`} />
      <rect x="-6.5" y="-4.2" width="7.5" height="2" rx="1" fill="rgba(255,255,255,0.26)" />

      {/* Rear engine louvers */}
      <rect x="-14.5" y="-4.6" width="1.2" height="9.2" fill="rgba(148,163,184,0.34)" />
      <rect x="-17" y="-4.2" width="1.2" height="8.4" fill="rgba(148,163,184,0.34)" />
      <rect x="-19.5" y="-3.8" width="1.2" height="7.6" fill="rgba(148,163,184,0.34)" />

      {car.id === 'titan' && <rect x="-23" y="-1" width="14" height="2" fill={car.secondaryColor} />}

      {/* Carbon GT Rear Wing */}
      <rect x="-23.5" y="-7" width="4" height="2" fill="#090d16" />
      <rect x="-23.5" y="5" width="4" height="2" fill="#090d16" />
      <rect x="-27.2" y="-13.8" width="5.8" height="27.6" rx="2" fill="#090d16" />
      <rect x="-27.2" y="-14.2" width="6.2" height="1.8" fill={car.accentColor} />
      <rect x="-27.2" y="12.4" width="6.2" height="1.8" fill={car.accentColor} />

      {/* LED Headlights & Taillights */}
      <rect x="21.5" y="-10.6" width="5" height="3" rx="1.2" fill="#fef08a" />
      <rect x="21.5" y="7.6" width="5" height="3" rx="1.2" fill="#fef08a" />
      <rect x="-26.8" y="-10.4" width="2.2" height="6.2" rx="1" fill="#ef4444" />
      <rect x="-26.8" y="4.2" width="2.2" height="6.2" rx="1" fill="#ef4444" />
    </svg>
  );
};
