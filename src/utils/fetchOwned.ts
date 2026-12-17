import type { FetchOwnedGames, OwnedGame } from './ownedGames';
import type { ReportStep } from './bggLoading';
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
  phase: 'collection' | 'details',
  report: ReportStep,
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
      // second so the wait is visible.
      for (
        let seconds = Math.min(3 * 2 ** attempt, 12);
        seconds > 0;
        seconds--
      ) {
        report({ phase, retryIn: seconds });
        await wait(1000, signal);
      }
      report({ phase });
    }
  }
  throw new ImportError('bggUnavailable', 'tryAgainLater');
}

/** An import: the owned list, the details in groups, then the colours. */
export async function fetchOwned(
  username: string,
  signal: AbortSignal,
  report: ReportStep,
  wait: Wait = pause,
) {
  report({ phase: 'collection' });
  const { games } = await request(
    { username },
    signal,
    'collection',
    report,
    wait,
  );
  const details = await loadDetails(
    games.map((game) => game.bggId),
    signal,
    report,
    wait,
    games,
  );
  return { games: await withColors(details, signal, report) };
}
fetchOwned satisfies FetchOwnedGames;

/** A shared link: the details of its games, then their colours. */
export async function fetchShared(
  ids: number[],
  signal: AbortSignal,
  report: ReportStep,
  wait: Wait = pause,
) {
  const details = await loadDetails(ids, signal, report, wait);
  return { games: await withColors(details, signal, report) };
}

/** Game details without colours. */
export async function fetchDetails(
  ids: number[],
  signal: AbortSignal,
  wait: Wait = pause,
) {
  return { games: await loadDetails(ids, signal, () => {}, wait) };
}

/** Adds the colours of each game's thumbnail, one request per game. */
async function withColors(
  games: OwnedGame[],
  signal: AbortSignal,
  report: ReportStep,
) {
  const themes = await fetchCoverThemes(games, signal, (progress) =>
    report({ phase: 'colors', ...progress }),
  );
  return games.map((game) => {
    const coverTheme = themes.get(game.bggId);
    return coverTheme === undefined ? game : { ...game, coverTheme };
  });
}

async function loadDetails(
  ids: number[],
  signal: AbortSignal,
  report: ReportStep,
  wait: Wait,
  games: OwnedGame[] = [],
) {
  const owned = new Map(games.map((game) => [game.bggId, game]));
  report({ phase: 'details' });
  for (let start = 0; start < ids.length; start += batchSize) {
    const batch = ids.slice(start, start + batchSize);
    await wait(2000, signal);
    const details = await request(
      { ids: batch.join(',') },
      signal,
      'details',
      report,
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
  return [...owned.values()];
}
