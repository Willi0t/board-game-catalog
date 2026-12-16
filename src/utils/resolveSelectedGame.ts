import type { GameSummary } from '../types/game';

// Call with the visible grid after filtering and sorting.
export default function resolveSelectedGame(
  visibleGames: readonly GameSummary[],
  selectedGameId: string | null,
): GameSummary | undefined {
  return (
    visibleGames.find((game) => game.id === selectedGameId) ?? visibleGames[0]
  );
}
