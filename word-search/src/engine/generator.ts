import { DIFFICULTY_CONFIGS } from './geometry';
import { createRng, getTodayDateKey, hashString, Rng, shuffleWithRng } from './prng';
import { CategoryId, Coord, Difficulty, Direction, PlacedWord, Puzzle } from './types';
import { getCategoryById, parseCustomWords, WORD_CATEGORIES } from './wordPacks';

const ENGLISH_FILLER_BAG =
  'EEEEEEEEEEEEAAAAAAAAAIIIIIIIIIOOOOOOOONNNNNNRRRRRRTTTTTTLLLLSSSSUUUUDDDDGGGBBCCMMPPFFHHVVWWYYKJXQZ';

export interface GeneratePuzzleOptions {
  difficulty: Difficulty;
  categoryId: CategoryId;
  seed?: number;
  dateKey?: string;
  customWordsRaw?: string;
}

interface PlacementCandidate {
  start: Coord;
  direction: Direction;
  intersections: number;
  score: number;
}

/**
 * Filters a pool of words so no chosen word is a substring of another chosen word
 * (preventing frustrating accidental nesting like STAR inside STARLIGHT).
 */
function selectNonOverlappingWords(
  pool: string[],
  targetCount: number,
  minLen: number,
  maxLen: number,
  rng: Rng,
): string[] {
  const valid = pool
    .map((w) => w.toUpperCase())
    .filter((w) => w.length >= minLen && w.length <= maxLen);

  const shuffled = shuffleWithRng(valid, rng);
  const selected: string[] = [];

  for (const word of shuffled) {
    if (selected.length >= targetCount) break;
    const isNested = selected.some(
      (existing) => existing.includes(word) || word.includes(existing),
    );
    if (!isNested) {
      selected.push(word);
    }
  }

  // Fallback if custom pool is small and had nested words
  if (selected.length < targetCount) {
    for (const word of shuffled) {
      if (selected.length >= targetCount) break;
      if (!selected.includes(word)) {
        selected.push(word);
      }
    }
  }

  return selected;
}

function tryPlaceWords(
  words: string[],
  gridSize: number,
  allowedDirections: Direction[],
  rng: Rng,
): { grid: string[][]; placedWords: PlacedWord[] } | null {
  const grid: string[][] = Array.from({ length: gridSize }, () =>
    Array.from({ length: gridSize }, () => ''),
  );
  const placedWords: PlacedWord[] = [];

  // Place longest words first for dramatically higher density and success rate
  const sortedWords = [...words].sort((a, b) => b.length - a.length);

  // Track direction usage so puzzles don't feel monotonous
  const dirUsage = new Map<string, number>();

  for (const word of sortedWords) {
    const candidates: PlacementCandidate[] = [];

    for (const dir of allowedDirections) {
      for (let row = 0; row < gridSize; row += 1) {
        for (let col = 0; col < gridSize; col += 1) {
          const endRow = row + dir.dr * (word.length - 1);
          const endCol = col + dir.dc * (word.length - 1);
          if (endRow < 0 || endRow >= gridSize || endCol < 0 || endCol >= gridSize) {
            continue;
          }

          let fits = true;
          let intersections = 0;
          for (let i = 0; i < word.length; i += 1) {
            const r = row + dir.dr * i;
            const c = col + dir.dc * i;
            const existing = grid[r][c];
            if (existing !== '' && existing !== word[i]) {
              fits = false;
              break;
            }
            if (existing === word[i]) {
              intersections += 1;
            }
          }

          if (!fits) continue;

          // Reject exact full overlap where every letter already belongs to another word
          if (intersections === word.length) continue;

          const usedCount = dirUsage.get(dir.name) ?? 0;
          // Strongly reward 1-2 clean letter crossings, encourage varied directions, add subtle randomness
          const score =
            Math.min(intersections, 2) * 28 +
            (intersections > 2 ? 8 : 0) -
            usedCount * 6 +
            rng() * 14;

          candidates.push({
            start: { row, col },
            direction: dir,
            intersections,
            score,
          });
        }
      }
    }

    if (candidates.length === 0) {
      return null;
    }

    // Pick among the top few candidates for natural variety while favoring intersections
    candidates.sort((a, b) => b.score - a.score);
    const topK = Math.min(4, candidates.length);
    const chosen = candidates[Math.floor(rng() * topK)];

    const cells: Coord[] = [];
    for (let i = 0; i < word.length; i += 1) {
      const r = chosen.start.row + chosen.direction.dr * i;
      const c = chosen.start.col + chosen.direction.dc * i;
      grid[r][c] = word[i];
      cells.push({ row: r, col: c });
    }

    dirUsage.set(chosen.direction.name, (dirUsage.get(chosen.direction.name) ?? 0) + 1);
    placedWords.push({
      word,
      start: cells[0],
      end: cells[cells.length - 1],
      direction: chosen.direction,
      cells,
    });
  }

  return { grid, placedWords };
}

