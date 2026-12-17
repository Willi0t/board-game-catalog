import { useEffect, useRef, useState } from 'react';
import { preload } from 'react-dom';
import {
  parseFragment,
  readSaved,
  resolveCollection,
  storageKey,
  type Collection,
  type SavedCollection,
} from '../utils/collections';
import { fetchDetails, fetchShared, ImportError } from '../utils/fetchOwned';
import { fetchCoverThemes } from '../utils/coverThemes';
import { createLoadRunner, type LoadStep } from '../utils/bggLoading';
import {
  needsCoverTheme,
  prepareOwnedCollection,
  withCoverThemes,
  type FetchOwnedGames,
  type OwnedGame,
} from '../utils/ownedGames';
import type { Message, Notice } from '../i18n/translations';
import loadGameDetails from '../data/loadGameDetails';
import type { Game, GameSummary } from '../types/game';

/** A BGG collection on its way into the catalog. */
export type CollectionLoad = {
  kind: 'import' | 'shared';
  name: string;
  step: LoadStep;
  error?: Notice;
  /** Every game is in; the loading view fades out. */
  leaving?: boolean;
};

export const loadingAnimation = '/images/ui/loading.webp';
export const loadingStill = '/images/ui/loading-still.webp';
const fadeMs = 300;

function reducedMotion() {
  return (
    typeof matchMedia === 'function' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Asks for the loading picture only once a load starts. */
function preloadLoadingPicture() {
  preload(reducedMotion() ? loadingStill : loadingAnimation, { as: 'image' });
}

function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}

function failure(error: unknown, fallback: Message): Notice {
  return error instanceof ImportError ? error.notice : [[fallback]];
}

/**
 * Colours for saved imported games, from the colour request alone. Imports
 * saved before thumbnails were kept fetch their details once to learn them.
 */
async function coverDetails(
  games: (Game & { bggId: number })[],
  signal: AbortSignal,
): Promise<OwnedGame[]> {
  const missing = games.filter((game) => !game.coverThumbnail);
  const thumbnails = new Map(
    missing.length
      ? await fetchDetails(
          missing.map((game) => game.bggId),
          signal,
        ).then(({ games: details }) =>
          details.map((game) => [game.bggId, game.thumbnail]),
        )
      : [],
  );
  const owned = games.map((game) => ({
    bggId: game.bggId,
    title: game.title,
    cover: game.cover,
    thumbnail: game.coverThumbnail ?? thumbnails.get(game.bggId),
  }));
  const themes = await fetchCoverThemes(owned, signal);
  return owned.map((game) => {
    const coverTheme = themes.get(game.bggId);
    return coverTheme === undefined ? game : { ...game, coverTheme };
  });
}

function initial() {
  let saved: SavedCollection[] = [];
  let active = '';
  let warning: Notice | undefined;
  try {
    saved = readSaved();
    active = sessionStorage.getItem(storageKey) ?? '';
  } catch {
    warning = [['collectionReadFailed']];
  }
  // Cancelling a shared link returns to the collection that was open.
  const previous = active;
  const shared = parseFragment(location.hash);
  if (location.hash.startsWith('#samling')) {
    active = '';
    if (!shared) warning = [['collectionLinkInvalid']];
  }
  return {
    saved,
    active,
    previous,
    shared,
    warning,
    importedCount: undefined as number | undefined,
    /** Games that just finished loading, announced once. */
    loadedCount: undefined as number | undefined,
    load: undefined as CollectionLoad | undefined,
  };
}

/** Shared links to BGG games load their details before they can be shown. */
function sharedBggIds(shared: Collection | null) {
  if (!shared || shared.bggOnly === undefined || shared.importedGames)
    return [];
  return shared.gameIds
    .filter((id) => /^bgg-[1-9]\d{0,9}$/.test(id))
    .map((id) => Number(id.slice(4)));
}

export default function useCollections(
  games: GameSummary[],
  fetchOwned: FetchOwnedGames,
) {
  const [state, setState] = useState(initial);
  const [revision, refresh] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [runner] = useState(createLoadRunner);
  const importArgs = useRef({ username: '', bggOnly: false });
  useEffect(() => {
    function navigate() {
      runner.stop();
      setState(initial());
      refresh((n) => n + 1);
    }
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, [runner]);
  const { saved, active, shared, warning } = state;

  function stepper(kind: CollectionLoad['kind'], name: string) {
    return (step: LoadStep) =>
      setState((prev) => ({
        ...prev,
        load: { kind, name, ...prev.load, step },
      }));
  }
  async function leave(signal: AbortSignal) {
    setState((prev) =>
      prev.load ? { ...prev, load: { ...prev.load, leaving: true } } : prev,
    );
    if (!reducedMotion()) await pause(fadeMs, signal);
  }
  function fail(error: unknown, fallback: Message, signal: AbortSignal) {
    if (signal.aborted) return;
    setState((prev) =>
      prev.load
        ? {
            ...prev,
            load: {
              ...prev.load,
              leaving: false,
              error: failure(error, fallback),
            },
          }
        : prev,
    );
  }

  const sharedIds = sharedBggIds(shared);
  const sharedPending = sharedIds.length > 0;
  useEffect(() => {
    if (!shared || !sharedPending) return;
    const ids = sharedBggIds(shared);
    preloadLoadingPicture();
    const task = runner.start(
      async (signal, report) => {
        const [result, { withAllDetails }] = await Promise.all([
          fetchShared(ids, signal, report),
          loadGameDetails(),
        ]);
        const { collection } = prepareOwnedCollection(
          shared.name,
          result.games,
          withAllDetails(games),
          shared.bggOnly,
        );
        await leave(signal);
        return collection;
      },
      stepper('shared', shared.name),
    );
    task.result
      .then((collection) => {
        if (task.signal.aborted) return;
        const missing = shared.gameIds.length - collection.gameIds.length;
        setState((prev) =>
          prev.shared === shared
            ? {
                ...prev,
                shared: collection,
                load: undefined,
                loadedCount: collection.gameIds.length,
                warning: missing ? [['sharedBggMissing', missing]] : undefined,
              }
            : prev,
        );
      })
      .catch((error) => fail(error, 'sharedOpenFailed', task.signal));
    return task.stop;
    // A new attempt starts the same link again.
  }, [shared, sharedPending, games, attempt, runner]);

  // Imports saved before cover colours existed get them once, quietly, the
  // next time they are opened. Covers that fail keep the default colours.
  const savedCurrent = shared
    ? undefined
    : saved.find((item) => item.id === active);
  const coverThemesTried = useRef(new Set<string>());
  useEffect(() => {
    const imported = savedCurrent?.importedGames;
    const tried = coverThemesTried.current;
    if (!savedCurrent || !imported || tried.has(active)) return;
    const pending = imported.filter(
      (game): game is typeof game & { bggId: number } =>
        needsCoverTheme(game) && !!game.bggId,
    );
    if (!pending.length) return;
    tried.add(active);
    let done = false;
    const controller = new AbortController();
    coverDetails(pending, controller.signal)
      .then((details) => {
        if (controller.signal.aborted) return;
        done = true;
        const items = readSaved().map((item) =>
          item.id === savedCurrent.id && item.importedGames
            ? {
                ...item,
                importedGames: withCoverThemes(
                  item.importedGames,
                  details,
                  savedCurrent.bggOnly ? games : [],
                ),
              }
            : item,
        );
        localStorage.setItem(storageKey, JSON.stringify(items));
        setState((prev) =>
          prev.active === savedCurrent.id && !prev.shared
            ? { ...prev, saved: items }
            : prev,
        );
      })
      .catch(() => {
        // Tried again the next time the collection is opened.
        done = true;
      });
    return () => {
      controller.abort();
      // Interrupted: try again when the effect runs next.
      if (!done) tried.delete(active);
    };
  }, [active, savedCurrent, games]);
  const current = shared ?? savedCurrent;
  const collection = current ? resolveCollection(current, games) : null;
  // Before its first report a shared link is about to fetch details.
  const load =
    state.load ??
    (shared && sharedPending
      ? {
          kind: 'shared' as const,
          name: shared.name,
          step: { phase: 'details' as const },
        }
      : undefined);

  function runImport() {
    const { username, bggOnly } = importArgs.current;
    const task = runner.start(
      async (signal, report) => {
        const [{ games: owned }, { withAllDetails }] = await Promise.all([
          fetchOwned(username, signal, report),
          loadGameDetails(),
        ]);
        const result = prepareOwnedCollection(
          username,
          owned,
          withAllDetails(games),
          bggOnly,
        );
        if (!result.games.length) throw new ImportError('bggCollectionEmpty');
        await leave(signal);
        return result;
      },
      stepper('import', username),
    );
    task.result
      .then((result) => {
        if (task.signal.aborted) return;
        try {
          save(
            { ...result.collection, bggUser: username },
            undefined,
            result.games.length,
          );
        } catch (error) {
          fail(error, 'saveCollectionFailed', task.signal);
        }
      })
      .catch((error) => fail(error, 'importCollectionFailed', task.signal));
  }
  /** Imports a BGG user's games; the catalog shows the load meanwhile. */
  function startImport(username: string, bggOnly: boolean) {
    importArgs.current = { username, bggOnly };
    preloadLoadingPicture();
    setState((prev) => ({
      ...prev,
      loadedCount: undefined,
      importedCount: undefined,
      load: { kind: 'import', name: username, step: { phase: 'collection' } },
    }));
    runImport();
  }
  function retryLoad() {
    if (!load) return;
    if (load.kind === 'import') {
      setState((prev) => ({
        ...prev,
        load: {
          kind: 'import',
          name: load.name,
          step: { phase: 'collection' },
        },
      }));
      runImport();
    } else {
      setState((prev) => ({ ...prev, load: undefined }));
      setAttempt((n) => n + 1);
    }
  }
  /** Stops the load and returns to the collection that was open before. */
  function cancelLoad() {
    runner.stop();
    if (load?.kind === 'shared') open(state.previous);
    else setState((prev) => ({ ...prev, load: undefined }));
  }
  function open(id: string, items = saved, importedCount?: number) {
    // Changing collection stops a load that is still running.
    runner.stop();
    if (location.hash.startsWith('#samling'))
      history.replaceState(null, '', location.pathname + location.search);
    let message: Notice | undefined;
    try {
      sessionStorage.setItem(storageKey, id);
    } catch {
      message = [['collectionSelectionFailed']];
    }
    refresh((n) => n + 1);
    setState({
      saved: items,
      active: id,
      previous: id,
      shared: null,
      warning: message,
      importedCount,
      loadedCount: importedCount,
      load: undefined,
    });
  }
  function save(data: Collection, id?: string, importedCount?: number) {
    const item = {
      ...data,
      id: id ?? crypto.getRandomValues(new Uint32Array(4)).join('-'),
    };
    const items = readSaved().filter((entry) => entry.id !== item.id);
    items.push(item);
    localStorage.setItem(storageKey, JSON.stringify(items));
    open(item.id, items, importedCount);
  }
  return {
    saved,
    revision,
    active: shared ? 'shared' : current ? active : '',
    shared: !!shared,
    collection,
    load,
    loadedCount: state.loadedCount,
    startImport,
    retryLoad,
    cancelLoad,
    warning,
    importedCount: state.importedCount,
    open,
    save,
  };
}
