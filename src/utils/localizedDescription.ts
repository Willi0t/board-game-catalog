import en from '../data/descriptions/en.json';
import sv from '../data/descriptions/sv.json';
import type { Language } from '../i18n/translations';
import type { Game } from '../types/game';

type DescriptionTranslations = Readonly<Record<string, string>>;

const englishDescriptions: DescriptionTranslations = en;
const swedishDescriptions: DescriptionTranslations = sv;

export default function localizedDescription(
  game: Game,
  language: Language,
  presentation: 'summary' | 'mobile' | 'full',
  translations?: DescriptionTranslations,
) {
  const original =
    presentation === 'summary'
      ? game.description
      : game.longDescription || game.description;
  // A long description is a separate source text and needs its own translation.
  const english =
    original === game.description ? englishDescriptions[game.id] : undefined;
  const translation =
    original === game.description
      ? language === 'sv'
        ? swedishDescriptions[game.id]
        : language === 'en'
          ? english
          : translations?.[game.id]
      : undefined;
  return translation?.trim()
    ? { text: translation, language }
    : {
        text: english ?? original,
        language: english ? 'en' : (game.descriptionLanguage ?? 'sv'),
      };
}
