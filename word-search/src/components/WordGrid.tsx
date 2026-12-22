import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import {
  coordsEqual,
  extractWordFromCells,
  getCellsBetween,
  snapPointerToCell,
} from '../engine/geometry';
import { getSwatch } from '../engine/palette';
import { Coord, FoundWord, Puzzle } from '../engine/types';
import { soundEngine } from '../utils/sound';
import { ThemeMode } from '../utils/storage';

interface WordGridProps {
  puzzle: Puzzle;
  foundWords: FoundWord[];
  theme: ThemeMode;
  paused: boolean;
  completed: boolean;
  hintCells: Coord[];
  highlightedWord: string | null;
  lastFoundWord: string | null;
  shakeSelection: boolean;
  onSelectionChange: (preview: string, cells: Coord[]) => void;
  onCommitSelection: (cells: Coord[]) => void;
  onResume: () => void;
}

interface PillGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
  angleDeg: number;
  cx: number;
  cy: number;
}

function computePillGeometry(start: Coord, end: Coord, thickness = 0.74): PillGeometry {
  const x1 = start.col + 0.5;
  const y1 = start.row + 0.5;
  const x2 = end.col + 0.5;
  const y2 = end.row + 0.5;
  const cx = (x1 + x2) / 2;
  const cy = (y1 + y2) / 2;
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const angleDeg = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  const width = dist + thickness;
  return {
    x: cx - width / 2,
    y: cy - thickness / 2,
    width,
    height: thickness,
    angleDeg,
    cx,
    cy,
  };
}

