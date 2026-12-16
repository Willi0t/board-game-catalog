import type { Game, GameSummary } from '../types/game';

export type Collection = {
  name: string;
  gameIds: string[];
  bggOnly?: boolean;
  importedGames?: Game[];
};
export type SavedCollection = Collection & { id: string };
export const storageKey = 'spelhyllan.collections.v1';
const prefix = '#samling=';

function valid(value: unknown): value is Collection {
  return (
    !!value &&
    typeof value === 'object' &&
    'name' in value &&
    typeof value.name === 'string' &&
    !!value.name.trim() &&
    value.name.length <= 60 &&
    (!('bggOnly' in value) || typeof value.bggOnly === 'boolean') &&
    'gameIds' in value &&
    Array.isArray(value.gameIds) &&
    value.gameIds.length > 0 &&
    value.gameIds.every((id: unknown) => typeof id === 'string' && !!id.trim())
  );
}

export function readSaved(): SavedCollection[] {
  const items: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
  if (
    !Array.isArray(items) ||
    !items.every(
      (item): item is SavedCollection =>
        // Older saves may also contain a BGG badge URL, which is ignored.
        valid(item) &&
        (item.importedGames === undefined ||
          Array.isArray(item.importedGames)) &&
        'id' in item &&
        typeof item.id === 'string' &&
        !!item.id,
    )
  )
    throw new Error('Invalid collections');
  return items;
}

export function shareFragment({ name, gameIds, bggOnly }: Collection) {
  return (
    prefix + encodeURIComponent(JSON.stringify({ name, gameIds, bggOnly }))
  );
}

export function parseFragment(hash: string): Collection | null {
  if (!hash.startsWith(prefix)) return null;
  try {
    const value: unknown = JSON.parse(
      decodeURIComponent(hash.slice(prefix.length)),
    );
    if (valid(value))
      return {
        ...(value.bggOnly === undefined ? {} : { bggOnly: value.bggOnly }),
        name: value.name.trim(),
        gameIds: [...new Set(value.gameIds)],
      };
  } catch {
    return null;
  }
  return null;
}

// Imports saved before heroFromCover existed stored the cover as the hero.
function markCoverHero(game: Game): Game {
  return game.heroFromCover === undefined &&
    !!game.hero &&
    game.hero === game.cover
    ? { ...game, heroFromCover: true }
    : game;
}

// Saved imports have their own snapshot. Shared links carry only references.
export function resolveCollection(
  collection: Collection,
  catalog: GameSummary[],
) {
  const ids = new Set(collection.gameIds);
  const source: GameSummary[] =
    collection.importedGames?.map(markCoverHero) ??
    (collection.bggOnly ? [] : catalog);
  const games = source.filter((game) => ids.has(game.id));
  return {
    ...(collection.bggOnly === undefined
      ? {}
      : { bggOnly: collection.bggOnly }),
    name: collection.name,
    games,
    missing: ids.size - games.length,
  };
}
