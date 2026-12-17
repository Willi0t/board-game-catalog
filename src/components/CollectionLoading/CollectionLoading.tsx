import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  loadingAnimation,
  loadingStill,
  type CollectionLoad,
} from '../../hooks/useCollections';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatNotice } from '../../i18n/translations';
import { loadingLine } from '../../utils/bggLoading';
import BggBadge from '../BggBadge/BggBadge';
import styles from './CollectionLoading.module.css';

/** Stands in for the game grid while a BGG collection loads. */
export default function CollectionLoading({
  load,
  onRetry,
  onCancel,
}: {
  load: CollectionLoad;
  onRetry: () => void;
  onCancel: () => void;
}) {
  const { t, language } = useLanguage();
  const { step, error } = load;
  const picture = {
    width: 766,
    height: 387,
    alt: '',
    className: styles.picture,
  };
  return (
    <div
      className={styles.loading}
      data-leaving={load.leaving ? true : undefined}
    >
      {error ? (
        <img src={loadingStill} {...picture} />
      ) : (
        <picture className={styles.source}>
          <source
            srcSet={loadingStill}
            media="(prefers-reduced-motion: reduce)"
          />
          <img src={loadingAnimation} {...picture} />
        </picture>
      )}
      {error ? (
        <>
          <p className={styles.line} role="alert">
            {formatNotice(t, language, error)}
          </p>
          <div className={styles.actions}>
            <button type="button" className={styles.primary} onClick={onRetry}>
              {t('tryAgain')}
            </button>
            <button type="button" className={styles.quiet} onClick={onCancel}>
              {t('cancelLoading')}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className={styles.line}>{loadingLine(step, t, language)}</p>
          {step.phase === 'colors' && step.total > 0 && (
            <div className={styles.track} aria-hidden="true">
              <span
                style={
                  { '--progress': step.done / step.total } as CSSProperties
                }
              />
            </div>
          )}
          <button type="button" className={styles.quiet} onClick={onCancel}>
            {t('cancelLoading')}
          </button>
        </>
      )}
      <BggBadge className={styles.badge} />
    </div>
  );
}

/** Text that changes at most every few seconds, for a polite live region. */
function useThrottledText(text: string, interval = 3000) {
  const [shown, setShown] = useState(text);
  const last = useRef(0);
  useEffect(() => {
    const delay = Math.max(0, last.current + interval - Date.now());
    const timer = setTimeout(() => {
      last.current = Date.now();
      setShown(text);
    }, delay);
    return () => clearTimeout(timer);
  }, [text, interval]);
  return shown;
}

/**
 * Speaks the load's progress at most every three seconds, and once that the
 * games have arrived. It outlives the catalog, which starts afresh then.
 */
export function LoadAnnouncer({
  load,
  loadedCount,
}: {
  load: CollectionLoad | undefined;
  loadedCount: number | undefined;
}) {
  const { t, language } = useLanguage();
  const text = load
    ? load.error
      ? ''
      : loadingLine(load.step, t, language)
    : loadedCount !== undefined
      ? t(loadedCount === 1 ? 'loadedGameOne' : 'loadedGameMany', loadedCount)
      : '';
  return (
    <p className={styles.announcer} aria-live="polite">
      {useThrottledText(text)}
    </p>
  );
}
