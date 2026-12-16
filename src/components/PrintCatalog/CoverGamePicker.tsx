import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { useLanguage } from '../../i18n/LanguageContext';
import useModalDialog from '../../hooks/useModalDialog';
import type { Game } from '../../types/game';
import { getCoverSrcSet } from '../../utils/coverLoading';
import { getCoverImage } from '../../utils/gameImages';
import GameImage from '../GameImage/GameImage';
import Icon from '../Icon/Icon';
import styles from './CoverEditor.module.css';

interface CoverGamePickerProps {
  slot: number;
  games: readonly Game[];
  currentId: string;
  openerRef: RefObject<HTMLElement | null>;
  fallbackRef: RefObject<HTMLElement | null>;
  onSelect: (gameId: string) => void;
  onClose: () => void;
}

function searchText(text: string, locale: string) {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase(locale);
}

/** A searchable list of the selection's games, for one hexagon. */
export default function CoverGamePicker({
  slot,
  games,
  currentId,
  openerRef,
  fallbackRef,
  onSelect,
  onClose,
}: CoverGamePickerProps) {
  const { t, language } = useLanguage();
  const dialog = useModalDialog({ onClose, openerRef, fallbackRef });
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const searchId = useId();
  // The dialog first focuses its close button; searching comes first.
  useEffect(() => search.current?.focus(), []);
  const sorted = useMemo(
    () =>
      games.slice().sort((a, b) => a.title.localeCompare(b.title, language)),
    [games, language],
  );
  const words = searchText(query, language).split(/\s+/).filter(Boolean);
  const matches = sorted.filter((game) => {
    const text = searchText(
      [game.title, game.edition].filter(Boolean).join(' '),
      language,
    );
    return words.every((word) => text.includes(word));
  });

  return createPortal(
    <dialog
      {...dialog}
      // The print catalog's dialog must not also handle this Escape.
      onCancel={(event) => {
        event.stopPropagation();
        dialog.onCancel(event);
      }}
      className={styles.picker}
      aria-labelledby={titleId}
    >
      <div className={styles.pickerHeader}>
        <h3 id={titleId}>{t('coverChooseGame', slot + 1)}</h3>
        <button
          type="button"
          className={styles.iconButton}
          onClick={onClose}
          aria-label={t('coverPickerClose')}
        >
          <Icon name="close" size={18} />
        </button>
      </div>
      <label className={styles.pickerSearch} htmlFor={searchId}>
        <span>{t('coverPickerSearch')}</span>
        <input
          ref={search}
          id={searchId}
          type="search"
          value={query}
          autoComplete="off"
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {matches.length ? (
        <ul className={styles.pickerList}>
          {matches.map((game) => (
            <li key={game.id}>
              <button
                type="button"
                aria-current={game.id === currentId || undefined}
                onClick={() => onSelect(game.id)}
              >
                <span className={styles.pickerThumb}>
                  <GameImage
                    image={getCoverImage(game, t)}
                    srcSet={getCoverSrcSet(game)}
                    sizes="40px"
                    loading="lazy"
                  />
                </span>
                <span className={styles.pickerName}>
                  {game.title}
                  {game.edition && <small>{game.edition}</small>}
                </span>
                {game.id === currentId && (
                  <span className={styles.pickerCurrent}>
                    {t('coverPickerCurrent')}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.pickerEmpty} role="status">
          {t('coverPickerEmpty')}
        </p>
      )}
    </dialog>,
    document.body,
  );
}
