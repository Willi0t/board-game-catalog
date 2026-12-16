import summaries from 'virtual:game-summaries';
import type { GameSummary } from '../types/game';
import { toGameSummary } from './gameRecords';

const games: GameSummary[] = summaries.map(toGameSummary);

export default games;
