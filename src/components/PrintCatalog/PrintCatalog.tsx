import BggBadge from '../BggBadge/BggBadge';
import Icon from '../Icon/Icon';
import OptionCount from '../OptionCount/OptionCount';
import WelcomePanel from '../WelcomePanel/WelcomePanel';
import welcomeStyles from '../WelcomePanel/WelcomePanel.module.css';
import pickerOptionStyles from '../PickerOption/PickerOption.module.css';
import { lookupGame } from './lookupGame';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatNotice, type MessageSpec } from '../../i18n/translations';
import useBggBadge from '../../hooks/useBggBadge';
import useModalDialog from '../../hooks/useModalDialog';
import type { Game, GameSummary } from '../../types/game';
import { withAllDetails } from '../../data/gameDetails';
import {
  CatalogCover,
  CatalogIndex,
  CatalogStats,
  getPrintFacts,
  indexPageCount,
  needsBgg,
  PrintCard,
  type BggGame,
} from './catalogPages';
import styles from './PrintCatalog.module.css';

type BggResponse = {
  game: BggGame | null;
  reason?: string;
  error?: string;
};

export interface PrintProgress {
  bgg: ReadonlyMap<string, BggGame>;
  unmatched: ReadonlyMap<string, string>;
}

interface PrintCatalogProps {
  progress?: PrintProgress;
  collection: {
    name: string;
    games: GameSummary[];
    bggOnly?: boolean;
  } | null;
  games: GameSummary[];
  visibleGames: GameSummary[];
  openerRef: RefObject<HTMLElement | null>;
  fallbackRef: RefObject<HTMLElement | null>;
  onClose: (progress: PrintProgress) => void;
}

type Scope = 'owned' | 'visible' | 'all' | 'collection';

// The start page's cover shows only the first rows of the collage. Its rows
// depend only on the games before them and a few after, so a prefix gives
// the same rows with fewer images.
const coverPreviewGames = 40;

function usesImportedData(game: Game, local?: Game) {
  if (!local) return true;
  return (
    JSON.stringify([
      getPrintFacts(game),
      game.description,
      game.mechanics,
      game.hero,
      game.cover,
      game.title,
      game.edition,
      game.gameTypes,
    ]) !==
    JSON.stringify([
      getPrintFacts(local),
      local.description,
      local.mechanics,
      local.hero,
      local.cover,
      local.title,
      local.edition,
      local.gameTypes,
    ])
  );
}

function byRating(games: Game[]) {
  return games.slice().sort((a, b) => (b.bggRating ?? 0) - (a.bggRating ?? 0));
}

// Waits until every image in the catalog has loaded or failed.
async function imagesReady(content: RefObject<HTMLDivElement | null>) {
  await document.fonts.ready;
  while (content.current) {
    const images = Array.from(content.current.querySelectorAll('img'));
    await Promise.allSettled(images.map((img) => img.decode()));
    // A failed source can be replaced by a new fallback image.
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    const currentImages = Array.from(
      content.current?.querySelectorAll('img') ?? [],
    );
    if (
      currentImages.length === images.length &&
      currentImages.every((img, index) => img === images[index] && img.complete)
    )
      return;
  }
}