export const WordGrid: React.FC<WordGridProps> = ({
  puzzle,
  foundWords,
  theme,
  paused,
  completed,
  hintCells,
  highlightedWord,
  lastFoundWord,
  shakeSelection,
  onSelectionChange,
  onCommitSelection,
  onResume,
}) => {
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const [dragStart, setDragStart] = useState<Coord | null>(null);
  const [dragEnd, setDragEnd] = useState<Coord | null>(null);
  const [isPointerDown, setIsPointerDown] = useState(false);
  const [anchorCell, setAnchorCell] = useState<Coord | null>(null);
  const hasDraggedRef = useRef(false);
  const prevLenRef = useRef(0);

  const gridSize = puzzle.gridSize;

  // Reset transient selection whenever puzzle changes
  useEffect(() => {
    setDragStart(null);
    setDragEnd(null);
    setAnchorCell(null);
    setIsPointerDown(false);
    hasDraggedRef.current = false;
    prevLenRef.current = 0;
    onSelectionChange('', []);
  }, [puzzle.id, onSelectionChange]);

  // Escape cancels click-anchor selection
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDragStart(null);
        setDragEnd(null);
        setAnchorCell(null);
        setIsPointerDown(false);
        onSelectionChange('', []);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onSelectionChange]);

  const activeCells = useMemo(() => {
    if (dragStart && dragEnd) {
      return getCellsBetween(dragStart, dragEnd) ?? [dragStart];
    }
    if (anchorCell) {
      return [anchorCell];
    }
    return [];
  }, [dragStart, dragEnd, anchorCell]);

  const activeCellKeys = useMemo(() => {
    const set = new Set<string>();
    for (const c of activeCells) {
      set.add(`${c.row}:${c.col}`);
    }
    return set;
  }, [activeCells]);

  const hintCellKeys = useMemo(() => {
    const set = new Set<string>();
    for (const c of hintCells) {
      set.add(`${c.row}:${c.col}`);
    }
    return set;
  }, [hintCells]);

  const justFoundKeys = useMemo(() => {
    const set = new Set<string>();
    if (!lastFoundWord) return set;
    const match = foundWords.find((w) => w.word === lastFoundWord);
    if (!match) return set;
    for (const c of match.cells) {
      set.add(`${c.row}:${c.col}`);
    }
    return set;
  }, [foundWords, lastFoundWord]);

  const foundCellKeys = useMemo(() => {
    const set = new Set<string>();
    for (const fw of foundWords) {
      for (const c of fw.cells) {
        set.add(`${c.row}:${c.col}`);
      }
    }
    return set;
  }, [foundWords]);

  useEffect(() => {
    const word = extractWordFromCells(puzzle.grid, activeCells);
    onSelectionChange(word, activeCells);
  }, [activeCells, puzzle.grid, onSelectionChange]);

  const getCellFromClientPoint = useCallback(
    (clientX: number, clientY: number): Coord | null => {
      const el = surfaceRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const relX = clientX - rect.left;
      const relY = clientY - rect.top;
      const col = Math.floor((relX / rect.width) * gridSize);
      const row = Math.floor((relY / rect.height) * gridSize);
      if (row < 0 || row >= gridSize || col < 0 || col >= gridSize) {
        return null;
      }
      return { row, col };
    },
    [gridSize],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (paused || completed) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const cell = getCellFromClientPoint(e.clientX, e.clientY);
    if (!cell) return;

    // Click-anchor completion: if user previously tapped a start cell and now clicks an endpoint
    if (anchorCell && !coordsEqual(anchorCell, cell)) {
      const line = getCellsBetween(anchorCell, cell);
      if (line && line.length >= 2) {
        setAnchorCell(null);
        setDragStart(null);
        setDragEnd(null);
        onCommitSelection(line);
        return;
      }
    }

    // Starting a drag on a non-collinear cell clears any old click-anchor ring
    if (anchorCell && !coordsEqual(anchorCell, cell)) {
      setAnchorCell(null);
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    setIsPointerDown(true);
    setDragStart(cell);
    setDragEnd(cell);
    hasDraggedRef.current = false;
    prevLenRef.current = 1;
    soundEngine.playSelectStep(0);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPointerDown || !dragStart || paused || completed) return;
    const el = surfaceRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const cellStep = rect.width / gridSize;
    const startCenterX = rect.left + (dragStart.col + 0.5) * cellStep;
    const startCenterY = rect.top + (dragStart.row + 0.5) * cellStep;
    const dx = e.clientX - startCenterX;
    const dy = e.clientY - startCenterY;

    const snapped = snapPointerToCell(dragStart, dx, dy, cellStep, gridSize);
    if (!dragEnd || !coordsEqual(snapped, dragEnd)) {
      if (!coordsEqual(snapped, dragStart)) {
        hasDraggedRef.current = true;
      }
      setDragEnd(snapped);
      const cells = getCellsBetween(dragStart, snapped) ?? [dragStart];
      if (cells.length !== prevLenRef.current) {
        prevLenRef.current = cells.length;
        soundEngine.playSelectStep(cells.length - 1);
      }
    }
  };

  const finishDrag = () => {
    if (!isPointerDown || !dragStart) return;
    setIsPointerDown(false);

    if (hasDraggedRef.current && dragEnd && !coordsEqual(dragStart, dragEnd)) {
      const line = getCellsBetween(dragStart, dragEnd);
      setDragStart(null);
      setDragEnd(null);
      setAnchorCell(null);
      if (line && line.length >= 2) {
        onCommitSelection(line);
      }
      return;
    }

    // Short click on a single cell toggles click-to-select anchor mode
    if (anchorCell && coordsEqual(anchorCell, dragStart)) {
      setAnchorCell(null);
    } else {
      setAnchorCell(dragStart);
    }
    setDragStart(null);
    setDragEnd(null);
  };

  const activePill = useMemo(() => {
    if (activeCells.length === 0) return null;
    return computePillGeometry(activeCells[0], activeCells[activeCells.length - 1], 0.78);
  }, [activeCells]);

  return (
    <div className={`board-shell ${shakeSelection ? 'is-shaking' : ''}`}>
      <div
        ref={surfaceRef}
        className={`board-surface ${paused ? 'is-paused' : ''}`}
        data-size={gridSize}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        role="grid"
        aria-label={`Word search grid ${gridSize} by ${gridSize}`}
      >
        {/* Vector capsule overlay aligned strictly to normalized [0..gridSize] coordinates */}
        <svg
          className="board-svg"
          viewBox={`0 0 ${gridSize} ${gridSize}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {/* Found word pills */}
          {foundWords.map((fw) => {
            const swatch = getSwatch(fw.colorIndex);
            const pill = computePillGeometry(fw.start, fw.end, 0.74);
            const isHighlighted = highlightedWord === fw.word;
            const isRecent = lastFoundWord === fw.word;
            const fill = theme === 'dark' ? swatch.pillDark : swatch.pillLight;
            const stroke = theme === 'dark' ? swatch.strokeDark : swatch.strokeLight;

            return (
              <g
                key={`${fw.word}-${fw.foundAtMs}`}
                className={`pill-group ${isHighlighted ? 'is-highlighted' : ''} ${
                  isRecent ? 'is-recent' : ''
                }`}
              >
                <rect
                  x={pill.x}
                  y={pill.y}
                  width={pill.width}
                  height={pill.height}
                  rx={pill.height / 2}
                  ry={pill.height / 2}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={isHighlighted ? 0.08 : 0.048}
                  transform={`rotate(${pill.angleDeg} ${pill.cx} ${pill.cy})`}
                />
              </g>
            );
          })}

          {/* Live active drag/anchor selection pill */}
          {activePill && (
            <rect
              className="active-selection-pill"
              x={activePill.x}
              y={activePill.y}
              width={activePill.width}
              height={activePill.height}
              rx={activePill.height / 2}
              ry={activePill.height / 2}
              transform={`rotate(${activePill.angleDeg} ${activePill.cx} ${activePill.cy})`}
            />
          )}
        </svg>

        {/* Letter cells */}
        <div
          className="board-cells"
          style={{
            gridTemplateColumns: `repeat(${gridSize}, 1fr)`,
            gridTemplateRows: `repeat(${gridSize}, 1fr)`,
          }}
        >
          {puzzle.grid.map((rowArr, rowIdx) =>
            rowArr.map((letter, colIdx) => {
              const key = `${rowIdx}:${colIdx}`;
              const isSelected = activeCellKeys.has(key);
              const isHint = hintCellKeys.has(key);
              const isFound = foundCellKeys.has(key);
              const isJustFound = justFoundKeys.has(key);
              const isAnchor =
                anchorCell !== null && anchorCell.row === rowIdx && anchorCell.col === colIdx;

              return (
                <div
                  key={key}
                  role="gridcell"
                  className={[
                    'grid-cell',
                    isSelected ? 'is-selected' : '',
                    isFound ? 'is-found' : '',
                    isHint ? 'is-hinted' : '',
                    isJustFound ? 'is-just-found' : '',
                    isAnchor ? 'is-anchor' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <span className="cell-letter">{letter}</span>
                  {isHint && <span className="hint-ring" aria-hidden="true" />}
                </div>
              );
            }),
          )}
        </div>
      </div>

      {paused && !completed && (
        <div className="board-pause-overlay">
          <div className="pause-card">
            <p className="pause-kicker">Timer Paused</p>
            <h3>Take a breather</h3>
            <p className="pause-sub">Letters are hidden while paused to keep times fair.</p>
            <button type="button" className="btn-primary" onClick={onResume}>
              <Play size={16} />
              <span>Resume Puzzle</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
