import details from 'virtual:game-details';
import type { Game, GameSummary } from '../types/game';
import { hasDetails } from './gameRecords';

export function withDetails(game: GameSummary | Game): Game {
  if (hasDetails(game)) return game;
  const detail = details[game.id];
  if (!detail) throw new Error(`Missing details for ${game.id}`);
  return { ...game, ...detail };
}

export function withAllDetails(games: readonly (GameSummary | Game)[]) {
  return games.map(withDetails);
}
