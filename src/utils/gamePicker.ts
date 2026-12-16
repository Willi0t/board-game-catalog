import { englishTexts, type Translate } from '../i18n/translations';
import type { GameSummary } from '../types/game';

import {
  defaultPickerCriteria,
  type InteractionLevel,
  type WeightLevel,
  type PickerCriteria,
} from './pickerCriteria';
export { defaultPickerCriteria };
export type { InteractionLevel, WeightLevel, PickerCriteria };

export const getWeightLabels = (t: Translate): Record<WeightLevel, string> => ({
  low: t('weightLow'),
  medium: t('weightMedium'),
  high: t('weightHigh'),
});

/** Level names without the weight ranges, for simple mode. */
export const getShortWeightLabels = (
  t: Translate,
): Record<WeightLevel, string> => ({
  low: t('weightLowShort'),
  medium: t('weightMediumShort'),
  high: t('weightHighShort'),
});

export function weightLevel(weight: number | null): WeightLevel | undefined {
  if (weight == null) return undefined;
  if (weight >= 1 && weight < 2) return 'low';
  if (weight >= 2 && weight < 3) return 'medium';
  if (weight >= 3 && weight <= 5) return 'high';
  return undefined;
}

export function interactionLevel(
  score: GameSummary['playerInteraction'],
): InteractionLevel | undefined {
  if (score == null) return undefined;
  if (score >= 0 && score <= 1) return 'low';
  if (score >= 2 && score <= 3) return 'medium';
  if (score >= 4 && score <= 5) return 'high';
  return undefined;
}

export const getInteractionLabels = (
  t: Translate,
): Record<InteractionLevel, string> => ({
  low: t('interactionLow'),
  medium: t('interactionMedium'),
  high: t('interactionHigh'),
});

export function matchPickerGames(
  games: readonly GameSummary[],
  criteria: PickerCriteria,
): GameSummary[] {
  const {
    players,
    weightLevels,
    includeUpcoming,
    gameTypes,
    interactionLevels,
    mechanics,
  } = criteria;
  if (players == null || !Number.isSafeInteger(players) || players <= 0)
    return [];
  const seen = new Set<string>();
  return games.filter((game) => {
    if (
      game.playersMin == null ||
      game.playersMax == null ||
      players < game.playersMin ||
      players > game.playersMax
    )
      return false;
    if (!includeUpcoming && game.upcoming !== false) return false;
    if (weightLevels.length) {
      const level = weightLevel(game.weight);
      if (level == null || !weightLevels.includes(level)) return false;
    }
    if (
      gameTypes.length &&
      !gameTypes.some((tag) => game.gameTypes.includes(tag))
    )
      return false;
    if (
      mechanics.length &&
      !mechanics.some((tag) => game.mechanics.includes(tag))
    )
      return false;
    if (interactionLevels.length) {
      const level = interactionLevel(game.playerInteraction);
      if (level == null || !interactionLevels.includes(level)) return false;
    }
    if (seen.has(game.id)) return false;
    seen.add(game.id);
    return true;
  });
}

/** Simple mode asks only for players, difficulty and game type. */
export type PickerMode = 'simple' | 'advanced';

/** Clears the choices that simple mode neither shows nor uses. */
export function toSimplePickerCriteria(criteria: PickerCriteria): {
  criteria: PickerCriteria;
  cleared: boolean;
} {
  const cleared =
    criteria.includeUpcoming ||
    criteria.interactionLevels.length > 0 ||
    criteria.mechanics.length > 0;
  return {
    criteria: cleared
      ? {
          ...criteria,
          includeUpcoming: false,
          interactionLevels: [],
          mechanics: [],
        }
      : criteria,
    cleared,
  };
}

export interface PickerSuggestion {
  label: string;
  changes: Partial<PickerCriteria>;
  count: number;
}

export function suggestPickerChanges(
  games: readonly GameSummary[],
  criteria: PickerCriteria,
  t: Translate = englishTexts.t,
  mode: PickerMode = 'advanced',
  offerUpcoming = true,
): PickerSuggestion[] {
  // Simple mode offers only changes to the fields it shows, and upcoming
  // games only where some games are not owned.
  const advanced = mode === 'advanced';
  const upcoming = advanced && offerUpcoming;
  const suggestions: PickerSuggestion[] = [];
  const add = (label: string, changes: Partial<PickerCriteria>) => {
    const count = matchPickerGames(games, { ...criteria, ...changes }).length;
    if (count) suggestions.push({ label, changes, count });
    return count;
  };
  if (criteria.weightLevels.length)
    add(t('removeDifficulty'), { weightLevels: [] });
  if (advanced && criteria.mechanics.length)
    add(t('removeMechanic'), { mechanics: [] });
  if (criteria.gameTypes.length) add(t('removeType'), { gameTypes: [] });
  if (advanced && criteria.interactionLevels.length)
    add(t('removeInteraction'), { interactionLevels: [] });
  if (upcoming && !criteria.includeUpcoming)
    add(t('includeUnknown'), {
      includeUpcoming: true,
    });
  if (!suggestions.length) {
    const relaxed = { ...defaultPickerCriteria(), players: criteria.players };
    if (!add(t('keepPlayersReset', criteria.players), relaxed) && upcoming) {
      add(t('keepPlayersIncludeUpcoming', criteria.players), {
        ...relaxed,
        includeUpcoming: true,
      });
    }
  }
  const counts = new Set<number>();
  for (const game of games) {
    if (game.playersMin != null && game.playersMax != null) {
      for (
        let players = game.playersMin;
        players <= game.playersMax;
        players += 1
      )
        counts.add(players);
    }
  }
  const ordered = [...counts]
    .filter((players) => players !== criteria.players)
    .sort(
      (a, b) =>
        Math.abs(a - (criteria.players ?? 1)) -
          Math.abs(b - (criteria.players ?? 1)) || a - b,
    );
  const nearest = ordered.find(
    (players) => matchPickerGames(games, { ...criteria, players }).length > 0,
  );
  if (nearest != null) add(t('changePlayers', nearest), { players: nearest });
  else if (!suggestions.length && ordered[0] != null)
    add(t('changePlayersReset', ordered[0]), {
      ...defaultPickerCriteria(),
      players: ordered[0],
      includeUpcoming: upcoming,
    });
  return suggestions;
}

