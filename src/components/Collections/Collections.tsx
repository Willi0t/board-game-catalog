import BggBadge from '../BggBadge/BggBadge';
import { ImportError } from '../../utils/fetchOwned';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type useCollections from '../../hooks/useCollections';
import useModalDialog from '../../hooks/useModalDialog';
import games from '../../data/games';
import filterGames from '../../utils/filterGames';
import Icon from '../Icon/Icon';
import { useLanguage } from '../../i18n/LanguageContext';
import { tagSearchText } from '../../i18n/translations';

import { prepareOwnedCollection } from '../../utils/ownedGames';
import { shareFragment } from '../../utils/collections';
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

export default function Collections({ model }: { model: Model }) {
  const ownerTitle = 'William’s collection';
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
    <section className={styles.panel} aria-label="Samlingar">
      <div className={styles.row}>
        <span className={styles.avatar} aria-hidden="true">
          {collection ? Array.from(collection.name)[0]?.toUpperCase() : 'W'}
        </span>
        <div className={styles.title}>
          <strong aria-hidden="true">{collection?.name ?? ownerTitle}</strong>
          <select
            ref={fallback}
            aria-label="Öppna samling"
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
      {collection && !model.loadingShared && (
        <>
          {collection.badge && (
            <a href="https://boardgamegeek.com/" className={styles.credit}>
              <img src={collection.badge} alt="Powered by BoardGameGeek" />
            </a>
          )}
          {shared && <strong>Delad samling</strong>}
          <div className={styles.actions}>
            <button
              onClick={(e) => show(e.currentTarget, shared ? 'copy' : 'edit')}
            >
              {shared ? 'Spara egen kopia' : 'Redigera samling'}
            </button>
            {!!collection.games.length && (
              <button onClick={(e) => show(e.currentTarget, 'share')}>
                Dela samling
              </button>
            )}
          </div>
          {!!collection.missing && (
            <p role="status">
              Antal spel som saknas i katalogen och utelämnas:{' '}
              {collection.missing}.
            </p>
          )}
        </>
      )}
      {warning && (
        <p role={model.loadingShared ? 'status' : 'alert'}>{warning}</p>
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
  const { t } = useLanguage();
  const [bggOnly, setBggOnly] = useState(false);
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function importOwned() {
    if (busy) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setMessage('');
    try {
      const { games: owned, badge } = await model.fetchOwned(
        username.trim(),
        controller.signal,
        setMessage,
      );
      if (controller.signal.aborted) return;
      const result = prepareOwnedCollection(
        username.trim(),
        owned,
        games,
        bggOnly,
      );
      if (!result.games.length) {
        setMessage(
          'Inga publika ägda spel hittades. Kontrollera BGG-användarnamnet.',
        );
        return;
      }
      model.save({ ...result.collection, badge });
      options.onClose();
    } catch (error) {
      if (!controller.signal.aborted)
        setMessage(
          error instanceof ImportError
            ? error.message
            : 'Samlingen kunde inte importeras eller sparas.',
        );
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const source = mode === 'new' ? null : model.collection;
  const [name, setName] = useState(source?.name ?? '');
  const [gameIds, setIds] = useState(
    () => source?.games.map((g) => g.id) ?? [],
  );
  const [query, setQuery] = useState('');
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState('');
  const url =
    location.origin +
    location.pathname +
    shareFragment({
      name,
      gameIds:
        source?.bggOnly === undefined
          ? gameIds
          : source.games.map((game) => 'bgg-' + game.bggId),
      bggOnly: source?.bggOnly,
    });
  const titles = {
    new: 'Skapa samling',
    edit: 'Redigera samling',
    copy: 'Spara egen kopia',
    share: 'Dela samling',
  };
  return (
    <dialog {...dialog} className={styles.dialog} aria-label={titles[mode]}>
      <div className={styles.content}>
        <header>
          <h2>{titles[mode]}</h2>
          <button onClick={options.onClose}>Stäng</button>
        </header>
        {mode === 'share' ? (
          <>
            <strong>{name}</strong>
            <p>
              Länken är en ögonblicksbild av samlingen när den delades. Alla med
              länken kan se namnet och spelen. Senare ändringar kräver en ny
              länk.
            </p>
            <label>
              Delningslänk
              <input readOnly value={url} onFocus={(e) => e.target.select()} />
            </label>
            <button
              className={styles.primary}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  setMessage('Länken är kopierad.');
                } catch {
                  setMessage('Markera och kopiera länken i fältet ovan.');
                }
              }}
            >
              Kopiera länk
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
                  Välj spel manuellt
                </button>
                <button
                  aria-pressed={importing}
                  onClick={() => setImporting(true)}
                >
                  Importera från BoardGameGeek
                </button>
              </div>
            )}
            {importing ? (
              <>
                <label>
                  BGG-användarnamn
                  <input
                    placeholder="acheaphigh"
                    autoComplete="off"
                    maxLength={60}
                    disabled={busy}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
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
                <button
                  className={styles.primary}
                  disabled={busy || !username.trim()}
                  onClick={() => void importOwned()}
                >
                  {busy ? 'Importerar…' : 'Importera samling'}
                </button>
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
                              badge: source.badge,
                              importedGames: source.games,
                            }),
                      },
                      mode === 'edit' ? model.active : undefined,
                    );
                    options.onClose();
                  } catch {
                    setMessage(
                      'Kunde inte spara. Kontrollera webbläsarens lagringsutrymme och inställningar.',
                    );
                  }
                }}
              >
                <label>
                  Samlingens namn
                  <input
                    required
                    maxLength={60}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label>
                  Sök spel
                  <input
                    type="search"
                    value={query}
                    placeholder="Titel, kategori eller mekanik"
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                <div className={styles.list}>
                  {filterGames(
                    source?.bggOnly !== undefined ? source.games : games,
                    { query: query.trim(), sort: 'name' },
                    tagSearchText,
                  ).map((game) => (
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
                  <span aria-live="polite">{gameIds.length} valda spel</span>
                  <button
                    className={styles.primary}
                    disabled={!name.trim() || !gameIds.length}
                  >
                    Spara samling
                  </button>
                </footer>
                <small>Samlingen sparas bara i den här webbläsaren.</small>
              </form>
            )}
          </>
        )}
        {message && <p role="status">{message}</p>}
        {mode === 'new' && (
          <footer className={styles.dialogCredit}>
            <BggBadge />
          </footer>
        )}
      </div>
    </dialog>
  );
}
