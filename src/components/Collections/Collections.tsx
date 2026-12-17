import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type useCollections from '../../hooks/useCollections';
import games from '../../data/games';
import Icon from '../Icon/Icon';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatNotice } from '../../i18n/translations';
import CollectionDialog, { type CollectionMode } from './CollectionDialog';
import styles from './Collections.module.css';

type Model = ReturnType<typeof useCollections>;

export function CreateCollection({
  model,
  className,
}: {
  model: Model;
  className: string;
}) {
  const { t } = useLanguage();
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        ref={opener}
        className={className}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Icon name="plus" />
        <span>{t('addCollection')}</span>
      </button>
      {open &&
        createPortal(
          <CollectionDialog
            mode="new"
            model={model}
            games={games}
            openerRef={opener}
            fallbackRef={opener}
            onClose={() => setOpen(false)}
          />,
          document.body,
        )}
    </>
  );
}

export default function Collections({
  model,
  itemClassName,
}: {
  model: Model;
  itemClassName: string;
}) {
  const { t, language } = useLanguage();
  const ownerTitle = t('ownerCollection');
  const { collection, shared, active, saved, warning, open } = model;
  const [mode, setMode] = useState<CollectionMode | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const fallback = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (model.revision > 0) fallback.current?.focus({ preventScroll: true });
  }, [model.revision]);
  function show(button: HTMLButtonElement, next: CollectionMode) {
    opener.current = button;
    setMode(next);
  }
  return (
    <section className={styles.panel} aria-label={t('collections')}>
      <div className={styles.row}>
        <span className={styles.avatar} aria-hidden="true">
          {collection ? Array.from(collection.name)[0]?.toUpperCase() : 'W'}
        </span>
        <div className={styles.title}>
          <strong aria-hidden="true">{collection?.name ?? ownerTitle}</strong>
          <select
            ref={fallback}
            aria-label={t('openCollection')}
            value={active}
            onChange={(e) => open(e.target.value)}
          >
            <option value="">{ownerTitle}</option>
            {saved.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
            {shared && <option value="shared">{collection?.name}</option>}
          </select>
        </div>
      </div>
      {collection && !model.load && (
        <>
          {model.importedCount !== undefined && (
            <p role="status" className={styles.note}>
              {formatNotice(t, language, [
                [
                  model.importedCount === 1
                    ? 'importedGameOne'
                    : 'importedGameMany',
                  model.importedCount,
                ],
              ])}
            </p>
          )}
          {shared && <p className={styles.note}>{t('sharedCollection')}</p>}
          {!!collection.missing && (
            <p role="status" className={styles.note}>
              {formatNotice(t, language, [
                ['sharedMissing', collection.missing],
              ])}
            </p>
          )}
        </>
      )}
      {/* A load shows its progress and errors in the catalog area. */}
      {warning && !model.load && (
        <p role="alert" className={styles.alert}>
          {formatNotice(t, language, warning)}
        </p>
      )}
      {collection && (
        <div className={styles.actions}>
          {!model.load && (
            <>
              <button
                type="button"
                className={itemClassName}
                aria-haspopup="dialog"
                onClick={(e) => show(e.currentTarget, shared ? 'copy' : 'edit')}
              >
                <Icon name={shared ? 'plus' : 'pencil'} />
                <span>
                  {shared ? t('copyCollection') : t('editCollection')}
                </span>
              </button>
              {!!collection.games.length && (
                <button
                  type="button"
                  className={itemClassName}
                  aria-haspopup="dialog"
                  onClick={(e) => show(e.currentTarget, 'share')}
                >
                  <Icon name="share" />
                  <span>{t('shareCollection')}</span>
                </button>
              )}
            </>
          )}
          {/* Saved collections stay in the selector, which receives focus. */}
          <button
            type="button"
            className={itemClassName}
            onClick={() => open('')}
          >
            <Icon name="reset" />
            <span>{t('resetCollection')}</span>
          </button>
        </div>
      )}
      {mode &&
        createPortal(
          <CollectionDialog
            {...{
              mode,
              model,
              games,
              openerRef: opener,
              fallbackRef: fallback,
            }}
            onClose={() => setMode(null)}
          />,
          document.body,
        )}
    </section>
  );
}
