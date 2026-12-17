import { useRef } from 'react';
import type useCollections from '../../hooks/useCollections';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatNotice } from '../../i18n/translations';
import BggProgress from './BggProgress';
import styles from './BggProgress.module.css';

/** Stands in for the catalog while a shared BGG collection loads. */
export default function SharedLoading({
  model,
}: {
  model: ReturnType<typeof useCollections>;
}) {
  const { t, language } = useLanguage();
  const region = useRef<HTMLElement>(null);
  const name = model.collection?.name ?? '';
  return (
    <section ref={region} tabIndex={-1} className={styles.shared}>
      {model.sharedProgress ? (
        <BggProgress
          progress={model.sharedProgress}
          heading={t('loadingCollectionNamed', name)}
        />
      ) : (
        <div className={styles.failure}>
          <p role="alert">
            {formatNotice(t, language, model.warning ?? [['sharedOpenFailed']])}
          </p>
          <button
            type="button"
            onClick={() => {
              model.retryShared();
              // The button gives way to the progress; keep focus in place.
              region.current?.focus();
            }}
          >
            {t('tryAgain')}
          </button>
        </div>
      )}
    </section>
  );
}
