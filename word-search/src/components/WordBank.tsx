import React from 'react';
import { Check, EyeOff } from 'lucide-react';
import { getSwatch } from '../engine/palette';
import { FoundWord, PlacedWord } from '../engine/types';

interface WordBankProps {
  placedWords: PlacedWord[];
  foundWords: FoundWord[];
  mysteryMode: boolean;
  onHoverFoundWord: (word: string | null) => void;
}

export const WordBank: React.FC<WordBankProps> = ({
  placedWords,
  foundWords,
  mysteryMode,
  onHoverFoundWord,
}) => {
  const foundMap = new Map(foundWords.map((fw) => [fw.word, fw]));
  const total = placedWords.length;
  const foundCount = foundWords.length;
  const progressPct = total > 0 ? Math.round((foundCount / total) * 100) : 0;

  return (
    <aside className="word-bank-card" aria-label="Word list">
      <div className="word-bank-header">
        <div>
          <h2 className="word-bank-title">Words to Find</h2>
          {mysteryMode && (
            <span className="mystery-pill">
              <EyeOff size={12} />
              Mystery Mode
            </span>
          )}
        </div>
        <div className="word-bank-counter">
          <span className="counter-num">{foundCount}</span>
          <span className="counter-sep">/</span>
          <span className="counter-total">{total}</span>
        </div>
      </div>

      <div className="progress-track" aria-hidden="true">
        <div className="progress-fill" style={{ width: `${progressPct}%` }} />
      </div>

      <ul className="word-list">
        {placedWords.map((pw) => {
          const found = foundMap.get(pw.word);
          const swatch = found ? getSwatch(found.colorIndex) : null;
          const displayLabel =
            !found && mysteryMode ? '•'.repeat(pw.word.length) : pw.word;

          return (
            <li
              key={pw.word}
              className={`word-item ${found ? 'is-found' : ''} ${
                !found && mysteryMode ? 'is-masked' : ''
              }`}
              onMouseEnter={() => found && onHoverFoundWord(pw.word)}
              onMouseLeave={() => found && onHoverFoundWord(null)}
            >
              <span
                className="word-dot"
                style={
                  swatch
                    ? { backgroundColor: swatch.dot, boxShadow: `0 0 10px ${swatch.dot}80` }
                    : undefined
                }
              >
                {found && <Check size={10} strokeWidth={3} />}
              </span>
              <span className="word-text">{displayLabel}</span>
              {!found && mysteryMode && (
                <span className="word-len-badge">{pw.word.length}</span>
              )}
            </li>
          );
        })}
      </ul>

      <div className="word-bank-footer">
        <span>Drag or click endpoints</span>
        <span className="shortcut-hint">
          <kbd>H</kbd> Hint · <kbd>P</kbd> Pause
        </span>
      </div>
    </aside>
  );
};
