import { useLanguage } from '../../i18n/LanguageContext';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type RefObject,
  type FormEvent,
} from 'react';
import type { GameSummary } from '../../types/game';
import {
  gameTypeOptions,
  mechanicOptions,
} from '../../constants/catalogOptions';
import useModalDialog from '../../hooks/useModalDialog';
import {
  getInteractionLabels,
  countPickerOptions,
  matchPickerGames,
  findPickerConflicts,
  weightOptions,
  interactionOptions,
  pickerPlayerOptions,
  getWeightLabels,
  getShortWeightLabels,
  toSimplePickerCriteria,
  type PickerCriteria,
  type PickerMode,
} from '../../utils/gamePicker';
import GamePickerChat from '../GamePickerChat/GamePickerChat';
import PickerChoices from '../PickerChoices/PickerChoices';
import PickerLevelChoices from '../PickerLevelChoices/PickerLevelChoices';
import PickerSummary from '../PickerSummary/PickerSummary';
import Icon from '../Icon/Icon';
import OptionCount from '../OptionCount/OptionCount';
import useOwnedCollection from '../../hooks/useOwnedCollection';
import styles from './GamePicker.module.css';

interface GamePickerProps {
  games: readonly GameSummary[];
  onClose: () => void;
  criteria: PickerCriteria;
  onCriteriaChange: (criteria: PickerCriteria) => void;
  onApply: (games: GameSummary[], mode: PickerMode) => void;
  onRecommend: (ids: string[]) => void;
  /** The mode to open in; null shows the start page with the choice of modes. */
  initialMode: PickerMode | null;
  openerRef: RefObject<HTMLElement | null>;
  fallbackRef: RefObject<HTMLElement | null>;
}

