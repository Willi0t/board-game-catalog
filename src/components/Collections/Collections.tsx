import BggBadge from '../BggBadge/BggBadge';
import BggProgress from '../BggProgress/BggProgress';
import type { BggProgress as Progress } from '../../utils/bggProgress';
import { ImportError } from '../../utils/fetchOwned';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type useCollections from '../../hooks/useCollections';
import useModalDialog from '../../hooks/useModalDialog';
import games from '../../data/games';
import loadGameDetails from '../../data/loadGameDetails';
import { hasDetails } from '../../data/gameRecords';
import filterGames from '../../utils/filterGames';
import Icon from '../Icon/Icon';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  formatNotice,
  tagSearchText,
  type Notice,
} from '../../i18n/translations';

import { prepareOwnedCollection } from '../../utils/ownedGames';
import { collectionShareUrl } from '../../utils/collections';
import styles from './Collections.module.css';

type Model = ReturnType<typeof useCollections>;
type Mode = 'new' | 'edit' | 'share' | 'copy';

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
          <Editor
            mode="new"
            model={model}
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
  const [mode, setMode] = useState<Mode | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const fallback = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (model.revision > 0) fallback.current?.focus({ preventScroll: true });
  }, [model.revision]);
  function show(button: HTMLButtonElement, next: Mode) {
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
      {collection && !model.loadingShared && !model.failedShared && (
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
      {/* A failed shared link shows its error in the catalog area. */}
      {warning && !model.failedShared && (
        <p
          role={model.loadingShared ? 'status' : 'alert'}
          className={model.loadingShared ? styles.note : styles.alert}
        >
          {formatNotice(t, language, warning)}
        </p>
      )}
      {collection && (
        <div className={styles.actions}>
          {!model.loadingShared && !model.failedShared && (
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
          <Editor
            {...{ mode, model, openerRef: opener, fallbackRef: fallback }}
            onClose={() => setMode(null)}
          />,
          document.body,
        )}
    </section>
  );
}

function Editor({
  mode,
  model,
  ...options
}: {
  mode: Mode;
  model: Model;
  openerRef: RefObject<HTMLButtonElement | null>;
  fallbackRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const dialog = useModalDialog(options);
  const { t, language } = useLanguage();
  const [bggOnly, setBggOnly] = useState(false);
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<Progress>();
  const [failed, setFailed] = useState(false);
  const request = useRef<AbortController | null>(null);
  // Starting, cancelling or failing replaces the focused button; move focus
  // to the button that replaces it instead of losing it to the page.
  const action = useRef<HTMLButtonElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!document.activeElement || document.activeElement === document.body)
      action.current?.focus();
  }, [busy]);
  function cancelImport() {
    request.current?.abort();
    setBusy(false);
    setProgress(undefined);
  }
  async function importOwned() {
    if (busy) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setFailed(false);
    setMessage(undefined);
    setProgress({ step: { phase: 'collection' }, percent: 0 });
    try {
      const [{ games: owned }, { withAllDetails }] = await Promise.all([
        model.fetchOwned(username.trim(), controller.signal, (next) => {
          if (!controller.signal.aborted) setProgress(next);
        }),
        loadGameDetails(),
      ]);
      if (controller.signal.aborted) return;
      const result = prepareOwnedCollection(
        username.trim(),
        owned,
        withAllDetails(games),
        bggOnly,
      );
      if (!result.games.length) {
        setMessage([['bggCollectionEmpty']]);
        return;
      }
      model.save(
        { ...result.collection, bggUser: username.trim() },
        undefined,
        result.games.length,
      );
      options.onClose();
    } catch (error) {
      if (!controller.signal.aborted) {
        setFailed(true);
        setMessage(
          error instanceof ImportError
            ? error.notice
            : [['importCollectionFailed']],
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        setBusy(false);
        setProgress(undefined);
      }
    }
  }

  const source = mode === 'new' ? null : model.collection;
  const [name, setName] = useState(source?.name ?? '');
  const [gameIds, setIds] = useState(
    () => source?.games.map((g) => g.id) ?? [],
  );
  const [query, setQuery] = useState('');
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState<Notice>();
  const matches = filterGames(
    source?.bggOnly !== undefined ? source.games : games,
    { query: query.trim(), sort: 'name' },
    tagSearchText,
    language,
  );
  const url = collectionShareUrl(
    { name, bggOnly: source?.bggOnly, games: source?.games ?? [] },
    gameIds,
  );
  const titles = {
    new: t('createCollection'),
    edit: t('editCollection'),
    copy: t('copyCollection'),
    share: t('shareCollection'),
  };
  return (
    <dialog {...dialog} className={styles.dialog} aria-label={titles[mode]}>
      <div className={styles.content}>
        <header>
          <h2>{titles[mode]}</h2>
          <button onClick={options.onClose}>{t('close')}</button>
        </header>
        {mode === 'share' ? (
          <>
            <strong>{name}</strong>
            <p>{t('shareHelp')}</p>
            <label>
              {t('shareLink')}
              <input readOnly value={url} onFocus={(e) => e.target.select()} />
            </label>
            <button
              className={styles.primary}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  setMessage([['linkCopied']]);
                } catch {
                  setMessage([['copyLinkHelp']]);
                }
              }}
            >
              {t('copyLink')}
            </button>
          </>
        ) : (
          <>
            {mode === 'new' && (
              <div className={styles.actions}>
                <button
                  disabled={busy}
                  aria-pressed={!importing}
                  onClick={() => setImporting(false)}
                >
                  {t('chooseGames')}
                </button>
                <button
                  aria-pressed={importing}
                  onClick={() => setImporting(true)}
                >
                  {t('importFromBgg')}
                </button>
              </div>
            )}
            {importing ? (
              <>
                <label>
                  {t('bggUsername')}
                  <input
                    placeholder="acheaphigh"
                    autoComplete="off"
                    maxLength={60}
                    disabled={busy}
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      setFailed(false);
                    }}
                  />
                </label>
                <label className={styles.sourceChoice}>
                  <input
                    type="checkbox"
                    checked={bggOnly}
                    disabled={busy}
                    onChange={(e) => setBggOnly(e.target.checked)}
                  />
                  {t('bggOnly')}
                </label>
                {busy && progress ? (
                  <>
                    <BggProgress
                      progress={progress}
                      className={styles.importProgress}
                    />
                    <button type="button" ref={action} onClick={cancelImport}>
                      {t('cancelImport')}
                    </button>
                  </>
                ) : (
                  <button
                    ref={action}
                    className={styles.primary}
                    disabled={!username.trim()}
                    onClick={() => void importOwned()}
                  >
                    {t(failed ? 'tryAgain' : 'importCollection')}
                  </button>
                )}
              </>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  try {
                    model.save(
                      {
                        name: name.trim(),
                        gameIds,
                        ...(source?.bggOnly === undefined
                          ? {}
                          : {
                              bggOnly: source.bggOnly,
                              ...(source.bggUser && {
                                bggUser: source.bggUser,
                              }),
                              // Imported games keep their own details.
                              importedGames: source.games.filter(hasDetails),
                            }),
                      },
                      mode === 'edit' ? model.active : undefined,
                    );
                    options.onClose();
                  } catch {
                    setMessage([['saveCollectionFailed']]);
                  }
                }}
              >
                <label>
                  {t('collectionName')}
                  <input
                    required
                    maxLength={60}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label>
                  {t('search')}
                  <input
                    type="search"
                    value={query}
                    placeholder={t('collectionSearchPlaceholder')}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                <div className={styles.list}>
                  {matches.length === 0 && (
                    <p role="status">{t('noGamesFound')}</p>
                  )}
                  {matches.map((game) => (
                    <label key={game.id}>
                      <input
                        type="checkbox"
                        checked={gameIds.includes(game.id)}
                        onChange={(e) =>
                          setIds(
                            e.target.checked
                              ? [...gameIds, game.id]
                              : gameIds.filter((id) => id !== game.id),
                          )
                        }
                      />
                      {[game.title, game.edition].filter(Boolean).join(' · ')}
                    </label>
                  ))}
                </div>
                <footer>
                  <span aria-live="polite">
                    {formatNotice(t, language, [
                      [
                        gameIds.length === 1
                          ? 'selectedGameOne'
                          : 'selectedGameMany',
                        gameIds.length,
                      ],
                    ])}
                  </span>
                  <button
                    className={styles.primary}
                    disabled={!name.trim() || !gameIds.length}
                  >
                    {t('saveCollection')}
                  </button>
                </footer>
                <small>{t('collectionLocalOnly')}</small>
              </form>
            )}
          </>
        )}
        {message && (
          <p role={failed ? 'alert' : 'status'}>
            {formatNotice(t, language, message)}
          </p>
        )}
        {mode === 'new' && !busy && (
          <footer className={styles.dialogCredit}>
            <BggBadge />
          </footer>
        )}
      </div>
    </dialog>
  );
}
