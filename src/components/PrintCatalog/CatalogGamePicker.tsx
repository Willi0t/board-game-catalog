import { useEffect, type RefObject } from 'react';
import { useLanguage } from '../../i18n/LanguageContext';
import type { Game } from '../../types/game';
import GameChecklist from '../GameChecklist/GameChecklist';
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
  useEffect(() => searchRef.current?.focus(), [searchRef]);
  const left = new Set(excluded);
  const chosen = new Set(
    games.filter((game) => !left.has(game.id)).map((game) => game.id),
  );
  const numbers = new Intl.NumberFormat(language);

  return (
    <div className={styles.root}>
      <div className={styles.bar}>
        <h2 id={titleId}>{t('catalogChooseGames')}</h2>
        <button type="button" className={styles.done} onClick={onDone}>
          {t('catalogPickerDone')}
        </button>
      </div>
      <GameChecklist
        games={games}
        chosen={chosen}
        onChoose={onChoose}
        searchRef={searchRef}
        actions={
          viewIds && (
            <button type="button" onClick={() => onChooseOnly(viewIds)}>
              {t('catalogChooseView', numbers.format(viewIds.length))}
            </button>
          )
        }
      />
    </div>
  );
}