export default function GamePicker({
  games,
  onClose,
  criteria,
  onCriteriaChange,
  onApply,
  onRecommend,
  initialMode,
  openerRef,
  fallbackRef,
}: GamePickerProps) {
  const { t, tagLabel } = useLanguage();
  // Every game in a BGG collection is owned, so upcoming games do not apply.
  const ownedCollection = useOwnedCollection();
  const steps = [t('group'), t('playStyle'), t('preferences')];
  const dialogProps = useModalDialog({ onClose, openerRef, fallbackRef });
  const titleId = useId();
  const errorId = useId();
  const descriptionId = useId();
  const [mode, setMode] = useState<PickerMode | 'ai' | null>(initialMode);
  const simple = mode === 'simple';
  const advanced = mode === 'advanced';
  const [step, setStep] = useState(0);
  const [cleared, setCleared] = useState(false);
  const [playerError, setPlayerError] = useState(false);
  const playerOptionsRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const counts = countPickerOptions(games, criteria);
  const conflicts = findPickerConflicts(criteria, counts, { t, tagLabel });

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    contentRef.current?.scrollTo({ top: 0, behavior: 'instant' });
  }, [mode, step]);

  const selectMode = (next: PickerMode | 'ai') => {
    if (next === mode) return;
    setCleared(false);
    if (next === 'simple') {
      // Simple mode shows only players, difficulty and type; its result must too.
      const result = toSimplePickerCriteria(criteria);
      if (result.cleared) {
        onCriteriaChange(result.criteria);
        setCleared(true);
      }
    }
    if (next === 'advanced') setStep(0);
    setMode(next);
  };
  const update = (changes: Partial<PickerCriteria>) => {
    onCriteriaChange({ ...criteria, ...changes });
    if (changes.players !== undefined) {
      setPlayerError(false);
    }
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (criteria.players == null) {
      setPlayerError(true);
      const target =
        playerOptionsRef.current?.querySelector<HTMLButtonElement>(
          'button:not(:disabled)',
        ) ?? playerOptionsRef.current;
      target?.focus();
      return;
    }
    if (simple) onApply(matchPickerGames(games, criteria), 'simple');
    else if (step < 2) setStep((previous) => previous + 1);
    else onApply(matchPickerGames(games, criteria), 'advanced');
  };
  const playerField = (
    <fieldset className={styles.fieldset}>
      <legend>{t('playerQuestion')}</legend>
      <p>{t('requiredPlayers')}</p>
      <div
        ref={playerOptionsRef}
        tabIndex={-1}
        role="group"
        className={styles.quick}
        aria-label={t('quickPlayers')}
        aria-describedby={playerError ? errorId : undefined}
      >
        {pickerPlayerOptions.map((count) => (
          <button
            key={count}
            type="button"
            aria-pressed={criteria.players === count}
            data-empty={counts.players[count] === 0}
            disabled={criteria.players !== count && counts.players[count] === 0}
            onClick={() =>
              update({
                players: criteria.players === count ? null : count,
              })
            }
          >
            {criteria.players === count && <span aria-hidden="true">✓ </span>}
            {t('playerCount', count)}
            <OptionCount
              count={counts.players[count] ?? 0}
              selected={criteria.players === count}
            />
          </button>
        ))}
      </div>
      {playerError && (
        <p id={errorId} role="alert" className={styles.error}>
          {t('playerError')}
        </p>
      )}
    </fieldset>
  );
  const difficultyField = (
    <PickerLevelChoices
      legend={t('difficultyQuestion')}
      description={simple ? t('weightHelpSimple') : t('weightHelp')}
      options={weightOptions}
      labels={simple ? getShortWeightLabels(t) : getWeightLabels(t)}
      selected={criteria.weightLevels}
      counts={counts.weightLevels}
      onChange={(weightLevels) => update({ weightLevels })}
    />
  );
  const typeField = (
    <PickerChoices
      legend={t('typeQuestion')}
      options={gameTypeOptions}
      selected={criteria.gameTypes}
      counts={counts.gameTypes}
      onChange={(gameTypes) => update({ gameTypes })}
    />
  );
  const matchCount = (
    <p className={styles.count} aria-live="polite" aria-atomic="true">
      {criteria.players == null
        ? t('enterPlayers')
        : t('matchCount', counts.total)}
    </p>
  );
  const conflictList = conflicts.length > 0 && (
    <section className={styles.conflicts} aria-label={t('reviewChoices')}>
      <h4>
        {counts.total === 0 ? t('noGuideMatches') : t('conflictingChoices')}
      </h4>
      <p>{t('conflictHelp')}</p>
      <ul>
        {conflicts.map((conflict) => (
          <li key={conflict.label}>
            {simple ? (
              // Every simple question is on this page.
              t('reviewChoice', conflict.label)
            ) : (
              <button type="button" onClick={() => setStep(conflict.step)}>
                {t('reviewChoice', conflict.label)}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <dialog
      {...dialogProps}
      className={`${styles.dialog} ${mode === null ? styles.compact : ''} ${simple || advanced ? styles.manual : ''}`}
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={mode === null ? descriptionId : undefined}
    >
      {mode === null ? (
        <div className={styles.welcome}>
          <div className={styles.banner}>
            <img src="/images/ui/game-picker-banner.webp" alt="" />
            <button
              type="button"
              onClick={onClose}
              aria-label={t('closePicker')}
            >
              <Icon name="close" size={18} />
            </button>
          </div>
          <div className={styles.welcomeBody}>
            <h2 id={titleId}>{t('pickForMe')}</h2>
            <p id={descriptionId}>{t('pickerIntro')}</p>
            <ul className={styles.features}>
              {(
                [
                  [t('simpleMode'), t('simpleFeature')],
                  [t('advancedMode'), t('advancedFeature')],
                  ['AI', t('aiFeature')],
                ] as const
              ).map(([label, feature]) => (
                <li key={label}>
                  <span aria-hidden="true">✓</span>
                  <span>
                    <strong>{label}</strong>
                    {feature}
                  </span>
                </li>
              ))}
            </ul>
            <div className={styles.welcomeActions}>
              <button
                type="button"
                className={styles.recommended}
                onClick={() => selectMode('simple')}
              >
                {t('simpleMode')}
                <span className={styles.badge}>{t('recommended')}</span>
              </button>
              <button type="button" onClick={() => selectMode('advanced')}>
                {t('advancedMode')}
              </button>
              <button type="button" onClick={() => selectMode('ai')}>
                AI
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className={styles.panel}>
          <header className={styles.header}>
            <h2
              id={titleId}
              ref={advanced ? undefined : headingRef}
              tabIndex={advanced ? undefined : -1}
            >
              {t('pickForMe')}
            </h2>
            <button onClick={onClose} aria-label={t('closePicker')}>
              <Icon name="close" />
            </button>
          </header>
          <div ref={contentRef} className={styles.content}>
            <div
              className={styles.mode}
              role="group"
              aria-label={t('pickerModes')}
            >
              {(
                [
                  ['simple', t('simpleMode')],
                  ['advanced', t('advancedMode')],
                  ['ai', 'AI'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={mode === value}
                  onClick={() => selectMode(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            {mode === 'ai' && <GamePickerChat onRecommend={onRecommend} />}
            {simple && (
              <>
                <p className={styles.intro}>{t('simpleIntro')}</p>
                {cleared && (
                  <p role="status" className={styles.notice}>
                    {t('simpleModeCleared')}
                  </p>
                )}
                {matchCount}
                {conflictList}
                <form noValidate onSubmit={submit}>
                  {playerField}
                  {difficultyField}
                  {typeField}
                  <footer className={styles.navigation}>
                    <button className={styles.primary} type="submit">
                      {t('showGames', counts.total)}
                    </button>
                  </footer>
                </form>
              </>
            )}
            {advanced && (
              <>
                <p className={styles.intro}>{t('guideIntro')}</p>
                <ol className={styles.steps} aria-label={t('guideSteps')}>
                  {steps.map((label, index) => (
                    <li
                      key={label}
                      aria-current={step === index ? 'step' : undefined}
                    >
                      <span>{index + 1}</span>
                      {label}
                    </li>
                  ))}
                </ol>
                <h3 ref={headingRef} tabIndex={-1} className={styles.heading}>
                  {steps[step]}
                </h3>
                {matchCount}
                {conflictList}
                <form noValidate onSubmit={submit}>
                  {step === 0 && (
                    <>
                      {playerField}
                      {difficultyField}
                      {!ownedCollection && (
                        <>
                          <label className={styles.checkbox}>
                            <input
                              type="checkbox"
                              checked={criteria.includeUpcoming}
                              onChange={(event) =>
                                update({
                                  includeUpcoming: event.target.checked,
                                })
                              }
                            />
                            {t('includeUpcoming')}
                          </label>
                          <p className={styles.help}>{t('upcomingHelp')}</p>
                        </>
                      )}
                    </>
                  )}
                  {step === 1 && (
                    <>
                      {typeField}
                      <PickerLevelChoices
                        legend={t('interactionQuestion')}
                        description={t('interactionHelp')}
                        options={interactionOptions}
                        labels={getInteractionLabels(t)}
                        selected={criteria.interactionLevels}
                        counts={counts.interaction}
                        onChange={(interactionLevels) =>
                          update({ interactionLevels })
                        }
                        clearLabel={t('clearInteraction')}
                      />
                    </>
                  )}
                  {step === 2 && (
                    <>
                      <PickerChoices
                        legend={t('mechanicQuestion')}
                        options={mechanicOptions}
                        selected={criteria.mechanics}
                        counts={counts.mechanics}
                        onChange={(mechanics) => update({ mechanics })}
                      />
                      <PickerSummary criteria={criteria} />
                    </>
                  )}
                  <footer className={styles.navigation}>
                    {step > 0 && (
                      <button
                        type="button"
                        onClick={() => setStep((previous) => previous - 1)}
                      >
                        {t('back')}
                      </button>
                    )}
                    <button className={styles.primary} type="submit">
                      {step === 2 ? t('showGames', counts.total) : t('next')}
                    </button>
                  </footer>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
