import type { Game, GameSummary } from '../types/game';
import { deriveBggTags } from '../constants/bggTagMap';
import { tags } from '../i18n/tags/sv';

export type Collection = {
  name: string;
  gameIds: string[];
  bggOnly?: boolean;
  /** The BGG user whose games were imported; kept when the name changes. */
  bggUser?: string;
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

/** The link that opens a collection; imports refer to their games on BGG. */
export function collectionShareUrl(
  {
    name,
    bggOnly,
    games,
  }: {
    name: string;
    bggOnly?: boolean;
    games: readonly Pick<GameSummary, 'id' | 'bggId'>[];
  },
  gameIds = games.map((game) => game.id),
) {
  return (
    location.origin +
    location.pathname +
    shareFragment({
      name,
      gameIds:
        bggOnly === undefined
          ? gameIds
          : games.flatMap((game) => (game.bggId ? ['bgg-' + game.bggId] : [])),
      bggOnly,
    })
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

// Imports saved before BGG tags were mapped stored BGG's own mechanic names,
// and no game types for games that are not in the catalog.
function mapBggTags(game: Game): Game {
  // Saved imports are only checked loosely; leave other shapes as they are.
  if (!Array.isArray(game.mechanics) || !Array.isArray(game.gameTypes))
    return game;
  const rawMechanics = game.mechanics.some(
    (mechanic) => !Object.hasOwn(tags, mechanic),
  );
  if (!rawMechanics && game.gameTypes.length) return game;
  const bggTags = deriveBggTags(
    rawMechanics ? game.mechanics : [],
    game.themes,
    game.playersMax,
  );
  return {
    ...game,
    ...(rawMechanics && {
      mechanics: bggTags.mechanics,
      otherMechanics: bggTags.otherMechanics,
    }),
    gameTypes: game.gameTypes.length ? game.gameTypes : bggTags.gameTypes,
  };
}

// Every game in a BGG collection is owned, including in imports saved before
// that was set.
function markOwned<T extends GameSummary>(game: T): T {
  return game.upcoming === false ? game : { ...game, upcoming: false };
}

// Saved imports have their own snapshot. Shared links carry only references.
export function resolveCollection(
  collection: Collection,
  catalog: GameSummary[],
) {
  const ids = new Set(collection.gameIds);
  const source: GameSummary[] =
    collection.importedGames?.map((game) => mapBggTags(markCoverHero(game))) ??
    (collection.bggOnly ? [] : catalog);
  const games = source
    .filter((game) => ids.has(game.id))
    .map((game) => (collection.bggOnly === undefined ? game : markOwned(game)));
  return {
    ...(collection.bggOnly === undefined
      ? {}
      : { bggOnly: collection.bggOnly }),
    ...(typeof collection.bggUser === 'string' && {
      bggUser: collection.bggUser,
    }),
    name: collection.name,
    games,
    missing: ids.size - games.length,
  };
}
