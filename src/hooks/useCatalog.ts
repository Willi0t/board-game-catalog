import { useState } from 'react';
import { tagSearchText } from '../i18n/translations';
import type { Game } from '../types/game';
import filterGames, {
  defaultCatalogSort,
  type GameFilters,
} from '../utils/filterGames';
import { matchPickerGames, type PickerCriteria } from '../utils/gamePicker';
import resolveSelectedGame from '../utils/resolveSelectedGame';

type CatalogFilters = Required<Omit<GameFilters, 'favorites' | 'sort'>>;

const initialFilters: CatalogFilters = {
  libraryView: 'all',
  query: '',
  players: '',
  duration: '',
  mechanic: '',
  gameType: '',
  availability: 'all',
};

export default function useCatalog(
  games: readonly Game[],
  favorites: readonly string[],
  pickerCriteria: PickerCriteria | null,
  recommendationIds: readonly string[] | null = null,
) {
  const [filters, setFilters] = useState(initialFilters);
  const [sort, setSort] = useState<string>(defaultCatalogSort);
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const visibleGames = recommendationIds
    ? recommendationIds.flatMap((id) => {
        const game = games.find((g) => g.id === id);
        return game ? [game] : [];
      })
    : pickerCriteria
      ? matchPickerGames(games, pickerCriteria)
      : filterGames(games, { ...filters, favorites, sort }, tagSearchText);
  const selectedGame = resolveSelectedGame(visibleGames, selectedGameId);
  const resolvedGameId = selectedGame?.id ?? null;
  // Persist the automatic fallback without invoking any manual-selection behavior.
  if (selectedGameId !== resolvedGameId) setSelectedGameId(resolvedGameId);

  const updateFilter = <Key extends keyof CatalogFilters>(
    key: Key,
    value: CatalogFilters[Key],
  ) => setFilters((previous) => ({ ...previous, [key]: value }));

  return {
    filters,
    updateFilter,
    resetFilters: () => setFilters(initialFilters),
    sort,
    setSort,
    visibleGames,
    selectedGame,
    selectGame: (game: Game) => setSelectedGameId(game.id),
  };
}
