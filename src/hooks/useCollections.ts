import { useEffect, useRef, useState } from 'react';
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
import {
  needsCoverTheme,
  prepareOwnedCollection,
  withCoverThemes,
  type FetchOwnedGames,
  type OwnedGame,
} from '../utils/ownedGames';
import type { Notice } from '../i18n/translations';
import type { BggProgress } from '../utils/bggProgress';
import loadGameDetails from '../data/loadGameDetails';
import type { Game, GameSummary } from '../types/game';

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
  const shared = parseFragment(location.hash);
  if (location.hash.startsWith('#samling')) {
    active = '';
    if (!shared) warning = [['collectionLinkInvalid']];
  }
  return {
    saved,
    active,
    shared,
    warning,
    importedCount: undefined as number | undefined,
    sharedFailed: false,
    sharedProgress: undefined as BggProgress | undefined,
  };
}
export default function useCollections(
  games: GameSummary[],
  fetchOwned: FetchOwnedGames,
) {
  const [state, setState] = useState(initial);
  const [revision, refresh] = useState(0);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    function navigate() {
      setState(initial());
      refresh((n) => n + 1);
    }
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);
  const { saved, active, shared, warning } = state;
  useEffect(() => {
    if (!shared || shared.bggOnly === undefined || shared.importedGames) return;
    const ids = shared.gameIds
      .filter((id) => /^bgg-[1-9]\d{0,9}$/.test(id))
      .map((id) => Number(id.slice(4)));
    if (!ids.length) return;
    const controller = new AbortController();
    const report = (progress: BggProgress) => {
      if (!controller.signal.aborted)
        setState((prev) =>
          prev.shared === shared ? { ...prev, sharedProgress: progress } : prev,
        );
    };
    Promise.all([
      fetchShared(ids, controller.signal, report),
      loadGameDetails(),
    ])
      .then(([result, { withAllDetails }]) => {
        if (controller.signal.aborted) return;
        const { collection } = prepareOwnedCollection(
          shared.name,
          result.games,
          withAllDetails(games),
          shared.bggOnly,
        );
        const missing = shared.gameIds.length - collection.gameIds.length;
        setState((prev) =>
          prev.shared === shared
            ? {
                ...prev,
                shared: collection,
                sharedProgress: undefined,
                warning: missing ? [['sharedBggMissing', missing]] : undefined,
              }
            : prev,
        );
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setState((prev) =>
            prev.shared === shared
              ? {
                  ...prev,
                  sharedFailed: true,
                  sharedProgress: undefined,
                  warning:
                    error instanceof ImportError
                      ? error.notice
                      : [['sharedOpenFailed']],
                }
              : prev,
          );
      });
    return () => controller.abort();
  }, [shared, games, attempt]);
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
  const bggIds =
    shared?.bggOnly !== undefined && !shared.importedGames
      ? shared.gameIds.filter((id) => /^bgg-[1-9]\d{0,9}$/.test(id)).length
      : 0;
  const loadingShared = !state.sharedFailed && bggIds > 0;
  const failedShared = state.sharedFailed && bggIds > 0;
  // Before the first report the first group is about to be fetched.
  const sharedProgress: BggProgress | undefined = loadingShared
    ? (state.sharedProgress ?? {
        step: {
          phase: 'details',
          done: 0,
          total: bggIds,
          first: 1,
          last: Math.min(20, bggIds),
        },
        percent: 0,
      })
    : undefined;
  function retryShared() {
    setState((prev) => ({
      ...prev,
      sharedFailed: false,
      sharedProgress: undefined,
      warning: undefined,
    }));
    setAttempt((n) => n + 1);
  }
  function open(id: string, items = saved, importedCount?: number) {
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
      shared: null,
      warning: message,
      importedCount,
      sharedFailed: false,
      sharedProgress: undefined,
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
    fetchOwned,
    revision,
    active: shared ? 'shared' : current ? active : '',
    shared: !!shared,
    collection,
    loadingShared,
    failedShared,
    sharedProgress,
    retryShared,
    warning,
    importedCount: state.importedCount,
    open,
    save,
  };
}
