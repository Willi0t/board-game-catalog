import type { MessageSpec } from '../i18n/translations';
import type { Game } from '../types/game';
import type { Collection } from './collections';
import { deriveBggTags } from '../constants/bggTagMap';

export type OwnedGame = Pick<Game, 'title'> & { bggId: number } & Partial<
    Pick<
      Game,
      | 'edition'
      | 'category'
      | 'description'
      | 'descriptionLanguage'
      | 'minimumAge'
      | 'playersMin'
      | 'playersMax'
      | 'minutes'
      | 'publishedYear'
      | 'designers'
      | 'artists'
      | 'publishers'
      | 'mechanics'
      | 'themes'
      | 'gameTypes'
      | 'bggRating'
      | 'weight'
      | 'cover'
      | 'hero'
      | 'bestWith'
      | 'playerInteraction'
      | 'expansions'
    >
  >;
export type FetchOwnedGames = (
  username: string,
  signal: AbortSignal,
  status: (message: MessageSpec) => void,
) => Promise<{ games: OwnedGame[] }>;

function text(local?: string, remote?: string) {
  return local?.trim() ? local : remote?.trim() || undefined;
}
function list(local?: string[], remote?: string[]) {
  return local?.some((value) => value.trim()) ? local : remote;
}

function resolveGame(remote: OwnedGame, local?: Game): Game {
  const cover = text(local?.cover, remote.cover) || text(remote.hero);
  const ownHero = text(local?.hero, remote.hero);
  const hero = ownHero || text(remote.cover);
  const ownDescription = !!local?.description.trim();
  // BGG names its own mechanics and categories; map them to catalog tags.
  // Local tags take precedence, as for every other fact.
  const bggTags = deriveBggTags(
    remote.mechanics,
    remote.themes,
    remote.playersMax,
  );
  const mechanics = list(local?.mechanics, bggTags.mechanics) ?? [];
  const otherMechanics =
    mechanics === local?.mechanics ? [] : bggTags.otherMechanics;
  return {
    accent: '#725e65',
    tint: '#eeeae6',
    metadataStatus: 'bgg',
    ...local,
    id: local?.id ?? 'bgg-' + remote.bggId,
    bggId: remote.bggId,
    title: text(local?.title, remote.title) ?? '',
    edition: text(local?.edition, remote.edition) ?? '',
    category: text(local?.category, remote.category) ?? '',
    cover,
    hero,
    ...(hero && !ownHero ? { heroFromCover: true } : {}),
    coverVariants: local?.cover?.trim() ? local.coverVariants : undefined,
    coverAlt: local?.cover?.trim() ? local.coverAlt : undefined,
    heroAlt: local?.hero?.trim() ? local.heroAlt : undefined,
    description: text(local?.description, remote.description) ?? '',
    descriptionLanguage: ownDescription
      ? local?.descriptionLanguage
      : (remote.descriptionLanguage ?? 'en'),
    descriptionStatus: ownDescription ? local?.descriptionStatus : undefined,
    minimumAge: local?.minimumAge ?? remote.minimumAge,
    bestWith:
      text(local?.bestWith ?? undefined, remote.bestWith ?? undefined) ?? null,
    playerInteraction:
      local?.playerInteraction ?? remote.playerInteraction ?? null,
    playersMin: local?.playersMin ?? remote.playersMin ?? null,
    playersMax: local?.playersMax ?? remote.playersMax ?? null,
    minutes: local?.minutes ?? remote.minutes ?? null,
    publishedYear:
      local?.publishedYear === undefined
        ? remote.publishedYear
        : local.publishedYear,
    designers: list(local?.designers, remote.designers),
    artists: list(local?.artists, remote.artists),
    publishers: list(local?.publishers, remote.publishers),
    mechanics,
    ...(otherMechanics.length ? { otherMechanics } : {}),
    gameTypes:
      list(local?.gameTypes, list(remote.gameTypes, bggTags.gameTypes)) ?? [],
    themes: list(local?.themes, remote.themes),
    expansions: list(local?.expansions, remote.expansions),
    bggRating: local?.bggRating ?? remote.bggRating ?? null,
    weight: local?.weight ?? remote.weight ?? null,
    // A BGG collection lists games its owner has, even ones the catalog has
    // not received yet, so it overrides the local value.
    upcoming: false,
  };
}

export function prepareOwnedCollection(
  name: string,
  owned: OwnedGame[],
  catalog: Game[],
  bggOnly = false,
): { collection: Collection; games: Game[] } {
  const unique = new Map<number, Game | null>();
  if (!bggOnly)
    for (const game of catalog) {
      const id = game.bggId;
      if (id) unique.set(id, unique.has(id) ? null : game);
    }
  const byId = new Map<number, OwnedGame>();
  for (const game of owned)
    if (Number.isSafeInteger(game.bggId) && game.bggId > 0)
      byId.set(game.bggId, game);
  const games = Array.from(byId.values(), (remote) =>
    resolveGame(remote, unique.get(remote.bggId) ?? undefined),
  );
  return {
    collection: {
      name,
      gameIds: games.map((game) => game.id),
      bggOnly,
      importedGames: games,
    },
    games,
  };
}
