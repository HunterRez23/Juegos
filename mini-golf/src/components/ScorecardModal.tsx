import React from 'react';
import { Trophy, X } from 'lucide-react';
import { getWorldCourse, WORLD_THEMES } from '../game/courses';
import { MatchState } from '../game/types';

interface ScorecardModalProps {
  open: boolean;
  match: MatchState;
  onClose: () => void;
  onReplayCourse?: () => void;
  onOpenWorlds?: () => void;
}

function formatRelPar(diff: number): string {
  if (diff === 0) return 'E';
  return diff > 0 ? `+${diff}` : `${diff}`;
}

export const ScorecardModal: React.FC<ScorecardModalProps> = ({
  open,
  match,
  onClose,
  onReplayCourse,
  onOpenWorlds,
}) => {
  if (!open) return null;

  const course = getWorldCourse(match.worldId);
  const theme = WORLD_THEMES[match.worldId];
  const totalPar = course.reduce((s, h) => s + h.par, 0);

  const playerTotals = match.players.map((p) => {
    const strokes = p.holeStrokes.reduce((s, v) => s + v, 0);
    const playedPar = p.holeStrokes.reduce(
      (s, v, idx) => (v > 0 ? s + course[idx].par : s),
      0,
    );
    return { player: p, strokes, relPar: strokes - playedPar };
  });

  const sortedByBest = [...playerTotals].sort((a, b) => a.strokes - b.strokes);
  const isFinal = match.phase === 'courseComplete';

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="modal-card scorecard-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <span className="modal-kicker">{theme.name.toUpperCase()} · 9-HOLE TOUR</span>
            <h2>{isFinal ? 'Final Championship Scorecard' : 'Live Scorecard'}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close scorecard">
            <X size={16} />
          </button>
        </div>

        {isFinal && sortedByBest.length > 0 && (
          <div className="winner-banner">
            <Trophy size={22} />
            <div>
              <strong>
                {match.players.length > 1
                  ? `${sortedByBest[0].player.name} Wins the Course!`
                  : `Course Finished in ${sortedByBest[0].strokes} Strokes (${formatRelPar(sortedByBest[0].relPar)})`}
              </strong>
              <small>+80 Fairway Coins Course Completion Bonus!</small>
            </div>
          </div>
        )}

        <div className="score-table-wrap">
          <table className="score-table mono">
            <thead>
              <tr>
                <th>Hole</th>
                {course.map((h) => (
                  <th key={h.index}>{h.index + 1}</th>
                ))}
                <th>TOT</th>
                <th>PAR</th>
              </tr>
            </thead>
            <tbody>
              <tr className="par-row">
                <td>Par</td>
                {course.map((h) => (
                  <td key={h.index}>{h.par}</td>
                ))}
                <td>{totalPar}</td>
                <td>—</td>
              </tr>
              {playerTotals.map(({ player, strokes, relPar }) => (
                <tr key={player.id}>
                  <td className="player-col">
                    <span className="player-dot" style={{ background: player.color }} />
                    {player.name}
                  </td>
                  {player.holeStrokes.map((st, idx) => {
                    const par = course[idx].par;
                    let cls = '';
                    if (st === 1) cls = 'sc-ace';
                    else if (st > 0 && st <= par - 2) cls = 'sc-eagle';
                    else if (st > 0 && st === par - 1) cls = 'sc-birdie';
                    else if (st > par) cls = 'sc-bogey';
                    return (
                      <td key={idx} className={cls}>
                        {st > 0 ? st : '·'}
                      </td>
                    );
                  })}
                  <td className="tot-col">{strokes || '—'}</td>
                  <td className={relPar < 0 ? 'sc-birdie' : relPar > 0 ? 'sc-bogey' : ''}>
                    {strokes > 0 ? formatRelPar(relPar) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {isFinal && (
          <div className="victory-actions">
            {onOpenWorlds && (
              <button type="button" className="btn-secondary" onClick={onOpenWorlds}>
                Pick Another World
              </button>
            )}
            {onReplayCourse && (
              <button type="button" className="btn-primary" onClick={onReplayCourse}>
                Replay {theme.name}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
