import { useEffect, useState } from 'react';

/**
 * The BGG badge URL; null when the site has no BGG connection, undefined
 * while loading or when the route could not be reached.
 */
export type BggBadgeState = string | null | undefined;

let request: Promise<BggBadgeState> | undefined;

function loadBadge() {
  request ??= fetch('/api/catalog-bgg?badge=1')
    .then(async (response) => (response.ok ? response.json() : undefined))
    .then((data: unknown): BggBadgeState => {
      if (!data || typeof data !== 'object' || !('badge' in data))
        return undefined;
      if (data.badge === null) return null;
      return typeof data.badge === 'string' && data.badge.startsWith('https://')
        ? data.badge
        : undefined;
    })
    .catch(() => undefined)
    .then((badge) => {
      // Try again next time when the route could not be reached.
      if (badge === undefined) request = undefined;
      return badge;
    });
  return request;
}

/** Shared by every BGG badge, so the route is asked once per page. */
export default function useBggBadge(): BggBadgeState {
  const [badge, setBadge] = useState<BggBadgeState>();
  useEffect(() => {
    let active = true;
    void loadBadge().then((value) => {
      if (active) setBadge(value);
    });
    return () => {
      active = false;
    };
  }, []);
  return badge;
}
