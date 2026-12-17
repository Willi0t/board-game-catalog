/**
 * The print catalog's cover: where its hexagons are, which games fill them
 * by default, and the settings a person can save for each collection.
 */

/** Rows of 4, 3, 3 and 4 hexagons; the outer rows run off the page. */
export const coverRows = [4, 3, 3, 4] as const;
export const coverSlotCount = 14;
/** The front's bottom row, which the back cover repeats. */
export const bottomRowSlots = [10, 11, 12, 13] as const;

/** Sizes in millimetres on A4 (210 × 297 mm). Hexagons point up. */
export const hexWidth = 67.4;
export const hexHeight = (hexWidth * 2) / Math.sqrt(3);
const hexPitch = 70.2;
const rowPitch = (hexPitch * Math.sqrt(3)) / 2;
const rowCentres = [7.8, 7.8 + rowPitch, 289.2 - rowPitch, 289.2];

export interface CoverSlot {
  row: number;
  /** Centre, in millimetres from the page's top left corner. */
  x: number;
  y: number;
}

export const coverSlots: readonly CoverSlot[] = coverRows.flatMap(
  (count, row) =>
    Array.from({ length: count }, (_, index) => ({
      row,
      x: (count === 4 ? -0.3 : 34.8) + index * hexPitch,
      y: rowCentres[row],
    })),
);

/** For every slot, the slots whose hexagons touch it. */
const neighbours: readonly (readonly number[])[] = coverSlots.map((slot, i) =>
  coverSlots.flatMap((other, j) =>
    j !== i && Math.hypot(other.x - slot.x, other.y - slot.y) < hexPitch * 1.1
      ? [j]
      : [],
  ),
);

export function coverNeighbours(slot: number) {
  return neighbours[slot];
}

/**
 * The games for the 14 hexagons: the first 14 of the selection, in order.
 * A smaller selection is repeated, never with the same game in two
 * hexagons that touch (impossible with only one or two games).
 */
export function defaultCoverGames<T>(games: readonly T[]): T[] {
  const count = games.length;
  if (!count) return [];
  if (count >= coverSlotCount) return games.slice(0, coverSlotCount);
  const chosen: number[] = [];
  // Every slot first tries the game the plain repetition would give it.
  const place = (slot: number): boolean => {
    if (slot === coverSlotCount) return true;
    for (let offset = 0; offset < count; offset++) {
      const game = (slot + offset) % count;
      if (neighbours[slot].some((other) => chosen[other] === game)) continue;
      chosen[slot] = game;
      if (place(slot + 1)) return true;
    }
    chosen.length = slot;
    return false;
  };
  if (!place(0))
    return Array.from(
      { length: coverSlotCount },
      (_, slot) => games[slot % count],
    );
  return chosen.map((index) => games[index]);
}

export type CoverImageChoice = 'banner' | 'cover';

export interface CoverGame {
  id: string;
  hero?: string;
  cover?: string;
  heroFromCover?: boolean;
}

/** Whether a game has a banner of its own, apart from its cover. */
export function hasBanner(game: CoverGame) {
  return !!game.hero?.trim() && game.hero !== game.cover && !game.heroFromCover;
}

export interface ResolvedCoverSlot<T> {
  game: T;
  image: CoverImageChoice;
  /** Whether the slot uses a game or image someone chose. */
  custom: boolean;
}

/** The default game and image of every hexagon. */
export function defaultCoverSlots<T extends CoverGame>(
  games: readonly T[],
): ResolvedCoverSlot<T>[] {
  return defaultCoverGames(games).map((game) => ({
    game,
    image: hasBanner(game) ? 'banner' : 'cover',
    custom: false,
  }));
}

/** The name on the back cover's name line. */
export function coverOwnerName(
  collection: { name: string; bggOnly?: boolean; bggUser?: string } | null,
  ownerName: string,
) {
  if (!collection) return ownerName;
  if (collection.bggOnly !== undefined)
    return collection.bggUser?.trim() || collection.name;
  return collection.name;
}

/** A valid http(s) address, or `undefined`. */
export function parseCoverUrl(text: string) {
  try {
    const url = new URL(text.trim());
    return url.protocol === 'http:' || url.protocol === 'https:'
      ? url
      : undefined;
  } catch {
    return undefined;
  }
}

/** The address as printed under the link: host and path only. */
export function coverLinkText(url: URL) {
  const path = url.pathname === '/' ? '' : url.pathname.replace(/\/$/, '');
  return url.host + path;
}

/** Blank lines separate the paragraphs; single line breaks are kept. */
export function coverParagraphs(text: string) {
  return text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}
