import type gameData from '../games.json';
import {
  gameDetailFields,
  type Game,
  type GameDetailField,
  type GameSummary,
  type InteractionScore,
} from '../types/game';

/** Imported collection games already carry their own details. */
export function hasDetails(game: GameSummary | Game): game is Game {
  return 'description' in game && typeof game.description === 'string';
}

type GameRecord = (typeof gameData)[number];
export type SummaryRecord = Omit<GameRecord, GameDetailField>;
export type DetailRecord = Pick<GameRecord, GameDetailField>;

const detailFields: ReadonlySet<string> = new Set(gameDetailFields);

// The build serves these two halves as separate modules, so the details can
// load after the catalog has rendered.
export function splitGameRecords(records: readonly object[]) {
  const summaries: Record<string, unknown>[] = [];
  const details: Record<string, Record<string, unknown>> = {};
  for (const record of records) {
    const summary: Record<string, unknown> = {};
    const detail: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(record))
      (detailFields.has(key) ? detail : summary)[key] = value;
    summaries.push(summary);
    if (typeof summary.id !== 'string') throw new Error('Game without id');
    details[summary.id] = detail;
  }
  return { summaries, details };
}

function isInteractionScore(
  value: number | null,
): value is InteractionScore | null {
  return (
    value === null ||
    value === 0 ||
    value === 1 ||
    value === 2 ||
    value === 3 ||
    value === 4 ||
    value === 5
  );
}

function isPlayTime(value: number | null) {
  return value === null || (Number.isFinite(value) && value > 0);
}

export function toGameSummary(record: SummaryRecord): GameSummary {
  const { minutes, minMinutes, maxMinutes } = record;
  if (
    !isPlayTime(minutes) ||
    !isPlayTime(minMinutes) ||
    !isPlayTime(maxMinutes) ||
    (minMinutes !== null && maxMinutes !== null && minMinutes > maxMinutes)
  )
    throw new Error(`Invalid play time for ${record.id}`);
  const playerInteraction = record.playerInteraction;
  if (!isInteractionScore(playerInteraction))
    throw new Error(`Invalid interaction score for ${record.id}`);
  const status = record.descriptionStatus;
  if (status !== 'draft' && status !== 'missing' && status !== 'complete') {
    throw new Error(`Invalid description status for ${record.id}`);
  }
  return { ...record, playerInteraction, descriptionStatus: status };
}
