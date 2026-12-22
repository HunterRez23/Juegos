import React, { useRef } from 'react';
import { RotateCcw } from 'lucide-react';
import { CueSpin } from '../game/types';

interface SpinControlProps {
  spin: CueSpin;
  disabled?: boolean;
  onChange: (spin: CueSpin) => void;
}

function describeSpin(spin: CueSpin): string {
  const ax = Math.abs(spin.x);
  const ay = Math.abs(spin.y);
  if (ax < 0.14 && ay < 0.14) return 'Center Stun';
  const parts: string[] = [];
  if (spin.y >= 0.14) parts.push('Follow');
  else if (spin.y <= -0.14) parts.push('Draw');
  if (spin.x <= -0.14) parts.push('Left');
  else if (spin.x >= 0.14) parts.push('Right');
  return parts.join(' + ');
}

export const SpinControl: React.FC<SpinControlProps> = ({ spin, disabled, onChange }) => {
  const discRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const updateFromEvent = (clientX: number, clientY: number) => {
    const el = discRef.current;
    if (!el || disabled) return;
    const rect = el.getBoundingClientRect();
    const r = rect.width / 2;
    let nx = (clientX - (rect.left + r)) / (r * 0.82);
    // Invert screen Y so top of ball = +1 (Follow/Topspin), bottom = -1 (Draw/Backspin)
    let ny = -((clientY - (rect.top + r)) / (r * 0.82));
    const mag = Math.hypot(nx, ny);
    if (mag > 1) {
      nx /= mag;
      ny /= mag;
    }
    if (mag < 0.1) {
      nx = 0;
      ny = 0;
    }
    onChange({ x: nx, y: ny });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = true;
    updateFromEvent(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    updateFromEvent(e.clientX, e.clientY);
  };

  const handlePointerUp = () => {
    draggingRef.current = false;
  };

  const isOffCenter = Math.hypot(spin.x, spin.y) > 0.05;
  const dotLeft = 50 + spin.x * 38;
  const dotTop = 50 - spin.y * 38;

  return (
    <div className={`spin-widget ${disabled ? 'is-disabled' : ''}`}>
      <div className="spin-widget-head">
        <span className="spin-kicker">CUE SPIN</span>
        {isOffCenter && (
          <button
            type="button"
            className="spin-reset-btn"
            onClick={() => onChange({ x: 0, y: 0 })}
            title="Reset spin to center"
          >
            <RotateCcw size={11} />
          </button>
        )}
      </div>

      <div
        ref={discRef}
        className="spin-ball-disc"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onDoubleClick={() => !disabled && onChange({ x: 0, y: 0 })}
        title="Click or drag to set Top Follow, Bottom Draw, or Left/Right English"
      >
        <span className="spin-axis-h" />
        <span className="spin-axis-v" />
        <span className="spin-ring-inner" />
        <span
          className="spin-chalk-dot"
          style={{ left: `${dotLeft}%`, top: `${dotTop}%` }}
        />
      </div>

      <span className="spin-label">{describeSpin(spin)}</span>
    </div>
  );
};
