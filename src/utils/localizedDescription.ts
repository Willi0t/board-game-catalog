import en from '../data/descriptions/en.json';
import type { Language } from '../i18n/translations';
import type { Game } from '../types/game';

type DescriptionTranslations = Readonly<Record<string, string>>;

const englishDescriptions: DescriptionTranslations = en;

// The game data is in English; translations load when a language is used.
const descriptionLoaders: Record<
  Exclude<Language, 'en'>,
  () => Promise<{ default: DescriptionTranslations }>
> = {
  sv: () => import('../data/descriptions/sv.json'),
  de: () => import('../data/descriptions/de.json'),
  es: () => import('../data/descriptions/es.json'),
  fr: () => import('../data/descriptions/fr.json'),
};
const loadedDescriptions = new Map<Language, DescriptionTranslations>();
const pendingDescriptions = new Map<
  Language,
  Promise<DescriptionTranslations | undefined>
>();

/** The translated descriptions of a language, once they have loaded. */
export function descriptionsFor(language: Language) {
  return loadedDescriptions.get(language);
}

/**
 * Loads a language's translated descriptions once. Without them the
 * English source text is shown.
 */
export function loadDescriptions(
  language: Language,
): Promise<DescriptionTranslations | undefined> {
  if (language === 'en') return Promise.resolve(undefined);
  let pending = pendingDescriptions.get(language);
  if (!pending) {
    pending = descriptionLoaders[language]().then(
      ({ default: descriptions }) => {
        loadedDescriptions.set(language, descriptions);
        return descriptions;
      },
      () => {
        // Try again next time; the source text is shown meanwhile.
        pendingDescriptions.delete(language);
        return undefined;
      },
    );
    pendingDescriptions.set(language, pending);
  }
  return pending;
}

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
      ? language === 'en'
        ? english
        : translations?.[game.id]
      : undefined;
  return translation?.trim()
    ? { text: translation, language }
    : {
        text: english ?? original,
        language: english ? 'en' : (game.descriptionLanguage ?? 'en'),
      };
}
