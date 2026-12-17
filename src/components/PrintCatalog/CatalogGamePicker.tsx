import {
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useState,
  type RefObject,
} from 'react';
import { useLanguage } from '../../i18n/LanguageContext';
import type { Game } from '../../types/game';
import { getCoverSrcSet } from '../../utils/coverLoading';
import { getCoverImage } from '../../utils/gameImages';
import {
  gameSearchText,
  matchesWords,
  searchWords,
} from '../../utils/gameSearch';
import GameImage from '../GameImage/GameImage';
import editorStyles from './CoverEditor.module.css';
import styles from './CatalogGamePicker.module.css';

interface CatalogGamePickerProps {
  /** Every game of the open collection. */
  games: readonly Game[];
  excluded: readonly string[];
  /** The catalog's current view, when filters or a search narrow it. */
  viewIds?: readonly string[];
  onChoose: (ids: readonly string[], chosen: boolean) => void;
  onChooseOnly: (ids: readonly string[]) => void;
  titleId: string;
  searchRef: RefObject<HTMLInputElement | null>;
  onDone: () => void;
}

/** A view of the print dialog where the catalog's games are chosen. */
export default function CatalogGamePicker({
  games,
  excluded,
  viewIds,
  onChoose,
  onChooseOnly,
  titleId,
  searchRef,
  onDone,
}: CatalogGamePickerProps) {
  const { t, language } = useLanguage();
  const [query, setQuery] = useState('');
  const searchId = useId();
  const counterId = useId();
  useEffect(() => searchRef.current?.focus(), [searchRef]);
  // Titles are prepared once, so that searching stays quick.
  const sorted = useMemo(
    () =>
      games
        .map((game) => ({ game, text: gameSearchText(game, language) }))
        .sort((a, b) => a.game.title.localeCompare(b.game.title, language)),
    [games, language],
  );
  // Typing stays quick while a long list catches up.
  const words = searchWords(useDeferredValue(query), language);
  const shown = words.length
    ? sorted.filter(({ text }) => matchesWords(text, words))
    : sorted;
  const shownIds = shown.map(({ game }) => game.id);
  const left = new Set(excluded);
  const chosenCount = games.filter((game) => !left.has(game.id)).length;
  const numbers = new Intl.NumberFormat(language);

  return (
    <div className={styles.root}>
      <div className={styles.bar}>
        <h2 id={titleId}>{t('catalogChooseGames')}</h2>
        <button type="button" className={styles.done} onClick={onDone}>
          {t('catalogPickerDone')}
        </button>
      </div>
      <div className={styles.tools}>
        <label className={editorStyles.pickerSearch} htmlFor={searchId}>
          <span>{t('coverPickerSearch')}</span>
          <input
            ref={searchRef}
            id={searchId}
            type="search"
            value={query}
            autoComplete="off"
            aria-describedby={counterId}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <div className={styles.actions}>
          <button
            type="button"
            disabled={!shown.length}
            onClick={() => onChoose(shownIds, true)}
          >
            {t('catalogChooseAll')}
          </button>
          <button
            type="button"
            disabled={!shown.length}
            onClick={() => onChoose(shownIds, false)}
          >
            {t('catalogChooseNone')}
          </button>
          {viewIds && (
            <button type="button" onClick={() => onChooseOnly(viewIds)}>
              {t('catalogChooseView', numbers.format(viewIds.length))}
            </button>
          )}
        </div>
        <p className={styles.counter} id={counterId} role="status">
          {t(
            chosenCount === 1 ? 'catalogChosenOne' : 'catalogChosenMany',
            numbers.format(chosenCount),
            numbers.format(games.length),
          )}
        </p>
      </div>
      {shown.length ? (
        <ul className={styles.list}>
          {shown.map(({ game }) => (
            <li key={game.id}>
              <label>
                <input
                  type="checkbox"
                  checked={!left.has(game.id)}
                  onChange={(event) =>
                    onChoose([game.id], event.target.checked)
                  }
                />
                <span className={editorStyles.pickerThumb}>
                  <GameImage
                    image={getCoverImage(game, t)}
                    srcSet={getCoverSrcSet(game)}
                    sizes="40px"
                    loading="lazy"
                  />
                </span>
                <span className={editorStyles.pickerName}>
                  {game.title}
                  {(game.edition || game.publishedYear) && (
                    <small>
                      {[game.edition, game.publishedYear]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  )}
                </span>
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <p className={editorStyles.pickerEmpty}>{t('coverPickerEmpty')}</p>
      )}
    </div>
  );
}
