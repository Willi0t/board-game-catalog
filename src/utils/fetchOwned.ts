import type { FetchOwnedGames, OwnedGame } from './ownedGames';
import { isCoverTheme } from './coverTheme';

import type { Message, MessageSpec, Notice } from '../i18n/translations';

export class ImportError extends Error {
  readonly notice: Notice;
  constructor(...messages: [Message, ...Message[]]) {
    super(messages.join(' '));
    this.notice = messages.map((message) => [message]);
  }
}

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

async function request(
  params: Record<string, string>,
  signal: AbortSignal,
  status: (message: MessageSpec) => void,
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
      status([params.username ? 'bggCollectionQueued' : 'bggDetailsRetry']);
      await pause(Math.min(3000 * 2 ** attempt, 12000), signal);
    }
  }
  throw new ImportError('bggUnavailable', 'tryAgainLater');
}

export const fetchOwned: FetchOwnedGames = async (username, signal, status) => {
  status(['bggOwnedLoading']);
  const { games } = await request({ username }, signal, status);
  const result = await fetchDetails(
    games.map((game) => game.bggId),
    signal,
    status,
    games,
  );
  return { games: result.games };
};

export async function fetchDetails(
  ids: number[],
  signal: AbortSignal,
  status: (message: MessageSpec) => void,
  games: OwnedGame[] = [],
) {
  const owned = new Map(games.map((game) => [game.bggId, game]));
  for (let start = 0; start < ids.length; start += 20) {
    const batch = ids.slice(start, start + 20);
    status(['bggDetailsProgress', start + 1, start + batch.length, ids.length]);
    await pause(2000, signal);
    const details = await request({ ids: batch.join(',') }, signal, status);
    for (const game of details.games) {
      const item = owned.get(game.bggId);
      if (!batch.includes(game.bggId)) continue;
      const { coverTheme, ...details } = game;
      owned.set(game.bggId, {
        ...item,
        ...details,
        title: game.title || item?.title || '',
        cover: game.cover ?? item?.cover,
        ...(coverTheme === null || isCoverTheme(coverTheme)
          ? { coverTheme }
          : {}),
      });
    }
  }
  return { games: [...owned.values()] };
}
