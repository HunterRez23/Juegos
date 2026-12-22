import React from 'react';
import { BALL_COLORS } from '../game/table';
import { BallGroup, BallState, PoolVariant } from '../game/types';

interface BallChipProps {
  id: number;
  pocketed: boolean;
  highlighted?: boolean;
}

const BallChip: React.FC<BallChipProps> = ({ id, pocketed, highlighted }) => {
  const meta = BALL_COLORS[id];
  return (
    <span
      className={`hud-ball-chip ${meta.stripe ? 'is-stripe' : 'is-solid'} ${
        pocketed ? 'is-pocketed' : ''
      } ${highlighted ? 'is-target' : ''}`}
      style={{ '--ball-col': meta.color } as React.CSSProperties}
      title={`Ball #${id}${pocketed ? ' (Pocketed)' : ''}`}
    >
      <span className="hud-ball-num">{id}</span>
    </span>
  );
};

interface BallRackTrayProps {
  variant: PoolVariant;
  balls: BallState[];
  group?: BallGroup;
  lowestTargetId?: number | null;
}

export const BallRackTray: React.FC<BallRackTrayProps> = ({
  variant,
  balls,
  group,
  lowestTargetId,
}) => {
  const pocketedSet = new Set(balls.filter((b) => b.pocketed).map((b) => b.id));

  if (variant === '9ball') {
    return (
      <div className="ball-tray nine-tray">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((id) => (
          <BallChip
            key={id}
            id={id}
            pocketed={pocketedSet.has(id)}
            highlighted={lowestTargetId === id}
          />
        ))}
      </div>
    );
  }

  if (!group) {
    return <span className="open-suit-tag">Open Table</span>;
  }

  const ids = group === 'solids' ? [1, 2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 14, 15];
  const allCleared = ids.every((id) => pocketedSet.has(id));

  return (
    <div className="ball-tray">
      {ids.map((id) => (
        <BallChip key={id} id={id} pocketed={pocketedSet.has(id)} />
      ))}
      {allCleared && (
        <BallChip id={8} pocketed={pocketedSet.has(8)} highlighted={!pocketedSet.has(8)} />
      )}
    </div>
  );
};
