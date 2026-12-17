import { createContext, useContext } from 'react';

/**
 * True while a collection imported from BGG is active. A BGG collection lists
 * games its owner has, so availability (owned or upcoming) is not shown.
 */
export const OwnedCollectionContext = createContext(false);

export default function useOwnedCollection() {
  return useContext(OwnedCollectionContext);
}

/** Whether the owned/upcoming badge appears for a game. */
export function useShowsStatus(game: { upcoming?: boolean }) {
  return !useOwnedCollection() && game.upcoming !== undefined;
}
