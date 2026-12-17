import type { Translate } from '../i18n/translations';
import type { Game } from '../types/game';

export type PlayTime = Partial<
  Pick<Game, 'minutes' | 'minMinutes' | 'maxMinutes'>
>;

/** "30–60 min" for a range, else the typical time; null when all are unknown. */
export function formatPlayTime(
  { minutes, minMinutes, maxMinutes }: PlayTime,
  t: Translate,
  language: string,
) {
  const number = new Intl.NumberFormat(language);
  if (minMinutes != null && maxMinutes != null && minMinutes !== maxMinutes)
    return t(
      'minutesRange',
      number.format(minMinutes),
      number.format(maxMinutes),
    );
  const value = minutes ?? maxMinutes ?? minMinutes;
  return value == null ? null : t('minutesValue', number.format(value));
}
