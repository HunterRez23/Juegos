import React, { useMemo, useState } from 'react';
import { Calendar, EyeOff, PenLine, Play, Sparkles, X } from 'lucide-react';
import { DIFFICULTY_CONFIGS } from '../engine/geometry';
import { getTodayDateKey } from '../engine/prng';
import { CategoryId, Difficulty } from '../engine/types';
import { parseCustomWords, WORD_CATEGORIES } from '../engine/wordPacks';

interface NewGameModalProps {
  open: boolean;
  initialCategory: CategoryId;
  initialDifficulty: Difficulty;
  initialMysteryMode: boolean;
  dailyCompletedToday: boolean;
  onClose: () => void;
  onStart: (options: {
    categoryId: CategoryId;
    difficulty: Difficulty;
    mysteryMode: boolean;
    customWordsRaw?: string;
  }) => void;
}

const SAMPLE_CUSTOM_WORDS =
  'AURORA, PRISM, VELOCITY, ZENITH, CIPHER, HORIZON, QUARTZ, ECLIPSE, ORBIT';

export const NewGameModal: React.FC<NewGameModalProps> = ({
  open,
  initialCategory,
  initialDifficulty,
  initialMysteryMode,
  dailyCompletedToday,
  onClose,
  onStart,
}) => {
  const [categoryId, setCategoryId] = useState<CategoryId>(initialCategory);
  const [difficulty, setDifficulty] = useState<Difficulty>(initialDifficulty);
  const [mysteryMode, setMysteryMode] = useState<boolean>(initialMysteryMode);
  const [customText, setCustomText] = useState<string>('');

  const gridSize = DIFFICULTY_CONFIGS[difficulty].gridSize;
  const parsedCustom = useMemo(
    () => parseCustomWords(customText, gridSize),
    [customText, gridSize],
  );
  const tooLongCount = useMemo(() => {
    const allTokens = customText
      .split(/[\s,;|]+/)
      .map((t) => t.replace(/[^a-zA-Z]/g, ''))
      .filter((w) => w.length > gridSize);
    return new Set(allTokens.map((w) => w.toUpperCase())).size;
  }, [customText, gridSize]);

  if (!open) return null;

  const todayKey = getTodayDateKey();
  const canStart = categoryId !== 'custom' || parsedCustom.length >= 3;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canStart) return;
    onStart({
      categoryId,
      difficulty,
      mysteryMode,
      customWordsRaw: categoryId === 'custom' ? customText : undefined,
    });
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="new-game-title">
      <div className="modal-card modal-studio" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <p className="modal-kicker">Puzzle Studio</p>
            <h2 id="new-game-title">Choose Your Puzzle</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="studio-form">
          <section className="studio-section">
            <label className="section-label">Mode &amp; Topic</label>

            <button
              type="button"
              className={`daily-feature-card ${categoryId === 'daily' ? 'is-active' : ''}`}
              onClick={() => setCategoryId('daily')}
            >
              <div className="daily-feature-icon">
                <Calendar size={18} />
              </div>
              <div className="daily-feature-copy">
                <div className="daily-feature-top">
                  <strong>Daily Challenge</strong>
                  <span className="daily-date-chip">{todayKey}</span>
                  {dailyCompletedToday && <span className="daily-done-chip">Solved Today</span>}
                </div>
                <span>Same curated puzzle for everyone today · Builds your daily streak</span>
              </div>
              <Sparkles size={16} className="daily-sparkle" />
            </button>

            <div className="category-grid">
              {WORD_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`category-card ${categoryId === cat.id ? 'is-active' : ''}`}
                  onClick={() => setCategoryId(cat.id)}
                >
                  <span
                    className="category-swatch"
                    style={{ backgroundColor: cat.accent, boxShadow: `0 0 12px ${cat.accent}66` }}
                  />
                  <div className="category-copy">
                    <strong>{cat.name}</strong>
                    <span>{cat.subtitle}</span>
                  </div>
                </button>
              ))}

              <button
                type="button"
                className={`category-card category-custom ${categoryId === 'custom' ? 'is-active' : ''}`}
                onClick={() => setCategoryId('custom')}
              >
                <span className="category-swatch custom-swatch">
                  <PenLine size={12} />
                </span>
                <div className="category-copy">
                  <strong>Custom Words</strong>
                  <span>Build a puzzle with your own words</span>
                </div>
              </button>
            </div>

            {categoryId === 'custom' && (
              <div className="custom-box">
                <div className="custom-box-top">
                  <span>Enter 3–14 words (3–{gridSize} letters each)</span>
                  <button
                    type="button"
                    className="text-link-btn"
                    onClick={() => setCustomText(SAMPLE_CUSTOM_WORDS)}
                  >
                    Fill sample words
                  </button>
                </div>
                <textarea
                  rows={3}
                  className="custom-textarea"
                  placeholder="Type or paste words separated by commas, spaces, or new lines..."
                  value={customText}
                  onChange={(e) => setCustomText(e.target.value)}
                />
                <div className="custom-chips">
                  {parsedCustom.length === 0 ? (
                    <span className="custom-hint">At least 3 valid A–Z words needed</span>
                  ) : (
                    <>
                      {parsedCustom.slice(0, 10).map((w) => (
                        <span key={w} className="custom-chip">
                          {w}
                        </span>
                      ))}
                      {parsedCustom.length > 10 && (
                        <span className="custom-chip is-more">+{parsedCustom.length - 10} more</span>
                      )}
                    </>
                  )}
                </div>
                {tooLongCount > 0 && (
                  <span className="custom-warn">
                    {tooLongCount} word{tooLongCount === 1 ? ' exceeds' : 's exceed'} {gridSize} letters — choose a larger grid to include {tooLongCount === 1 ? 'it' : 'them'}.
                  </span>
                )}
              </div>
            )}
          </section>

          <section className="studio-section">
            <label className="section-label">Difficulty</label>
            <div className="difficulty-grid">
              {(['relaxed', 'classic', 'master'] as Difficulty[]).map((diffKey) => {
                const cfg = DIFFICULTY_CONFIGS[diffKey];
                return (
                  <button
                    key={cfg.id}
                    type="button"
                    className={`difficulty-card ${difficulty === cfg.id ? 'is-active' : ''}`}
                    onClick={() => setDifficulty(cfg.id)}
                  >
                    <div className="diff-top">
                      <strong>{cfg.label}</strong>
                      <span className="diff-grid-badge">
                        {cfg.gridSize}×{cfg.gridSize}
                      </span>
                    </div>
                    <span>{cfg.tagline.split('· ')[1]}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="studio-toggle-row">
            <div className="toggle-copy">
              <div className="toggle-title">
                <EyeOff size={15} />
                <strong>Mystery Mode</strong>
              </div>
              <span>Mask word list letters into dots until you uncover them on the grid</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={mysteryMode}
              className={`switch-control ${mysteryMode ? 'is-on' : ''}`}
              onClick={() => setMysteryMode((prev) => !prev)}
            >
              <span className="switch-thumb" />
            </button>
          </section>

          <div className="modal-actions">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={!canStart}>
              <Play size={16} />
              <span>Start Puzzle</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
