import type { FetchOwnedGames, OwnedGame } from './ownedGames';

export class ImportError extends Error {}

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
  status: (message: string) => void,
): Promise<{ games: OwnedGame[]; badge?: string }> {
  const url = '/api/catalog-bgg?' + new URLSearchParams(params);
  for (let attempt = 0; attempt < 5; attempt++) {
    const response = await fetch(url, { signal }).catch(() => undefined);
    signal.throwIfAborted();
    const data = await response?.json().catch(() => null);
    if (response?.ok && Array.isArray(data?.games)) return data;
    if (data?.error === 'no-collection' || data?.error === 'invalid-username')
      throw new ImportError(
        'Ingen publik samling hittades. Kontrollera BGG-användarnamnet.',
      );
    if (data?.error === 'not-configured' || data?.error === 'bgg-authorization')
      throw new ImportError('Spelhyllan saknar giltig BGG-konfiguration.');
    if (attempt < 4) {
      status(
        params.username
          ? 'BGG förbereder samlingen. Försöker igen…'
          : 'BGG behöver mer tid. Försöker hämta speluppgifterna igen…',
      );
      await pause(Math.min(3000 * 2 ** attempt, 12000), signal);
    }
  }
  throw new ImportError('BGG kunde inte svara just nu. Försök igen senare.');
}

export const fetchOwned: FetchOwnedGames = async (username, signal, status) => {
  status('Hämtar ägda spel från BoardGameGeek…');
  const { games, badge } = await request({ username }, signal, status);
  if (!badge) throw new ImportError('BGG-märket saknas i serverns svar.');
  const result = await fetchDetails(
    games.map((game) => game.bggId),
    signal,
    status,
    games,
  );
  return { games: result.games, badge };
};

export async function fetchDetails(
  ids: number[],
  signal: AbortSignal,
  status: (message: string) => void,
  games: OwnedGame[] = [],
  badge?: string,
) {
  const owned = new Map(games.map((game) => [game.bggId, game]));
  for (let start = 0; start < ids.length; start += 20) {
    const batch = ids.slice(start, start + 20);
    status(
      `Hämtar speluppgifter från BGG (${start + 1}–${start + batch.length} av ${ids.length})…`,
    );
    await pause(2000, signal);
    const details = await request({ ids: batch.join(',') }, signal, status);
    badge ??= details.badge;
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
  return { games: [...owned.values()], badge };
}
