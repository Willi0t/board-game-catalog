import games from '../data/games';

import getTagCounts from '../utils/getTagCounts';

export const mechanicTags = getTagCounts(games, 'mechanics');
export const gameTypeTags = getTagCounts(games, 'gameTypes');
export const mechanicOptions = mechanicTags.map(({ tag }) => tag);
export const gameTypeOptions = gameTypeTags.map(({ tag }) => tag);

/** Tags in the alphabetical order of their labels in the given language. */
export function byLabel(
  tags: readonly string[],
  label: (tag: string) => string,
  locale: string,
) {
  return [...tags].sort((a, b) => label(a).localeCompare(label(b), locale));
}
export const playerOptions = Array.from(
  { length: Math.max(...games.map((game) => game.playersMax ?? 0)) },
  (_, index) => index + 1,
);
