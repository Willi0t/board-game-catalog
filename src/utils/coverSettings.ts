/**
 * What a person changed on the print catalog's cover, saved per collection
 * in this browser.
 */
import {
  coverSlotCount,
  defaultCoverSlots,
  hasBanner,
  type CoverGame,
  type CoverImageChoice,
  type ResolvedCoverSlot,
} from './printCover';

export interface CoverSlotSetting {
  gameId?: string;
  image?: CoverImageChoice;
}

/**
 * Fields that are left out use the defaults, which follow the language and
 * the selection.
 */
export interface CoverSettings {
  title?: string;
  subtitle?: string;
  slots?: (CoverSlotSetting | null)[];
  backTitle?: string;
  backBody?: string;
  /** Whether the back shows the QR code. */
  qr?: boolean;
  /** The address of the back's link and QR code. */
  qrUrl?: string;
  qrLabel?: string;
  nameLine?: string;
}

export const coverTextFields = [
  'title',
  'subtitle',
  'backTitle',
  'backBody',
  'qrUrl',
  'qrLabel',
  'nameLine',
] as const;
export type CoverTextField = (typeof coverTextFields)[number];

export const coverStorageKey = 'spelhyllan.cover.v1';

/** Where the back's link and QR code go unless another address is chosen. */
export const defaultCoverUrl = 'https://boardgame-catalog.netlify.app';

const staticCoverFolder = '/images/ui/catalog-cover/';

/**
 * The finished covers of the owner's catalog: full A4 at 300 dpi for
 * printing, and small versions for the screen.
 */
export const staticCover = {
  front: {
    print: `${staticCoverFolder}catalog-cover-front.jpg`,
    screen: `${staticCoverFolder}catalog-cover-front-preview.webp`,
  },
  back: {
    print: `${staticCoverFolder}catalog-cover-back.jpg`,
    screen: `${staticCoverFolder}catalog-cover-back-preview.webp`,
  },
} as const;
const maxText = 2000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function parseSlot(value: unknown): CoverSlotSetting | null {
  if (!isRecord(value)) return null;
  const slot: CoverSlotSetting = {};
  if (typeof value.gameId === 'string' && value.gameId)
    slot.gameId = value.gameId;
  if (value.image === 'banner' || value.image === 'cover')
    slot.image = value.image;
  return slot.gameId || slot.image ? slot : null;
}

/** Keeps only the fields that have the right shape. */
export function parseCoverSettings(value: unknown): CoverSettings {
  if (!isRecord(value)) return {};
  const settings: CoverSettings = {};
  for (const field of coverTextFields) {
    const text = value[field];
    if (typeof text === 'string') settings[field] = text.slice(0, maxText);
  }
  if (typeof value.qr === 'boolean') settings.qr = value.qr;
  if (Array.isArray(value.slots)) {
    const slots = value.slots.slice(0, coverSlotCount).map(parseSlot);
    if (slots.some(Boolean)) settings.slots = slots;
  }
  return settings;
}

/**
 * The key a collection's settings are saved under: `default` for the
 * owner's catalog, the id of a saved collection, or `null` for a shared
 * link, whose settings are not kept.
 */
export function coverSettingsKey(activeCollection: string) {
  if (activeCollection === 'shared') return null;
  return activeCollection || 'default';
}

/** Whether anything was changed in the editor; defaults are not saved. */
export function isCoverCustomized(settings: CoverSettings) {
  return Object.keys(settings).length > 0;
}

/**
 * The finished covers are printed until the cover is customised, except
 * for collections imported from BGG, which have other games and get the
 * generated cover. `collection` is `null` for the owner's catalog; an
 * import has `bggOnly`, also when it is opened from a share link.
 */
export function usesStaticCover(
  collection: { bggOnly?: boolean } | null,
  settings: CoverSettings,
) {
  return collection?.bggOnly === undefined && !isCoverCustomized(settings);
}

function readAll(): Record<string, unknown> {
  const stored: unknown = JSON.parse(
    localStorage.getItem(coverStorageKey) ?? '{}',
  );
  return isRecord(stored) ? stored : {};
}

/** The saved settings, or `undefined` when they could not be read. */
export function readCoverSettings(key: string): CoverSettings | undefined {
  try {
    return parseCoverSettings(readAll()[key]);
  } catch {
    return undefined;
  }
}

/** Saves, or forgets when nothing differs from the defaults. */
export function saveCoverSettings(key: string, settings: CoverSettings) {
  try {
    const all = readAll();
    if (Object.keys(settings).length) all[key] = settings;
    else delete all[key];
    localStorage.setItem(coverStorageKey, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

/** Shows or hides the QR code; it is shown by default. */
export function withCoverQr(settings: CoverSettings, shown: boolean) {
  const next = { ...settings };
  if (shown) delete next.qr;
  else next.qr = false;
  return next;
}

/** Sets a text, leaving it out when it is the default. */
export function withCoverText(
  settings: CoverSettings,
  field: CoverTextField,
  value: string,
  defaultValue: string,
): CoverSettings {
  const next = { ...settings };
  if (value === defaultValue) delete next[field];
  else next[field] = value.slice(0, maxText);
  return next;
}

/** Sets one slot's choice, or with `null` returns it to the default. */
export function withCoverSlot(
  settings: CoverSettings,
  slot: number,
  value: CoverSlotSetting | null,
): CoverSettings {
  const slots = Array.from(
    { length: coverSlotCount },
    (_, index) => settings.slots?.[index] ?? null,
  );
  slots[slot] = value && (value.gameId || value.image) ? value : null;
  // Empty slots at the end need not be kept.
  while (slots.length && slots.at(-1) === null) slots.pop();
  const next = { ...settings };
  if (slots.length) next.slots = slots;
  else delete next.slots;
  return next;
}

export interface CoverSlots<T> {
  slots: ResolvedCoverSlot<T>[];
  /** Slots whose chosen game is not in the selection, so use the default. */
  missing: number[];
}

/** The game and image of every hexagon, with the choices applied. */
export function resolveCoverSlots<T extends CoverGame>(
  games: readonly T[],
  settings: CoverSettings,
): CoverSlots<T> {
  const byId = new Map(games.map((game) => [game.id, game]));
  const missing: number[] = [];
  const slots = defaultCoverSlots(games).map((fallback, index) => {
    const setting = settings.slots?.[index];
    let game = fallback.game;
    if (setting?.gameId) {
      const chosen = byId.get(setting.gameId);
      if (chosen) game = chosen;
      else missing.push(index);
    }
    const banner = hasBanner(game);
    return {
      game,
      image: banner && setting?.image !== 'cover' ? 'banner' : 'cover',
      custom: game !== fallback.game || (banner && setting?.image === 'cover'),
    } satisfies ResolvedCoverSlot<T>;
  });
  return { slots, missing };
}
