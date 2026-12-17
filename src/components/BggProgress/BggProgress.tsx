import { useState, type CSSProperties } from 'react';
import { useLanguage } from '../../i18n/LanguageContext';
import type { BggProgress as Progress } from '../../utils/bggProgress';
import BggBadge from '../BggBadge/BggBadge';
import styles from './BggProgress.module.css';

export default function BggProgress({
  progress,
  heading,
  className,
}: {
  progress: Progress;
  heading?: string;
  className?: string;
}) {
  const { t, language } = useLanguage();
  const { step, retryIn } = progress;
  const percent = new Intl.NumberFormat(language, {
    style: 'percent',
    maximumFractionDigits: 0,
  }).format(progress.percent / 100);
  const activity =
    step.phase === 'collection'
      ? t('bggOwnedLoading')
      : step.first === step.last
        ? t('bggDetailsGameProgress', step.first, step.total)
        : t('bggDetailsGamesProgress', step.first, step.last, step.total);
  const collection = step.phase === 'collection';
  const line =
    retryIn === undefined
      ? activity
      : t(collection ? 'bggCollectionQueuedIn' : 'bggDetailsRetryIn', retryIn);
  // Announce a new phase, group or wait once, never each second or percent.
  const group = collection ? 'collection' : `details-${step.first}`;
  const waitText = t(collection ? 'bggCollectionQueued' : 'bggDetailsRetry');
  const [live, setLive] = useState({ group, text: activity });
  if (live.group !== group) setLive({ group, text: activity });
  else if (retryIn !== undefined && live.text !== waitText)
    setLive({ group, text: waitText });
  return (
    <section
      className={[styles.progress, className].filter(Boolean).join(' ')}
      data-waiting={retryIn === undefined ? undefined : true}
      aria-label={heading}
    >
      {heading && <h2 className={styles.heading}>{heading}</h2>}
      <p className={styles.percent} aria-hidden="true">
        {percent}
      </p>
      <div
        className={styles.track}
        role="progressbar"
        aria-label={t('bggProgressLabel')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
        aria-valuetext={t('bggProgressValue', percent, line)}
      >
        <span
          className={styles.bar}
          style={{ '--progress': progress.percent / 100 } as CSSProperties}
        />
      </div>
      <p className={styles.activity} aria-hidden="true">
        {line}
      </p>
      <p className={styles.live} aria-live="polite">
        {live.text}
      </p>
      <BggBadge className={styles.badge} />
    </section>
  );
}
