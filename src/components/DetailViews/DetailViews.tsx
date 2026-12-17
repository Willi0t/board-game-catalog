import { useMemo, type ComponentProps } from 'react';
import { withDetails } from '../../data/gameDetails';
import type { GameSummary } from '../../types/game';
import GameDetailDrawer from '../GameDetailDrawer/GameDetailDrawer';
import GameDetails from '../GameDetails/GameDetails';

export { loadDescriptions } from '../../utils/localizedDescription';

// Loaded on demand, together with the descriptions, credits and galleries.
type SummaryProps<P> = Omit<P, 'game'> & { game: GameSummary };

export function GameDetailsView({
  game,
  ...props
}: SummaryProps<ComponentProps<typeof GameDetails>>) {
  const detailed = useMemo(() => withDetails(game), [game]);
  return <GameDetails game={detailed} {...props} />;
}

export function GameDetailDrawerView({
  game,
  ...props
}: SummaryProps<ComponentProps<typeof GameDetailDrawer>>) {
  const detailed = useMemo(() => withDetails(game), [game]);
  return <GameDetailDrawer game={detailed} {...props} />;
}
