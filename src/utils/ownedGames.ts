import type { Game } from '../types/game';
import type { Collection } from './collections';

// Contract for the future server route. Resolve public owned IDs first,
// then normalize their metadata to Game, keeping unknown facts null.
type OwnedGame = Game & { bggId: number };
export type FetchOwnedGames = (
  username: string,
  signal: AbortSignal,
) => Promise<OwnedGame[]>;

export function prepareOwnedCollection(
  name: string,
  owned: OwnedGame[],
  catalog: Game[],
): { collection: Collection; games: Game[] } {
  const byId = new Map(
    catalog.filter((game) => game.bggId).map((game) => [game.bggId, game]),
  );
  const games = Array.from(
    new Map(owned.map((game) => [game.bggId, game])).values(),
    (remote) => {
      const local = byId.get(remote.bggId);
      // The server can resolve these references again when opening a shared link.
      if (!local) return { ...remote, id: 'bgg-' + remote.bggId };
      return {
        ...local,
        cover: local.cover || remote.cover,
        description: local.description.trim()
          ? local.description
          : remote.description,
        descriptionLanguage: local.description.trim()
          ? local.descriptionLanguage
          : remote.descriptionLanguage,
        playersMin: local.playersMin ?? remote.playersMin,
        playersMax: local.playersMax ?? remote.playersMax,
        minutes: local.minutes ?? remote.minutes,
        publishedYear: local.publishedYear ?? remote.publishedYear,
        designers: local.designers?.length ? local.designers : remote.designers,
        artists: local.artists?.length ? local.artists : remote.artists,
        publishers: local.publishers?.length
          ? local.publishers
          : remote.publishers,
        mechanics: local.mechanics.length ? local.mechanics : remote.mechanics,
        themes: local.themes?.length ? local.themes : remote.themes,
        bggRating: local.bggRating ?? remote.bggRating,
        weight: local.weight ?? remote.weight,
      };
    },
  );
  return { collection: { name, gameIds: games.map((game) => game.id) }, games };
}
