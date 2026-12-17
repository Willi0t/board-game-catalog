import {
  useDeferredValue,
  useId,
  useMemo,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { useLanguage } from '../../i18n/LanguageContext';
import type { GameSummary } from '../../types/game';
import { getCoverSrcSet } from '../../utils/coverLoading';
import { getCoverImage } from '../../utils/gameImages';
import {
  gameSearchText,
  matchesWords,
  searchWords,
} from '../../utils/gameSearch';
import GameImage from '../GameImage/GameImage';
import styles from './GameChecklist.module.css';

interface GameChecklistProps {
  games: readonly GameSummary[];
  chosen: ReadonlySet<string>;
  onChoose: (ids: readonly string[], chosen: boolean) => void;
  /** Buttons shown after "Select all" and "Deselect all". */
  actions?: ReactNode;
  searchRef?: RefObject<HTMLInputElement | null>;
  className?: string;
}

/**
 * A searchable list of games with cover, title and year, each with a check
 * box, and a count of the chosen games. Lay it out in a flex column with a
 * height: the list scrolls on its own.
 */
export default function GameChecklist({
  games,
  chosen,
  onChoose,
  actions,
  searchRef,
  className = '',
}: GameChecklistProps) {
  const { t, language } = useLanguage();
  const [query, setQuery] = useState('');
  const searchId = useId();
  const counterId = useId();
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
  const chosenCount = games.filter((game) => chosen.has(game.id)).length;
  const numbers = new Intl.NumberFormat(language);

  return (
    <div className={`${styles.root} ${className}`}>
      <div className={styles.tools}>
        <label className={styles.search} htmlFor={searchId}>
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
          {actions}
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
                  checked={chosen.has(game.id)}
                  onChange={(event) =>
                    onChoose([game.id], event.target.checked)
                  }
                />
                <span className={styles.thumb}>
                  <GameImage
                    image={getCoverImage(game, t)}
                    srcSet={getCoverSrcSet(game)}
                    sizes="40px"
                    loading="lazy"
                  />
                </span>
                <span className={styles.name}>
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
        <p className={styles.empty}>{t('coverPickerEmpty')}</p>
      )}
    </div>
  );
}
