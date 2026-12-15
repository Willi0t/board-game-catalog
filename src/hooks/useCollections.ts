import { useEffect, useState } from 'react';
import {
  parseFragment,
  readSaved,
  resolveCollection,
  storageKey,
  type Collection,
  type SavedCollection,
} from '../utils/collections';
import type { FetchOwnedGames } from '../utils/ownedGames';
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
  fetchOwned?: FetchOwnedGames,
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
  const current = shared ?? saved.find((item) => item.id === active);
  const collection = current ? resolveCollection(current, games) : null;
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
    warning,
    open,
    save,
  };
}
