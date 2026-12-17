import { isCoverTheme, type CoverTheme } from './coverTheme';

/** What a colour request answered: a theme, none (null) or not yet (undefined). */
export type CoverThemeResult = CoverTheme | null | undefined;

export type CoverThemeGame = {
  bggId: number;
  title: string;
  thumbnail?: string;
};

/** Reported as each game starts and as each one finishes. */
export type ColorsProgress = {
  /** Games whose colours have arrived or were already known. */
  done: number;
  total: number;
  /** The game started last. */
  title: string;
};

const cacheKey = 'spelhyllan.coverThemes.v1';
const maxCached = 2000;
export const maxConcurrent = 3;

type Cache = Record<string, { thumbnail: string; theme: CoverTheme | null }>;

function readCache(): Cache {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(cacheKey) ?? '{}');
    return value && typeof value === 'object' ? (value as Cache) : {};
  } catch {
    return {};
  }
}

function writeCache(cache: Cache) {
  const entries = Object.entries(cache);
  try {
    localStorage.setItem(
      cacheKey,
      JSON.stringify(Object.fromEntries(entries.slice(-maxCached))),
    );
  } catch {
    // A full or blocked storage only means asking again next time.
  }
}

/** The colours this browser already has for a game's current thumbnail. */
export function cachedCoverTheme(
  bggId: number,
  thumbnail: string,
): CoverThemeResult {
  const entry = readCache()[bggId];
  if (!entry || entry.thumbnail !== thumbnail) return undefined;
  return entry.theme === null || isCoverTheme(entry.theme)
    ? entry.theme
    : undefined;
}

async function requestTheme(
  game: CoverThemeGame & { thumbnail: string },
  signal: AbortSignal,
): Promise<CoverThemeResult> {
  const url =
    '/api/cover-theme?' +
    new URLSearchParams({
      bggId: String(game.bggId),
      thumbnail: game.thumbnail,
    });
  const response = await fetch(url, { signal }).catch(() => undefined);
  signal.throwIfAborted();
  const data = await response?.json().catch(() => null);
  if (!response?.ok) return undefined;
  const theme: unknown = data?.coverTheme;
  return theme === null || isCoverTheme(theme) ? theme : undefined;
}

/**
 * Colours for each game's BGG thumbnail: at most three requests at a time,
 * and games this browser already knows count as done at once. A game without
 * a thumbnail has no colours (null); one whose request failed has none yet
 * (undefined) and is asked for again another time.
 */
export async function fetchCoverThemes(
  games: CoverThemeGame[],
  signal: AbortSignal,
  report: (progress: ColorsProgress) => void = () => {},
) {
  const themes = new Map<number, CoverThemeResult>();
  const pending: (CoverThemeGame & { thumbnail: string })[] = [];
  for (const game of games) {
    if (!game.thumbnail) themes.set(game.bggId, null);
    else {
      const cached = cachedCoverTheme(game.bggId, game.thumbnail);
      if (cached === undefined)
        pending.push({ ...game, thumbnail: game.thumbnail });
      else themes.set(game.bggId, cached);
    }
  }
  const total = themes.size + pending.length;
  let done = themes.size;
  let title = '';
  const cache = readCache();
  let next = 0;
  async function worker() {
    while (next < pending.length) {
      const game = pending[next++];
      title = game.title;
      report({ done, total, title });
      const theme = await requestTheme(game, signal);
      themes.set(game.bggId, theme);
      if (theme !== undefined)
        cache[game.bggId] = { thumbnail: game.thumbnail, theme };
      done++;
      report({ done, total, title });
    }
  }
  if (!pending.length && total) report({ done, total, title: '' });
  await Promise.all(
    Array.from({ length: Math.min(maxConcurrent, pending.length) }, worker),
  );
  signal.throwIfAborted();
  writeCache(cache);
  return themes;
}
