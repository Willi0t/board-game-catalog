import type { ReportProgress } from './bggProgress';
import type { Game } from '../types/game';
import type { Collection } from './collections';
import { deriveBggTags } from '../constants/bggTagMap';
import { isCoverTheme, type CoverTheme } from './coverTheme';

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
      | 'minMinutes'
      | 'maxMinutes'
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
  > & {
    /**
     * Colours worked out from the BGG thumbnail; null when it gave none and
     * missing when it could not be loaded.
     */
    coverTheme?: CoverTheme | null;
    /** The BGG thumbnail, which the colour request analyses. */
    thumbnail?: string;
  };
export type FetchOwnedGames = (
  username: string,
  signal: AbortSignal,
  report: ReportProgress,
) => Promise<{ games: OwnedGame[] }>;

function text(local?: string, remote?: string) {
  return local?.trim() ? local : remote?.trim() || undefined;
}
function list(local?: string[], remote?: string[]) {
  return local?.some((value) => value.trim()) ? local : remote;
}

/** Colours of games whose cover gives none, as before cover colours existed. */
export const defaultColors: CoverTheme = { accent: '#725e65', tint: '#eeeae6' };

type CatalogColors = Pick<Game, 'accent' | 'tint' | 'cover'>;

/**
 * Accent and tint for a game that shows a BGG cover. A catalog game without
 * its own cover keeps its colours, as it does in the catalog; otherwise the
 * colours come from the BGG cover, or are the defaults when it gave none.
 */
export function bggCoverColors(
  cover: string | undefined,
  theme: CoverTheme | null | undefined,
  match?: CatalogColors,
): Pick<Game, 'accent' | 'tint' | 'coverThemeSource'> {
  const source = cover ? { coverThemeSource: cover } : {};
  if (match && !match.cover?.trim())
    return { accent: match.accent, tint: match.tint, ...source };
  if (theme === undefined || !cover) return { ...defaultColors };
  return { ...(isCoverTheme(theme) ? theme : defaultColors), ...source };
}

/** Imported games whose BGG cover has not been analysed yet. */
export function needsCoverTheme(game: Game) {
  return (
    game.id.startsWith('bgg-') &&
    !!game.cover?.startsWith('https://') &&
    game.coverThemeSource !== game.cover
  );
}

// The catalog game for each BGG id, unless several catalog games share it.
function catalogMatches<T extends { bggId?: number }>(catalog: T[]) {
  const unique = new Map<number, T | null>();
  for (const game of catalog) {
    const id = game.bggId;
    if (id) unique.set(id, unique.has(id) ? null : game);
  }
  return unique;
}

/**
 * Adds cover colours from newly fetched details to imported games saved
 * without them. Games whose cover could not be analysed stay as they are.
 */
export function withCoverThemes(
  games: Game[],
  details: OwnedGame[],
  catalog: (CatalogColors & Pick<Game, 'bggId'>)[],
): Game[] {
  const byId = new Map(details.map((game) => [game.bggId, game]));
  const matches = catalogMatches(catalog);
  return games.map((game) => {
    const detail = game.bggId ? byId.get(game.bggId) : undefined;
    if (
      !needsCoverTheme(game) ||
      !detail ||
      detail.cover !== game.cover ||
      detail.coverTheme === undefined
    )
      return game;
    return {
      ...game,
      ...(detail.thumbnail ? { coverThumbnail: detail.thumbnail } : {}),
      ...bggCoverColors(
        game.cover,
        detail.coverTheme,
        matches.get(detail.bggId) ?? undefined,
      ),
    };
  });
}

function resolveGame(
  remote: OwnedGame,
  local?: Game,
  match?: CatalogColors,
): Game {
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
  // The colours belong to the cover that is shown: the catalog's own, or
  // BGG's when the game is not in the catalog or only BGG data is used.
  const colors = local
    ? { accent: local.accent, tint: local.tint }
    : bggCoverColors(cover, remote.coverTheme, match);
  return {
    ...colors,
    metadataStatus: 'bgg',
    ...local,
    id: local?.id ?? 'bgg-' + remote.bggId,
    bggId: remote.bggId,
    title: text(local?.title, remote.title) ?? '',
    edition: text(local?.edition, remote.edition) ?? '',
    category: text(local?.category, remote.category) ?? '',
    cover,
    // Kept so that colours can be asked for again without the details.
    coverThumbnail: remote.thumbnail ?? local?.coverThumbnail,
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
    minMinutes: local?.minMinutes ?? remote.minMinutes ?? null,
    maxMinutes: local?.maxMinutes ?? remote.maxMinutes ?? null,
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
  const unique = catalogMatches(catalog);
  const byId = new Map<number, OwnedGame>();
  for (const game of owned)
    if (Number.isSafeInteger(game.bggId) && game.bggId > 0)
      byId.set(game.bggId, game);
  const games = Array.from(byId.values(), (remote) => {
    const match = unique.get(remote.bggId) ?? undefined;
    return resolveGame(remote, bggOnly ? undefined : match, match);
  });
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
