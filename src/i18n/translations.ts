import { messages as svMessages } from './sv';
import { tags as svTags } from './tags/sv';
import { tags as enTags } from './tags/en';
import { tags as frTags } from './tags/fr';
import { tags as deTags } from './tags/de';
import { tags as esTags } from './tags/es';

export const languageNames = {
  sv: 'Svenska',
  en: 'English',
  fr: 'Français',
  de: 'Deutsch',
  es: 'Español',
};
export type Language = keyof typeof languageNames;
export type Message = keyof typeof svMessages;
type Messages = Record<Message, string>;
type Tag = keyof typeof svTags;
const tagsByLanguage: Record<Language, Record<Tag, string>> = {
  sv: svTags,
  en: enTags,
  fr: frTags,
  de: deTags,
  es: esTags,
};

// Swedish is the default. Other languages load when they are first used.
const messageLoaders: Record<Language, () => Promise<Messages>> = {
  sv: () => Promise.resolve(svMessages),
  en: () => import('./en').then(({ messages }) => messages),
  fr: () => import('./fr').then(({ messages }) => messages),
  de: () => import('./de').then(({ messages }) => messages),
  es: () => import('./es').then(({ messages }) => messages),
};
const loadedMessages = new Map<Language, Messages>([['sv', svMessages]]);

export async function loadLanguage(language: Language) {
  if (!loadedMessages.has(language))
    loadedMessages.set(language, await messageLoaders[language]());
}

export function isLanguage(value: string | null): value is Language {
  return value !== null && Object.hasOwn(languageNames, value);
}

export type MessageSpec = [Message, ...(string | number | null)[]];
/** Complete sentences that are shown together, translated where they appear. */
export type Notice = readonly MessageSpec[];

export type Translate = (
  key: Message,
  ...values: (string | number | null)[]
) => string;
export type TranslateTag = (tag: string) => string;

export function getTranslations(language: Language) {
  const messages = loadedMessages.get(language);
  if (!messages) throw new Error(`Messages for ${language} are not loaded`);
  const tagLabels: Readonly<Partial<Record<string, string>>> =
    tagsByLanguage[language];
  const t: Translate = (key, ...values) =>
    messages[key].replace(/\{(\d+)\}/g, (match, index) => {
      const value = values[Number(index)];
      return value === undefined ? match : String(value ?? '');
    });
  const tagLabel: TranslateTag = (tag) =>
    Object.hasOwn(tagLabels, tag) ? (tagLabels[tag] ?? tag) : tag;
  return { t, tagLabel };
}

export const swedish = getTranslations('sv');

// Search also accepts translated tags from any language, so a saved query
// keeps matching the same titles after a language switch.
const searchLabels = new Map(
  (Object.keys(svTags) as Tag[]).map((tag) => [
    tag,
    [...new Set(Object.values(tagsByLanguage).map((tags) => tags[tag]))].join(
      ' ',
    ),
  ]),
);
export const tagSearchText = (tag: string) =>
  searchLabels.get(tag as Tag) ?? '';

export function formatNotice(t: Translate, language: string, notice: Notice) {
  const numbers = new Intl.NumberFormat(language);
  return notice
    .map(([key, ...values]) =>
      t(
        key,
        ...values.map((value) =>
          typeof value === 'number' ? numbers.format(value) : value,
        ),
      ),
    )
    .join(' ');
}
