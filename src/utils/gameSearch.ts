/** Matching game titles to a search, ignoring case and diacritics. */

export function searchText(text: string, locale: string) {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase(locale);
}

/** The text a game is found by: its title and edition. */
export function gameSearchText(
  game: { title: string; edition?: string | null },
  locale: string,
) {
  return searchText(
    [game.title, game.edition].filter(Boolean).join(' '),
    locale,
  );
}

/** The words of a search; every one must be in a matching title. */
export function searchWords(query: string, locale: string) {
  return searchText(query, locale).split(/\s+/).filter(Boolean);
}

export function matchesWords(text: string, words: readonly string[]) {
  return words.every((word) => text.includes(word));
}
