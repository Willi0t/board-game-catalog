import type { FetchOwnedGames, OwnedGame } from './ownedGames';
import {
  createProgress,
  type BggStep,
  type ProgressTracker,
  type ReportProgress,
} from './bggProgress';
import { fetchCoverThemes } from './coverThemes';

import type { Message, Notice } from '../i18n/translations';

export class ImportError extends Error {
  readonly notice: Notice;
  constructor(...messages: [Message, ...Message[]]) {
    super(messages.join(' '));
    this.notice = messages.map((message) => [message]);
  }
}

export type Wait = (ms: number, signal: AbortSignal) => Promise<void>;

function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', cancel, { once: true });
  });
}

const batchSize = 20;

async function request(
  params: Record<string, string>,
  signal: AbortSignal,
  progress: ProgressTracker,
  wait: Wait,
): Promise<{ games: OwnedGame[] }> {
  const url = '/api/catalog-bgg?' + new URLSearchParams(params);
  for (let attempt = 0; attempt < 5; attempt++) {
    const response = await fetch(url, { signal }).catch(() => undefined);
    signal.throwIfAborted();
    const data = await response?.json().catch(() => null);
    if (response?.ok && Array.isArray(data?.games)) return data;
    if (data?.error === 'invalid-username')
      throw new ImportError('bggUsernameInvalid');
    if (data?.error === 'no-collection')
      throw new ImportError('bggCollectionMissing');
    if (data?.error === 'not-configured')
      throw new ImportError('bggNotConfigured');
    if (data?.error === 'bgg-authorization')
      throw new ImportError('bggAuthorization');
    if (attempt < 4) {
      // BGG queues collections (202) and throttles (429): count down each
      // second so the wait is visible, keeping the percentage where it was.
      let seconds = Math.min(3 * 2 ** attempt, 12);
      for (; seconds > 0; seconds--) {
        progress.waiting(seconds);
        await wait(1000, signal);
      }
      progress.resume();
    }
  }
  throw new ImportError('bggUnavailable', 'tryAgainLater');
}

export async function fetchOwned(
  username: string,
  signal: AbortSignal,
  report: ReportProgress,
  wait: Wait = pause,
) {
  const progress = createProgress('import', report);
  progress.step({ phase: 'collection' });
  const { games } = await request({ username }, signal, progress, wait);
  const result = await loadDetails(
    games.map((game) => game.bggId),
    signal,
    progress,
    wait,
    games,
  );
  return { games: await withColors(result, signal, progress) };
}
fetchOwned satisfies FetchOwnedGames;

/** Details for the games of a shared link, then their colours. */
export async function fetchShared(
  ids: number[],
  signal: AbortSignal,
  report: ReportProgress,
  wait: Wait = pause,
) {
  const progress = createProgress('shared', report);
  const result = await loadDetails(ids, signal, progress, wait);
  return { games: await withColors(result, signal, progress) };
}

/** Game details without colours. */
export function fetchDetails(
  ids: number[],
  signal: AbortSignal,
  report: ReportProgress = () => {},
  wait: Wait = pause,
) {
  return loadDetails(ids, signal, createProgress('shared', report), wait);
}

/** Adds the colours of each game's thumbnail, one request per game. */
async function withColors(
  { games, finished }: { games: OwnedGame[]; finished: BggStep },
  signal: AbortSignal,
  progress: ProgressTracker,
) {
  const themes = await fetchCoverThemes(games, signal);
  // 100 % only now that every game and its colours have arrived.
  progress.step(finished);
  return games.map((game) => {
    const coverTheme = themes.get(game.bggId);
    return coverTheme === undefined ? game : { ...game, coverTheme };
  });
}

async function loadDetails(
  ids: number[],
  signal: AbortSignal,
  progress: ProgressTracker,
  wait: Wait,
  games: OwnedGame[] = [],
) {
  const owned = new Map(games.map((game) => [game.bggId, game]));
  const total = ids.length;
  let first = 0;
  let last = 0;
  for (let start = 0; start < total; start += batchSize) {
    const batch = ids.slice(start, start + batchSize);
    first = start + 1;
    last = start + batch.length;
    progress.step({ phase: 'details', done: start, total, first, last });
    await wait(2000, signal);
    const details = await request(
      { ids: batch.join(',') },
      signal,
      progress,
      wait,
    );
    for (const game of details.games) {
      const item = owned.get(game.bggId);
      if (!batch.includes(game.bggId)) continue;
      owned.set(game.bggId, {
        ...item,
        ...game,
        title: game.title || item?.title || '',
        cover: game.cover ?? item?.cover,
      });
    }
  }
  const finished: BggStep = {
    phase: 'details',
    done: total,
    total,
    first,
    last,
  };
  return { games: [...owned.values()], finished };
}