function fillEmptyCells(grid: string[][], placedWords: PlacedWord[], rng: Rng): void {
  const puzzleLetterPool = placedWords.map((p) => p.word).join('');
  const size = grid.length;

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (grid[r][c] !== '') continue;
      // 45% letters from active words (clever decoys), 55% natural English frequency distribution
      if (puzzleLetterPool.length > 0 && rng() < 0.45) {
        grid[r][c] = puzzleLetterPool[Math.floor(rng() * puzzleLetterPool.length)];
      } else {
        grid[r][c] = ENGLISH_FILLER_BAG[Math.floor(rng() * ENGLISH_FILLER_BAG.length)];
      }
    }
  }
}

export function generatePuzzle(options: GeneratePuzzleOptions): Puzzle {
  const config = DIFFICULTY_CONFIGS[options.difficulty];
  const dateKey = options.categoryId === 'daily' ? options.dateKey ?? getTodayDateKey() : undefined;

  const seed =
    options.seed ??
    (dateKey
      ? hashString(`lexigrid-daily-${dateKey}-${options.difficulty}`)
      : hashString(`lexigrid-${Date.now()}-${Math.random()}`));

  const rng = createRng(seed);

  let categoryName = 'Daily Mix';
  let wordPool: string[] = [];

  if (options.categoryId === 'daily') {
    // Daily picks a deterministic rotating theme + blends words from it for cohesive flavor
    const dayIndex = hashString(`daily-theme-${dateKey}`) % WORD_CATEGORIES.length;
    const theme = WORD_CATEGORIES[dayIndex];
    categoryName = `Daily · ${theme.name}`;
    wordPool = theme.words;
  } else if (options.categoryId === 'custom') {
    categoryName = 'Custom Studio';
    wordPool = parseCustomWords(options.customWordsRaw ?? '', config.gridSize);
  } else {
    const foundCategory = getCategoryById(options.categoryId) ?? WORD_CATEGORIES[0];
    categoryName = foundCategory.name;
    wordPool = foundCategory.words;
  }

  const minLen = options.categoryId === 'custom' ? 3 : config.minWordLength;
  const maxLen = options.categoryId === 'custom' ? config.gridSize : config.maxWordLength;
  const desiredCount =
    options.categoryId === 'custom'
      ? Math.min(wordPool.length, config.wordCount + 3)
      : config.wordCount;

  // Retry across attempts with slightly different word subsets if packing is tight
  let result: { grid: string[][]; placedWords: PlacedWord[] } | null = null;
  for (let attempt = 0; attempt < 18; attempt += 1) {
    const attemptRng = createRng((seed + attempt * 7919) >>> 0);
    const chosenWords = selectNonOverlappingWords(
      wordPool,
      desiredCount,
      minLen,
      maxLen,
      attemptRng,
    );

    if (chosenWords.length === 0) {
      break;
    }

    const placed = tryPlaceWords(
      chosenWords,
      config.gridSize,
      config.allowedDirections,
      attemptRng,
    );
    if (placed) {
      fillEmptyCells(placed.grid, placed.placedWords, attemptRng);
      result = placed;
      break;
    }
  }

  // Graceful fallback if custom words were extraordinarily packed: place as many as fit one by one
  if (!result) {
    const fallbackGrid: string[][] = Array.from({ length: config.gridSize }, () =>
      Array.from({ length: config.gridSize }, () => ''),
    );
    const fallbackPlaced: PlacedWord[] = [];
    const fallbackWords = selectNonOverlappingWords(wordPool, desiredCount, minLen, maxLen, rng);

    for (const word of fallbackWords) {
      const partial = tryPlaceWords(
        [...fallbackPlaced.map((p) => p.word), word],
        config.gridSize,
        config.allowedDirections,
        rng,
      );
      if (partial) {
        result = partial;
        fallbackPlaced.splice(0, fallbackPlaced.length, ...partial.placedWords);
      }
    }

    if (result) {
      fillEmptyCells(result.grid, result.placedWords, rng);
    } else {
      fillEmptyCells(fallbackGrid, [], rng);
      result = { grid: fallbackGrid, placedWords: [] };
    }
  }

  // Alphabetical sort for the word bank UI (clean, scannable, editorial feel)
  result.placedWords.sort((a, b) => a.word.localeCompare(b.word));

  return {
    id: `${options.categoryId}-${options.difficulty}-${seed}`,
    seed,
    dateKey,
    categoryId: options.categoryId,
    categoryName,
    difficulty: options.difficulty,
    gridSize: config.gridSize,
    grid: result.grid,
    placedWords: result.placedWords,
  };
}