export default function PrintCatalog({
  collection,
  games: gameSummaries,
  visibleGames: visibleSummaries,
  openerRef,
  fallbackRef,
  progress,
  onClose,
}: PrintCatalogProps) {
  const { language, t } = useLanguage();
  const [view, setView] = useState<'start' | 'preview'>('start');
  const [scope, setScope] = useState<Scope>(collection ? 'collection' : 'all');
  const [bgg, setBgg] = useState<ReadonlyMap<string, BggGame>>(
    () => progress?.bgg ?? new Map(),
  );
  const [unmatched, setUnmatched] = useState<ReadonlyMap<string, string>>(
    () => progress?.unmatched ?? new Map(),
  );
  const close = () => onClose({ bgg, unmatched });
  const returnToPreview = useRef(false);
  const back = () => {
    returnToPreview.current = true;
    setView('start');
  };
  // Escape and the backdrop go back from the preview and close the start page.
  const dialog = useModalDialog({
    onClose: view === 'preview' ? back : close,
    openerRef,
    fallbackRef,
  });
  const badge = useBggBadge();
  const [status, setStatus] = useState<{ text: string; alert: boolean }>();
  const [lookupProgress, setLookupProgress] = useState<{
    done: number;
    total: number;
  }>();
  const [loading, setLoading] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [bggMissing, setBggMissing] = useState(false);
  const lookup = useRef<AbortController | null>(null);
  const content = useRef<HTMLDivElement>(null);
  const startTitle = useRef<HTMLHeadingElement>(null);
  const previewTitle = useRef<HTMLHeadingElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const previewTitleId = useId();
  const scopeName = useId();
  const bggHeadingId = useId();
  // The print catalog loads with the details bundle, so every game is complete.
  const games = useMemo(() => withAllDetails(gameSummaries), [gameSummaries]);
  const visibleGames = useMemo(
    () => withAllDetails(visibleSummaries),
    [visibleSummaries],
  );
  const collectionGames = useMemo(
    () => collection && withAllDetails(collection.games),
    [collection],
  );
  const scopes = useMemo(() => {
    const owned = byRating(games.filter((game) => game.upcoming === false));
    const options: { value: Scope; label: string; games: Game[] }[] = [];
    if (collection && collectionGames)
      options.push({
        value: 'collection',
        label: collection.name,
        games: collectionGames,
      });
    options.push(
      { value: 'owned', label: t('catalogOwned'), games: owned },
      { value: 'visible', label: t('catalogVisible'), games: visibleGames },
      { value: 'all', label: t('catalogAllGames'), games: byRating(games) },
    );
    // The current selection is part of the collection, or of all games:
    // when it holds every one of them it is the same choice.
    const whole = collectionGames ?? games;
    return options.filter(
      ({ value, games: chosen }) =>
        value === 'all' ||
        (chosen.length > 0 &&
          (value !== 'visible' || chosen.length !== whole.length)),
    );
  }, [collection, collectionGames, games, visibleGames, t]);
  const selected =
    scopes.find((option) => option.value === scope)?.games ?? games;
  const imported =
    collection?.bggOnly !== undefined &&
    (scope === 'collection' || scope === 'visible');
  const localById = imported
    ? new Map(games.map((game) => [game.id, game]))
    : undefined;
  const entries = selected.map((game) => ({
    game,
    facts: getPrintFacts(game, imported ? undefined : bgg.get(game.id)),
    bgg: imported ? undefined : bgg.get(game.id),
    importedBggId:
      imported && usesImportedData(game, localById?.get(game.id))
        ? game.bggId
        : undefined,
  }));
  // Cover and statistics each occupy one page in addition to the index.
  const firstGamePage = indexPageCount(entries.length) + 3;
  const pageCount = firstGamePage - 1 + entries.length;
  const pending = selected.filter(
    (game) =>
      !imported &&
      needsBgg(game) &&
      !bgg.has(game.id) &&
      !unmatched.has(game.id),
  );
  const collectionName =
    collection && (scope === 'collection' || scope === 'visible')
      ? collection.name
      : 'Spelhyllan';
  const bggAvailable = badge !== null && !bggMissing;
  const busy = loading || printing;
  const numbers = new Intl.NumberFormat(language);

  useEffect(() => () => lookup.current?.abort(), []);

  useEffect(() => {
    if (view === 'preview') {
      dialog.ref.current?.scrollTo({ top: 0, behavior: 'instant' });
      previewTitle.current?.focus({ preventScroll: true });
    } else if (returnToPreview.current) previewButton.current?.focus();
    else startTitle.current?.focus({ preventScroll: true });
  }, [view, dialog.ref]);

  // The pages are rendered for printing first; print once their images are in.
  useEffect(() => {
    if (!printing) return;
    let active = true;
    void (async () => {
      try {
        await imagesReady(content);
        if (active && content.current) window.print();
      } finally {
        if (active) setPrinting(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [printing]);

  const completeWithBgg = async () => {
    const controller = new AbortController();
    lookup.current = controller;
    setLoading(true);
    const report = (alert: boolean, notice: MessageSpec[]) =>
      setStatus({ text: formatNotice(t, language, notice), alert });
    const say = (...notice: MessageSpec[]) => report(false, notice);
    const warn = (...notice: MessageSpec[]) => report(true, notice);
    const matches = (): MessageSpec => [
      matched === 1 ? 'catalogBggMatchesOne' : 'catalogBggMatchesMany',
      matched,
    ];
    const list = new Intl.ListFormat(language);
    const secondsFormat = new Intl.NumberFormat(language, {
      style: 'unit',
      unit: 'second',
      unitDisplay: 'long',
    });
    let matched = selected.filter((game) => bgg.has(game.id)).length;
    const unresolved = new Map(unmatched);
    const failed: string[] = [];
    try {
      for (const [index, game] of pending.entries()) {
        if (controller.signal.aborted) return;
        setLookupProgress({ done: index, total: pending.length });
        const progress = t(
          'catalogBggGameProgress',
          game.title,
          numbers.format(index + 1),
          numbers.format(pending.length),
        );
        const lastFailure = failed.at(-1);
        say(
          ['catalogBggSearching', progress],
          matches(),
          ...(lastFailure
            ? [['catalogBggGameFailed', lastFailure] satisfies MessageSpec]
            : []),
        );
        const response = await lookupGame(
          game.id,
          controller.signal,
          (limited, seconds) =>
            say(
              ['catalogBggSearching', progress],
              [limited ? 'catalogBggWaitLimited' : 'catalogBggWaitTemporary'],
              ['retryIn', secondsFormat.format(seconds)],
              matches(),
            ),
        );
        if (controller.signal.aborted) return;
        const result: BggResponse | undefined = await response
          ?.json()
          .catch(() => undefined);
        if (controller.signal.aborted) return;
        if (response?.status === 404 || (response?.ok && !result)) {
          warn(['catalogBggRouteMissing']);
          return;
        }
        if (result?.error === 'not-configured') {
          setBggMissing(true);
          setStatus(undefined);
          return;
        }
        if (result?.error === 'bgg-authorization') {
          warn(['bggAuthorization']);
          return;
        }
        if (response?.status === 429) {
          warn(['catalogBggStillLimited', game.title], matches(), [
            'tryAgainLater',
          ]);
          return;
        }
        if (!response?.ok || !result) {
          const reason =
            result?.error === 'timeout'
              ? t('bggTimeout')
              : result?.error === 'invalid-xml'
                ? t('bggInvalidXml')
                : response
                  ? 'HTTP ' + response.status
                  : t('bggNetwork');
          failed.push(`${game.title} (${reason})`);

          continue;
        }
        if (result.game) {
          const data = result.game;
          setBgg((previous) => new Map(previous).set(game.id, data));
          matched++;
        } else {
          unresolved.set(game.id, result.reason ?? 'missing');
          setUnmatched(new Map(unresolved));
        }
      }
      const ambiguous = selected
        .filter((g) => unresolved.get(g.id) === 'ambiguous')
        .map((g) => g.title);
      const missing = selected.filter(
        (g) => unresolved.get(g.id) === 'missing',
      ).length;
      const notice: MessageSpec[] = [
        ['catalogBggComplete'],
        matches(),
        ['catalogBggResults', missing, failed.length],
      ];
      if (failed.length)
        notice.push(
          ['catalogBggGameFailed', list.format(failed)],
          ['catalogBggRetryRemaining'],
        );
      if (ambiguous.length)
        notice.push(['catalogBggAmbiguous', list.format(ambiguous)]);
      say(...notice);
    } catch {
      if (!controller.signal.aborted) warn(['bggUnavailable'], ['bggDataKept']);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setLookupProgress(undefined);
      }
    }
  };

  const cancelLookup = () => {
    lookup.current?.abort();
    setLoading(false);
    setLookupProgress(undefined);
    setStatus({
      text: formatNotice(t, language, [
        ['catalogBggCanceled'],
        ['bggDataKept'],
      ]),
      alert: false,
    });
  };

  const print = () => {
    if (!busy && selected.length) setPrinting(true);
  };

  const printButton = (className: string) => (
    <button
      type="button"
      className={className}
      // Stays focusable while the pages are prepared.
      aria-disabled={busy || !selected.length}
      onClick={print}
    >
      {t(printing ? 'catalogPreparing' : 'catalogSavePdf')}
    </button>
  );

  const bggBox = (
    <section className={styles.bggBox} aria-labelledby={bggHeadingId}>
      <div className={styles.bggHeading}>
        <h3 id={bggHeadingId}>{t('catalogBggHeading')}</h3>
        {bggAvailable && <BggBadge className={styles.bggBadge} />}
      </div>
      <p>{t(bggAvailable ? 'catalogBggHelp' : 'catalogBggUnavailable')}</p>
      {bggAvailable && (
        <>
          {!loading && (
            <p className={styles.bggPending}>
              {pending.length
                ? t('catalogBggPending', pending.length)
                : t('catalogBggNothing')}
            </p>
          )}
          {lookupProgress && (
            <progress
              className={styles.bggProgress}
              value={lookupProgress.done}
              max={lookupProgress.total}
              aria-hidden="true"
            />
          )}
          <div className={styles.bggActions}>
            {loading ? (
              <button type="button" onClick={cancelLookup}>
                {t('catalogCancelBgg')}
              </button>
            ) : (
              <button
                type="button"
                disabled={!pending.length || printing}
                onClick={() => void completeWithBgg()}
              >
                {t('catalogFillBgg')}
              </button>
            )}
          </div>
        </>
      )}
      {status && (
        <p className={styles.status} role={status.alert ? 'alert' : 'status'}>
          {status.text}
        </p>
      )}
    </section>
  );

  return createPortal(
    <dialog
      {...dialog}
      onCancel={(event) => {
        // Without a recent user action the browser closes the dialog anyway,
        // even from the preview, so close it properly.
        if (event.cancelable) dialog.onCancel(event);
        else close();
      }}
      className={`${styles.printRoot} ${
        view === 'preview' ? styles.catalog : welcomeStyles.dialog
      }`}
      aria-labelledby={view === 'preview' ? previewTitleId : titleId}
      aria-describedby={view === 'start' ? descriptionId : undefined}
    >
      {view === 'start' ? (
        <WelcomePanel
          className={styles.screenOnly}
          bannerClassName={styles.coverBanner}
          banner={
            <div className={styles.coverThumbnail} aria-hidden="true" inert>
              <div className={styles.coverThumbnailPage}>
                <CatalogCover
                  games={selected.slice(0, coverPreviewGames)}
                  count={selected.length}
                  collectionName={collectionName}
                />
              </div>
            </div>
          }
          closeLabel={t('closeCatalog')}
          onClose={close}
          title={t('catalogStartTitle')}
          titleId={titleId}
          titleRef={startTitle}
          description={t('catalogStartIntro')}
          descriptionId={descriptionId}
          features={[
            { label: t('catalogCoverFeature'), text: t('catalogCoverText') },
            { label: t('catalogIndex'), text: t('catalogIndexText') },
            { label: t('catalogStats'), text: t('catalogStatsText') },
            { label: t('catalogGamePages'), text: t('catalogGamePagesText') },
          ]}
        >
          <fieldset className={styles.scope}>
            <legend>{t('catalogScope')}</legend>
            <div className={styles.scopeOptions}>
              {scopes.map((option) => (
                <label key={option.value}>
                  <input
                    className={pickerOptionStyles.input}
                    type="radio"
                    name={scopeName}
                    checked={scope === option.value}
                    disabled={busy}
                    onChange={() => {
                      setStatus(undefined);
                      setScope(option.value);
                    }}
                  />
                  <span>{option.label}</span>
                  <OptionCount
                    count={option.games.length}
                    selected={scope === option.value}
                  />
                </label>
              ))}
            </div>
          </fieldset>
          {bggBox}
          <div className={`${welcomeStyles.actions} ${styles.startActions}`}>
            <button
              ref={previewButton}
              type="button"
              disabled={!selected.length}
              onClick={() => {
                returnToPreview.current = false;
                setView('preview');
              }}
            >
              {t('catalogPreview')}
            </button>
            {printButton(welcomeStyles.primary)}
          </div>
        </WelcomePanel>
      ) : (
        <div className={styles.previewBar}>
          <button type="button" onClick={back}>
            <Icon name="arrow" size={16} className={styles.backIcon} />
            <span className={styles.backLabel}>{t('catalogBack')}</span>
          </button>
          <h2 id={previewTitleId} ref={previewTitle} tabIndex={-1}>
            {t('catalogTitle')}
            <span>{t('catalogPageCount', numbers.format(pageCount))}</span>
          </h2>
          {printButton(styles.primary)}
        </div>
      )}
      {(view === 'preview' || printing) && (
        <div
          ref={content}
          className={`${styles.document} ${
            view === 'preview' ? '' : styles.printOnly
          }`}
        >
          <CatalogCover games={selected} collectionName={collectionName} />
          <CatalogIndex entries={entries} firstGamePage={firstGamePage} />
          <CatalogStats entries={entries} />
          {entries.map((entry, index) => (
            <PrintCard
              key={entry.game.id}
              {...entry}
              page={firstGamePage + index}
            />
          ))}
        </div>
      )}
    </dialog>,
    document.body,
  );
}
