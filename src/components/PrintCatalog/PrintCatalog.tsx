import BggBadge from '../BggBadge/BggBadge';
import Icon from '../Icon/Icon';
import WelcomePanel from '../WelcomePanel/WelcomePanel';
import welcomeStyles from '../WelcomePanel/WelcomePanel.module.css';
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
  CatalogIndex,
  CatalogStats,
  getPrintFacts,
  indexPageCount,
  needsBgg,
  PrintCard,
  type BggGame,
} from './catalogPages';
import { BackCover, CoverQr, FrontCover, StaticCover } from './PrintCover';
import { denseQrSize, makeQr } from '../../utils/qrCode';
import CoverEditor, { type CoverTexts } from './CoverEditor';
import CatalogGamePicker from './CatalogGamePicker';
import gamePickerStyles from './CatalogGamePicker.module.css';
import editorStyles from './CoverEditor.module.css';
import { coverOwnerName, parseCoverUrl } from '../../utils/printCover';
import {
  coverSettingsKey,
  defaultCoverUrl,
  readCoverSettings,
  resolveCoverSlots,
  saveCoverSettings,
  staticCover,
  usesStaticCover,
  type CoverSettings,
} from '../../utils/coverSettings';
import {
  chosenGames,
  readExcludedGames,
  saveExcludedGames,
  withGamesChosen,
  withOnlyGamesChosen,
} from '../../utils/catalogSelection';
import { loadDescriptions } from '../../utils/localizedDescription';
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
    bggUser?: string;
  } | null;
  /** The open collection: '' for the owner's catalog, or 'shared' for a link. */
  collectionKey: string;
  games: GameSummary[];
  visibleGames: GameSummary[];
  openerRef: RefObject<HTMLElement | null>;
  fallbackRef: RefObject<HTMLElement | null>;
  onClose: (progress: PrintProgress) => void;
}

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
  collectionKey,
  games: gameSummaries,
  visibleGames: visibleSummaries,
  openerRef,
  fallbackRef,
  progress,
  onClose,
}: PrintCatalogProps) {
  const { language, t } = useLanguage();
  const [view, setView] = useState<'start' | 'preview' | 'editor' | 'games'>(
    'start',
  );
  const [bgg, setBgg] = useState<ReadonlyMap<string, BggGame>>(
    () => progress?.bgg ?? new Map(),
  );
  const [unmatched, setUnmatched] = useState<ReadonlyMap<string, string>>(
    () => progress?.unmatched ?? new Map(),
  );
  const close = () => onClose({ bgg, unmatched });
  // The start page's button to focus on returning from another view.
  const returnFrom = useRef<'preview' | 'editor' | 'games'>(undefined);
  const back = () => {
    returnFrom.current = view === 'start' ? undefined : view;
    setView('start');
  };
  // Escape and the backdrop go back from the preview and the editor, and
  // close the start page.
  const dialog = useModalDialog({
    onClose: view === 'start' ? close : back,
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
  const customizeButton = useRef<HTMLButtonElement>(null);
  const chooseButton = useRef<HTMLButtonElement>(null);
  const gameSearch = useRef<HTMLInputElement>(null);
  const gamesTitleId = useId();
  const noneChosenId = useId();
  const editorTitle = useRef<HTMLHeadingElement>(null);
  const editorTitleId = useId();
  // Cover settings are kept per collection; a shared link's only for now.
  const settingsKey = coverSettingsKey(collectionKey);
  const [cover, setCover] = useState(() => {
    const saved = settingsKey ? readCoverSettings(settingsKey) : {};
    return { settings: saved ?? {}, storageFailed: saved === undefined };
  });
  const updateCover = (settings: CoverSettings) =>
    setCover({
      settings,
      storageFailed: settingsKey
        ? !saveCoverSettings(settingsKey, settings)
        : false,
    });
  const titleId = useId();
  const descriptionId = useId();
  const previewTitleId = useId();
  const scopeTitleId = useId();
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
  // Every game of the open collection, or of the catalog; all are chosen
  // unless deselected.
  const allGames = useMemo(
    () => collectionGames ?? byRating(games),
    [collectionGames, games],
  );
  const [excluded, setExcluded] = useState(
    () => (settingsKey && readExcludedGames(settingsKey)) || [],
  );
  const updateExcluded = (next: string[]) => {
    setExcluded(next);
    if (settingsKey) saveExcludedGames(settingsKey, next);
  };
  const selected = useMemo(
    () => chosenGames(allGames, excluded),
    [allGames, excluded],
  );
  // Filters or a search narrow the catalog's view: it can be chosen at once.
  const viewIds = useMemo(() => {
    const all = new Set(allGames.map((game) => game.id));
    const ids = visibleGames.map((game) => game.id).filter((id) => all.has(id));
    return ids.length && ids.length < allGames.length ? ids : undefined;
  }, [allGames, visibleGames]);
  const imported = collection?.bggOnly !== undefined;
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
  // The back cover follows the game pages.
  const pageCount = firstGamePage + entries.length;
  const pending = selected.filter(
    (game) =>
      !imported &&
      needsBgg(game) &&
      !bgg.has(game.id) &&
      !unmatched.has(game.id),
  );
  const coverSlots = resolveCoverSlots(selected, cover.settings);
  // The finished covers are printed until the cover is changed, except
  // for imports from BGG.
  const staticShown = usesStaticCover(collection, cover.settings);
  const coverDefaults: CoverTexts = {
    title: t('coverTitle'),
    subtitle: t('coverSubtitle'),
    backTitle: t('coverBackTitle'),
    backBody: t('coverBackBody'),
    qrUrl: defaultCoverUrl,
    qrLabel: t('coverQrLabel'),
    nameLine: t(
      'coverNameLine',
      coverOwnerName(collection, t('ownerCollection')),
      String(new Date().getFullYear()),
    ),
  };
  const coverTexts: CoverTexts = {
    title: cover.settings.title ?? coverDefaults.title,
    subtitle: cover.settings.subtitle ?? coverDefaults.subtitle,
    backTitle: cover.settings.backTitle ?? coverDefaults.backTitle,
    backBody: cover.settings.backBody ?? coverDefaults.backBody,
    qrUrl: cover.settings.qrUrl ?? coverDefaults.qrUrl,
    qrLabel: cover.settings.qrLabel ?? coverDefaults.qrLabel,
    nameLine: cover.settings.nameLine ?? coverDefaults.nameLine,
  };
  // An address that is not valid yet gives way to the default.
  const chosenLink = parseCoverUrl(coverTexts.qrUrl);
  const coverLink = chosenLink ?? parseCoverUrl(defaultCoverUrl);
  const qrShown = cover.settings.qr !== false;
  const qrHref = qrShown ? coverLink?.href : undefined;
  const qrMatrix = useMemo(() => qrHref && makeQr(qrHref), [qrHref]);
  const coverQr = coverLink && qrMatrix && (
    <CoverQr qr={qrMatrix} url={coverLink} label={coverTexts.qrLabel} />
  );
  const frontCover = (
    <FrontCover
      slots={coverSlots.slots}
      title={coverTexts.title}
      subtitle={coverTexts.subtitle}
    />
  );
  const missingNotice =
    coverSlots.missing.length > 0 &&
    t(
      coverSlots.missing.length === 1 ? 'coverMissing' : 'coverMissingMany',
      new Intl.ListFormat(language).format(
        coverSlots.missing.map((index) => String(index + 1)),
      ),
    );
  const bggAvailable = badge !== null && !bggMissing;
  const busy = loading || printing;
  const numbers = new Intl.NumberFormat(language);

  useEffect(() => () => lookup.current?.abort(), []);

  useEffect(() => {
    if (view === 'preview') {
      dialog.ref.current?.scrollTo({ top: 0, behavior: 'instant' });
      previewTitle.current?.focus({ preventScroll: true });
    } else if (view === 'editor')
      editorTitle.current?.focus({ preventScroll: true });
    // The game picker focuses its search field itself.
    else if (view === 'games') return;
    else if (returnFrom.current === 'preview') previewButton.current?.focus();
    else if (returnFrom.current === 'games') chooseButton.current?.focus();
    else if (returnFrom.current === 'editor') customizeButton.current?.focus();
    else startTitle.current?.focus({ preventScroll: true });
  }, [view, dialog.ref]);

  // A modal dialog is in the top layer, outside the document's flow, where
  // the covers' named pages have no effect. While printing it stays open
  // as an ordinary dialog in the flow.
  useEffect(() => {
    const element = dialog.ref.current;
    if (!element) return;
    let focused: Element | null = null;
    let scrollTop = 0;
    const beforePrint = () => {
      if (!element.matches(':modal')) return;
      focused = document.activeElement;
      scrollTop = element.scrollTop;
      element.close();
      element.show();
    };
    const afterPrint = () => {
      if (!element.open || element.matches(':modal')) return;
      element.close();
      element.showModal();
      element.scrollTop = scrollTop;
      if (focused instanceof HTMLElement && focused.isConnected)
        focused.focus({ preventScroll: true });
    };
    window.addEventListener('beforeprint', beforePrint);
    window.addEventListener('afterprint', afterPrint);
    return () => {
      window.removeEventListener('beforeprint', beforePrint);
      window.removeEventListener('afterprint', afterPrint);
    };
  }, [dialog.ref]);

  // The pages are rendered for printing first; print once their images are in.
  useEffect(() => {
    if (!printing) return;
    let active = true;
    void (async () => {
      try {
        // Pages show the source text until a translation has loaded.
        await loadDescriptions(language);
        await imagesReady(content);
        if (active && content.current) window.print();
      } finally {
        if (active) setPrinting(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [printing, language]);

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
      aria-describedby={selected.length ? undefined : noneChosenId}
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
        view === 'preview'
          ? styles.catalog
          : view === 'editor'
            ? editorStyles.dialog
            : view === 'games'
              ? `${welcomeStyles.dialog} ${gamePickerStyles.dialog}`
              : welcomeStyles.dialog
      }`}
      aria-labelledby={
        view === 'preview'
          ? previewTitleId
          : view === 'editor'
            ? editorTitleId
            : view === 'games'
              ? gamesTitleId
              : titleId
      }
      aria-describedby={view === 'start' ? descriptionId : undefined}
    >
      {view === 'start' ? (
        <WelcomePanel
          className={styles.screenOnly}
          bannerClassName={styles.coverBanner}
          banner={
            <div className={styles.coverStart}>
              <div className={styles.coverThumbnail} aria-hidden="true" inert>
                {staticShown ? (
                  <img
                    src={staticCover.front.screen}
                    alt=""
                    width={800}
                    height={1131}
                  />
                ) : (
                  frontCover
                )}
              </div>
              <div className={styles.coverActions}>
                <button
                  ref={customizeButton}
                  type="button"
                  disabled={!selected.length}
                  onClick={() => setView('editor')}
                >
                  <Icon name="pencil" size={16} />
                  {t('coverCustomize')}
                </button>
                {missingNotice && <p>{missingNotice}</p>}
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
          <section className={styles.scope} aria-labelledby={scopeTitleId}>
            <h3 id={scopeTitleId}>{t('catalogScope')}</h3>
            <div className={styles.scopeRow}>
              <p>
                {t(
                  selected.length === 1
                    ? 'catalogChosenOne'
                    : 'catalogChosenMany',
                  numbers.format(selected.length),
                  numbers.format(allGames.length),
                )}
              </p>
              <button
                ref={chooseButton}
                type="button"
                disabled={busy}
                onClick={() => setView('games')}
              >
                {t('catalogChooseGames')}
              </button>
            </div>
          </section>
          {bggBox}
          <div className={`${welcomeStyles.actions} ${styles.startActions}`}>
            <button
              ref={previewButton}
              type="button"
              disabled={!selected.length}
              aria-describedby={selected.length ? undefined : noneChosenId}
              onClick={() => {
                setView('preview');
              }}
            >
              {t('catalogPreview')}
            </button>
            {printButton(welcomeStyles.primary)}
          </div>
          {!selected.length && (
            <p id={noneChosenId} className={styles.noneChosen}>
              {t('catalogNoneChosen')}
            </p>
          )}
        </WelcomePanel>
      ) : view === 'games' ? (
        <div className={`${styles.screenOnly} ${gamePickerStyles.root}`}>
          <CatalogGamePicker
            games={allGames}
            excluded={excluded}
            viewIds={viewIds}
            onChoose={(ids, chosen) =>
              updateExcluded(withGamesChosen(allGames, excluded, ids, chosen))
            }
            onChooseOnly={(ids) =>
              updateExcluded(withOnlyGamesChosen(allGames, ids))
            }
            titleId={gamesTitleId}
            searchRef={gameSearch}
            onDone={back}
          />
        </div>
      ) : view === 'editor' ? (
        <div className={`${styles.screenOnly} ${editorStyles.root}`}>
          <CoverEditor
            games={selected}
            settings={cover.settings}
            onChange={updateCover}
            slots={coverSlots}
            texts={coverTexts}
            defaults={coverDefaults}
            link={coverLink}
            qrCode={coverQr}
            qr={{
              shown: qrShown,
              invalid: !chosenLink,
              tooLong: qrShown && !!coverLink && qrMatrix === null,
              dense: !!qrMatrix && qrMatrix.size > denseQrSize,
            }}
            staticNote={staticShown ? t('coverStaticNote') : undefined}
            notice={
              cover.storageFailed
                ? { text: t('coverStorageFailed'), alert: true }
                : {
                    text: t(
                      settingsKey ? 'coverSavedHere' : 'coverSharedNotSaved',
                    ),
                    alert: false,
                  }
            }
            titleId={editorTitleId}
            titleRef={editorTitle}
            onBack={back}
          />
        </div>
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
          {staticShown ? <StaticCover side="front" /> : frontCover}
          <CatalogIndex entries={entries} firstGamePage={firstGamePage} />
          <CatalogStats entries={entries} />
          {entries.map((entry, index) => (
            <PrintCard
              key={entry.game.id}
              {...entry}
              page={firstGamePage + index}
            />
          ))}
          {staticShown ? (
            <StaticCover side="back" />
          ) : (
            <BackCover
              slots={coverSlots.slots}
              title={coverTexts.backTitle}
              body={coverTexts.backBody}
              link={coverLink}
              nameLine={coverTexts.nameLine}
              qr={coverQr}
            />
          )}
        </div>
      )}
    </dialog>,
    document.body,
  );
}
