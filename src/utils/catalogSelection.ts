/**
 * Which games the print catalog leaves out, saved per collection in this
 * browser. The games that were deselected are kept, not the chosen ones,
 * so that games added to a collection later are part of the catalog.
 */

export const catalogSelectionKey = 'spelhyllan.catalog-selection.v1';

interface Identified {
  id: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function readAll(): Record<string, unknown> {
  const stored: unknown = JSON.parse(
    localStorage.getItem(catalogSelectionKey) ?? '{}',
  );
  return isRecord(stored) ? stored : {};
}

/** The deselected game ids, or `undefined` when they could not be read. */
export function readExcludedGames(key: string): string[] | undefined {
  try {
    const value = readAll()[key];
    if (!Array.isArray(value)) return [];
    return value.filter(
      (id): id is string => typeof id === 'string' && id !== '',
    );
  } catch {
    return undefined;
  }
}

/** Saves the deselected games, or forgets them when every game is chosen. */
export function saveExcludedGames(key: string, excluded: readonly string[]) {
  try {
    const all = readAll();
    if (excluded.length) all[key] = excluded;
    else delete all[key];
    localStorage.setItem(catalogSelectionKey, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

/** The chosen games, in the collection's order. */
export function chosenGames<T extends Identified>(
  games: readonly T[],
  excluded: readonly string[],
): T[] {
  const left = new Set(excluded);
  return games.filter((game) => !left.has(game.id));
}

/**
 * Chooses or deselects some games. Games no longer in the collection are
 * dropped, so they are not kept in storage.
 */
export function withGamesChosen(
  games: readonly Identified[],
  excluded: readonly string[],
  ids: readonly string[],
  chosen: boolean,
): string[] {
  const changed = new Set(ids);
  const left = new Set(excluded);
  return games
    .map((game) => game.id)
    .filter((id) => (changed.has(id) ? !chosen : left.has(id)));
}

/** Chooses only the given games, such as the catalog's current view. */
export function withOnlyGamesChosen(
  games: readonly Identified[],
  ids: readonly string[],
): string[] {
  const kept = new Set(ids);
  return games.map((game) => game.id).filter((id) => !kept.has(id));
}
