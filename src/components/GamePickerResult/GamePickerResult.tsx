import { useLanguage } from '../../i18n/LanguageContext';
import type { GameSummary } from '../../types/game';
import {
  suggestPickerChanges,
  type PickerCriteria,
  type PickerMode,
} from '../../utils/gamePicker';
import PickerSummary from '../PickerSummary/PickerSummary';
import useOwnedCollection from '../../hooks/useOwnedCollection';
import styles from './GamePickerResult.module.css';

interface GamePickerResultProps {
  games: readonly GameSummary[];
  criteria: PickerCriteria;
  /** The mode that produced the result. */
  mode: PickerMode;
  count: number;
  onEdit: (
    trigger: HTMLButtonElement,
    changes?: Partial<PickerCriteria>,
    mode?: PickerMode,
  ) => void;
  onClear: () => void;
}

export default function GamePickerResult({
  games,
  criteria,
  mode,
  count,
  onEdit,
  onClear,
}: GamePickerResultProps) {
  const { t } = useLanguage();
  const ownedCollection = useOwnedCollection();
  const suggestions =
    count === 0
      ? suggestPickerChanges(games, criteria, t, mode, !ownedCollection)
      : [];
  return (
    <section className={styles.results} aria-label={t('guideResults')}>
      <p className={styles.count} role="status">
        {t('guideResultNote', count)}
      </p>
      <PickerSummary criteria={criteria} compact />
      <div className={styles.actions}>
        <button
          aria-haspopup="dialog"
          onClick={(event) => onEdit(event.currentTarget)}
        >
          {t('editChoices')}
        </button>
        <button onClick={onClear}>{t('clearGuide')}</button>
      </div>
      {suggestions.length > 0 && (
        <div className={styles.suggestions}>
          <p>{t('suggestionIntro')}</p>
          {suggestions.map((suggestion) => (
            <button
              key={suggestion.label}
              aria-haspopup="dialog"
              onClick={(event) =>
                onEdit(event.currentTarget, suggestion.changes)
              }
            >
              {t('labeledCount', suggestion.label, suggestion.count)}
            </button>
          ))}
        </div>
      )}
      {count === 0 && mode === 'simple' && (
        // Keeps the current choices and continues with the advanced questions.
        <button
          className={styles.advanced}
          aria-haspopup="dialog"
          onClick={(event) =>
            onEdit(event.currentTarget, undefined, 'advanced')
          }
        >
          {t('moreOptionsAdvanced')}
        </button>
      )}
    </section>
  );
}
