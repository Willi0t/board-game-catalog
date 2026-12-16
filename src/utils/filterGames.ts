import type { GameSummary } from '../types/game';

export const defaultCatalogSort = 'bggRating';

export type LibraryView = 'all' | 'favorites';

export type Availability = 'all' | 'owned' | 'upcoming';

export interface GameFilters {
  libraryView?: LibraryView;
  favorites?: readonly string[];
  query?: string;
  players?: string;
  duration?: string;
  sort?: string;
  mechanic?: string;
  gameType?: string;
  availability?: Availability;
}

export default function filterGames(
  games: readonly GameSummary[],
  {
    libraryView = 'all',
    favorites = [],
    query = '',
    players = '',
    duration = '',
    sort = defaultCatalogSort,
    mechanic = '',
    gameType = '',
    availability = 'all',
  }: GameFilters = {},
  translatedTag?: (tag: string) => string,
  /** The language whose alphabetical order sorts titles. */
  locale?: string,
) {
  const search = query.toLowerCase();
  const filtered = games.filter(
    (game) =>
      (libraryView === 'all' || favorites.includes(game.id)) &&
      (`${game.title} ${game.edition} ${game.category} ${game.mechanics.join(' ')} ${game.gameTypes.join(' ')}`
        .toLowerCase()
        .includes(search) ||
        (translatedTag &&
          [...game.mechanics, ...game.gameTypes].some((tag) =>
            translatedTag(tag).toLowerCase().includes(search),
          ))) &&
      (!players ||
        (game.playersMin != null &&
          game.playersMax != null &&
          game.playersMin <= Number(players) &&
          game.playersMax >= Number(players))) &&
      (!duration ||
        (game.minutes != null && game.minutes <= Number(duration))) &&
      (!mechanic || game.mechanics.includes(mechanic)) &&
      (!gameType || game.gameTypes.includes(gameType)) &&
      (availability === 'all' ||
        (availability === 'owned'
          ? game.upcoming === false
          : game.upcoming === true)),
  );
  if (sort === 'bggRating')
    filtered.sort((a, b) => (b.bggRating ?? 0) - (a.bggRating ?? 0));
  if (sort === 'name')
    filtered.sort((a, b) => a.title.localeCompare(b.title, locale));
  if (sort === 'time')
    filtered.sort((a, b) => {
      if (a.minutes == null) return b.minutes == null ? 0 : 1;
      if (b.minutes == null) return -1;
      return a.minutes - b.minutes;
    });
  return filtered;
}
