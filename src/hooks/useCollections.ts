import { useEffect, useState } from 'react';
import {
  parseFragment,
  readSaved,
  resolveCollection,
  storageKey,
  type Collection,
  type SavedCollection,
} from '../utils/collections';
import { fetchDetails, ImportError } from '../utils/fetchOwned';
import {
  prepareOwnedCollection,
  type FetchOwnedGames,
} from '../utils/ownedGames';
import type { Game } from '../types/game';

function initial() {
  let saved: SavedCollection[] = [];
  let active = '';
  let warning = '';
  try {
    saved = readSaved();
    active = sessionStorage.getItem(storageKey) ?? '';
  } catch {
    warning = 'Kunde inte läsa sparade samlingar i webbläsaren.';
  }
  const shared = parseFragment(location.hash);
  if (location.hash.startsWith('#samling')) {
    active = '';
    if (!shared) warning = 'Länken till samlingen är trasig. Be om en ny länk.';
  }
  return { saved, active, shared, warning };
}
export default function useCollections(
  games: Game[],
  fetchOwned: FetchOwnedGames,
) {
  const [state, setState] = useState(initial);
  const [revision, refresh] = useState(0);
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
    const status = (warning: string) => {
      if (!controller.signal.aborted)
        setState((prev) =>
          prev.shared === shared ? { ...prev, warning } : prev,
        );
    };
    fetchDetails(ids, controller.signal, status)
      .then((result) => {
        if (controller.signal.aborted) return;
        const { collection } = prepareOwnedCollection(
          shared.name,
          result.games,
          games,
          shared.bggOnly,
        );
        const missing = shared.gameIds.length - collection.gameIds.length;
        setState((prev) =>
          prev.shared === shared
            ? {
                ...prev,
                shared: { ...collection, badge: result.badge },
                warning: missing
                  ? `${missing} spel kunde inte hämtas från BGG.`
                  : '',
              }
            : prev,
        );
      })
      .catch((error) =>
        status(
          error instanceof ImportError
            ? error.message
            : 'Kunde inte öppna den delade samlingen.',
        ),
      );
    return () => controller.abort();
  }, [shared, games]);
  const current = shared ?? saved.find((item) => item.id === active);
  const collection = current ? resolveCollection(current, games) : null;
  const loadingShared =
    shared?.bggOnly !== undefined &&
    !shared.importedGames &&
    shared.gameIds.some((id) => /^bgg-[1-9]\d{0,9}$/.test(id));
  function open(id: string, items = saved) {
    if (location.hash.startsWith('#samling'))
      history.replaceState(null, '', location.pathname + location.search);
    let message = '';
    try {
      sessionStorage.setItem(storageKey, id);
    } catch {
      message = 'Ditt samlingsval kan inte sparas i den här fliken.';
    }
    refresh((n) => n + 1);
    setState({ saved: items, active: id, shared: null, warning: message });
  }
  function save(data: Collection, id?: string) {
    const item = {
      ...data,
      id: id ?? crypto.getRandomValues(new Uint32Array(4)).join('-'),
    };
    const items = readSaved().filter((entry) => entry.id !== item.id);
    items.push(item);
    localStorage.setItem(storageKey, JSON.stringify(items));
    open(item.id, items);
  }
  return {
    saved,
    fetchOwned,
    revision,
    active: shared ? 'shared' : current ? active : '',
    shared: !!shared,
    collection,
    loadingShared,
    warning,
    open,
    save,
  };
}