export const weightOptions: readonly WeightLevel[] = ['low', 'medium', 'high'];
export const interactionOptions: readonly InteractionLevel[] = [
  'low',
  'medium',
  'high',
];
export const pickerPlayerOptions = [1, 2, 3, 4, 5, 6];

export interface PickerOptionCounts {
  players: Record<number, number>;
  weightLevels: Record<WeightLevel | 'any', number>;
  gameTypes: Record<string, number>;
  interaction: Record<InteractionLevel | 'any', number>;
  mechanics: Record<string, number>;
  total: number;
}

export function countPickerOptions(
  games: readonly GameSummary[],
  criteria: PickerCriteria,
): PickerOptionCounts {
  const base = {
    ...defaultPickerCriteria(),
    includeUpcoming: criteria.includeUpcoming,
  };
  const count = (filters: PickerCriteria) =>
    matchPickerGames(games, filters).length;
  const players = Object.fromEntries(
    [
      ...new Set([
        ...pickerPlayerOptions,
        ...(criteria.players == null ? [] : [criteria.players]),
      ]),
    ].map((players) => [players, count({ ...base, players })]),
  );
  // Each prefix includes only earlier groups. An option replaces its entire group,
  // so other selected options in that same OR group cannot restrict its count.
  const beforeWeight = { ...base, players: criteria.players };
  const beforeType = { ...beforeWeight, weightLevels: criteria.weightLevels };
  const beforeInteraction = { ...beforeType, gameTypes: criteria.gameTypes };
  const beforeMechanic = {
    ...beforeInteraction,
    interactionLevels: criteria.interactionLevels,
  };
  const countWeight = (level: WeightLevel) =>
    count({ ...beforeWeight, weightLevels: [level] });
  const countInteraction = (level: InteractionLevel) =>
    count({ ...beforeInteraction, interactionLevels: [level] });
  const tags = (field: 'gameTypes' | 'mechanics', prefix: PickerCriteria) =>
    Object.fromEntries(
      [
        ...new Set([
          ...games.flatMap((game) => game[field]),
          ...criteria[field],
        ]),
      ].map((tag) => [tag, count({ ...prefix, [field]: [tag] })]),
    );
  return {
    players,
    weightLevels: {
      any: count(beforeWeight),
      low: countWeight('low'),
      medium: countWeight('medium'),
      high: countWeight('high'),
    },
    gameTypes: tags('gameTypes', beforeType),
    interaction: {
      any: count(beforeInteraction),
      low: countInteraction('low'),
      medium: countInteraction('medium'),
      high: countInteraction('high'),
    },
    mechanics: tags('mechanics', beforeMechanic),
    total: count(criteria),
  };
}

export interface PickerConflict {
  label: string;
  step: 0 | 1 | 2;
}

export function findPickerConflicts(
  criteria: PickerCriteria,
  counts: PickerOptionCounts,
  { t, tagLabel } = { ...englishTexts, tagLabel: (tag: string) => tag },
): PickerConflict[] {
  if (criteria.players == null) return [];
  const conflicts: PickerConflict[] = [];
  const weightLabels = getWeightLabels(t);
  const interactionLabels = getInteractionLabels(t);
  if (counts.players[criteria.players] === 0)
    conflicts.push({ label: t('playerCount', criteria.players), step: 0 });
  for (const level of criteria.weightLevels)
    if (counts.weightLevels[level] === 0)
      conflicts.push({
        label: t('difficultyConflict', weightLabels[level]),
        step: 0,
      });
  for (const tag of criteria.gameTypes)
    if (counts.gameTypes[tag] === 0)
      conflicts.push({ label: t('typeConflict', tagLabel(tag)), step: 1 });
  for (const level of criteria.interactionLevels)
    if (counts.interaction[level] === 0)
      conflicts.push({
        label: t('interactionConflict', interactionLabels[level]),
        step: 1,
      });
  for (const tag of criteria.mechanics)
    if (counts.mechanics[tag] === 0)
      conflicts.push({ label: t('mechanicConflict', tagLabel(tag)), step: 2 });
  return conflicts;
}

export function togglePickerChoice<Choice extends string>(
  selected: readonly Choice[],
  choice: Choice,
): Choice[] {
  return selected.includes(choice)
    ? selected.filter((value) => value !== choice)
    : [...selected, choice];
}
