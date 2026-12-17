import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import type useCollections from '../../hooks/useCollections';
import useModalDialog from '../../hooks/useModalDialog';
import { hasDetails } from '../../data/gameRecords';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatNotice, type Notice } from '../../i18n/translations';
import type { GameSummary } from '../../types/game';
import { collectionShareUrl } from '../../utils/collections';
import BggBadge from '../BggBadge/BggBadge';
import GameChecklist from '../GameChecklist/GameChecklist';
import Icon from '../Icon/Icon';
import WelcomePanel from '../WelcomePanel/WelcomePanel';
import welcomeStyles from '../WelcomePanel/WelcomePanel.module.css';
import styles from './CollectionDialog.module.css';

/** The start page's image, until the collections get one of their own. */
export const collectionBanner = '/images/ui/game-picker-banner.webp';

type Model = ReturnType<typeof useCollections>;
export type CollectionMode = 'new' | 'edit' | 'share' | 'copy';
export type CollectionView = 'start' | 'import' | 'choose' | 'share';

/** New collections start on a page with the two ways; the others open at once. */
export function firstView(mode: CollectionMode): CollectionView {
  return mode === 'new' ? 'start' : mode === 'share' ? 'share' : 'choose';
}

export default function CollectionDialog({
  mode,
  model,
  games,
  startAt = firstView(mode),
  ...options
}: {
  mode: CollectionMode;
  model: Pick<Model, 'collection' | 'active' | 'save' | 'startImport'>;
  /** Every game of the catalog, for collections chosen by hand. */
  games: readonly GameSummary[];
  /** A view other than the mode's first; the start page stays the way back. */
  startAt?: CollectionView;
  openerRef: RefObject<HTMLButtonElement | null>;
  fallbackRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const { t, language } = useLanguage();
  const [view, setView] = useState(startAt);
  // Only the views reached from the start page lead back to it.
  const back =
    mode === 'new' && view !== 'start' ? () => setView('start') : undefined;
  // Escape and the backdrop go back from those views, and close the others.
  const dialog = useModalDialog({
    ...options,
    onClose: back ?? options.onClose,
  });
  const titleId = useId();
  const descriptionId = useId();
  const nameId = useId();
  const helpId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const { openerRef } = options;
  // The dialog lives outside the app, in the body; it takes the selected
  // game's colour from the button that opened it, like the other dialogs.
  useLayoutEffect(() => {
    const opener = openerRef.current;
    const accent =
      opener && getComputedStyle(opener).getPropertyValue('--accent');
    if (accent) dialog.ref.current?.style.setProperty('--accent', accent);
  }, [openerRef, dialog.ref]);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, [view]);

  const source = mode === 'new' ? null : model.collection;
  const [name, setName] = useState(source?.name ?? '');
  const [chosen, setChosen] = useState<ReadonlySet<string>>(
    () => new Set(source?.games.map((game) => game.id)),
  );
  const [username, setUsername] = useState('');
  const [bggOnly, setBggOnly] = useState(false);
  const [message, setMessage] = useState<Notice>();
  // An imported collection offers only its own games, which have their details.
  const choices = source?.bggOnly !== undefined ? source.games : games;
  // In the order they were chosen, as before: a collection's own order first.
  const offered = new Set(choices.map((game) => game.id));
  const gameIds = [...chosen].filter((id) => offered.has(id));

  function close() {
    options.onClose();
  }
  /** The catalog shows the import while it loads; the dialog closes. */
  function importOwned() {
    model.startImport(username.trim(), bggOnly);
    close();
  }
  function save() {
    try {
      model.save(
        {
          name: name.trim(),
          gameIds,
          ...(source?.bggOnly === undefined
            ? {}
            : {
                bggOnly: source.bggOnly,
                ...(source.bggUser && { bggUser: source.bggUser }),
                // Imported games keep their own details.
                importedGames: source.games.filter(hasDetails),
              }),
        },
        mode === 'edit' ? model.active : undefined,
      );
      close();
    } catch {
      setMessage([['saveCollectionFailed']]);
    }
  }

  const heading = (text: string) => (
    <div className={styles.bar}>
      {back ? (
        <button type="button" className={styles.back} onClick={back}>
          <Icon name="arrow" size={16} className={styles.backIcon} />
          {t('catalogBack')}
        </button>
      ) : (
        <span />
      )}
      <h2 id={titleId} ref={title} tabIndex={-1}>
        {text}
      </h2>
      <button
        type="button"
        className={styles.close}
        aria-label={t('close')}
        onClick={close}
      >
        <Icon name="close" size={18} />
      </button>
    </div>
  );
  const status = message && (
    <p role="status" className={styles.message}>
      {formatNotice(t, language, message)}
    </p>
  );

  let content;
  if (view === 'start')
    content = (
      <WelcomePanel
        banner={<img src={collectionBanner} alt="" />}
        closeLabel={t('close')}
        onClose={close}
        title={t('addCollection')}
        titleId={titleId}
        titleRef={title}
        description={t('collectionIntro')}
        descriptionId={descriptionId}
        features={[
          { label: t('importFromBgg'), text: t('collectionImportFeature') },
          { label: t('chooseGames'), text: t('collectionChooseFeature') },
        ]}
      >
        <div className={`${welcomeStyles.actions} ${styles.choices}`}>
          <button
            type="button"
            className={welcomeStyles.primary}
            onClick={() => setView('import')}
          >
            {t('importFromBgg')}
            <span className={welcomeStyles.badge}>{t('recommended')}</span>
          </button>
          <button type="button" onClick={() => setView('choose')}>
            {t('chooseGames')}
          </button>
        </div>
        <BggBadge className={styles.credit} />
      </WelcomePanel>
    );
  else if (view === 'import')
    content = (
      <form
        className={styles.view}
        onSubmit={(event) => {
          event.preventDefault();
          if (username.trim()) importOwned();
        }}
      >
        {heading(t('importFromBgg'))}
        <div className={styles.body}>
          <label className={styles.field}>
            {t('bggUsername')}
            <input
              placeholder="acheaphigh"
              autoComplete="off"
              maxLength={60}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
          </label>
          <div className={styles.option}>
            <label>
              <input
                type="checkbox"
                checked={bggOnly}
                aria-describedby={helpId}
                onChange={(event) => setBggOnly(event.target.checked)}
              />
              {t('bggOnly')}
            </label>
            <p id={helpId}>{t('bggOnlyHelp')}</p>
          </div>
          <button className={styles.primary} disabled={!username.trim()}>
            {t('importCollection')}
          </button>
          <BggBadge className={styles.credit} />
        </div>
      </form>
    );
  else if (view === 'choose')
    content = (
      <form
        className={`${styles.view} ${styles.choose}`}
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        {heading(
          mode === 'edit'
            ? t('editCollection')
            : mode === 'copy'
              ? t('copyCollection')
              : t('chooseGames'),
        )}
        <label className={`${styles.field} ${styles.name}`} htmlFor={nameId}>
          {t('collectionName')}
          <input
            id={nameId}
            required
            maxLength={60}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <GameChecklist
          games={choices}
          chosen={chosen}
          onChoose={(ids, add) => {
            const next = new Set(chosen);
            for (const id of ids) {
              if (add) next.add(id);
              else next.delete(id);
            }
            setChosen(next);
          }}
        />
        <div className={styles.footer}>
          {status}
          <small>{t('collectionLocalOnly')}</small>
          <button
            className={styles.primary}
            disabled={!name.trim() || !gameIds.length}
          >
            {mode === 'edit'
              ? t('saveChanges')
              : mode === 'copy'
                ? t('saveCopy')
                : t('createCollection')}
          </button>
        </div>
      </form>
    );
  else {
    const url = collectionShareUrl(
      { name, bggOnly: source?.bggOnly, games: source?.games ?? [] },
      gameIds,
    );
    content = (
      <div className={styles.view}>
        {heading(t('shareCollection'))}
        <div className={styles.body}>
          <strong className={styles.collection}>{name}</strong>
          <p className={styles.help}>{t('shareHelp')}</p>
          <label className={styles.field}>
            {t('shareLink')}
            <input
              readOnly
              value={url}
              onFocus={(event) => event.target.select()}
            />
          </label>
          <button
            type="button"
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
          {status}
        </div>
      </div>
    );
  }

  return (
    <dialog
      {...dialog}
      onCancel={(event) => {
        // Without a recent user action the browser closes the dialog anyway,
        // even from a view with a way back, so close it properly.
        if (event.cancelable) dialog.onCancel(event);
        else close();
      }}
      className={`${welcomeStyles.dialog} ${styles.dialog} ${
        view === 'choose' ? styles.tall : ''
      }`}
      aria-labelledby={titleId}
      aria-describedby={view === 'start' ? descriptionId : undefined}
    >
      {content}
    </dialog>
  );
}
