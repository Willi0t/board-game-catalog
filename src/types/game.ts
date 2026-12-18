export type InteractionScore = 0 | 1 | 2 | 3 | 4 | 5;

export interface Game {
  id: string;
  title: string;
  edition: string;
  category: string;
  accent: string;
  tint: string;
  cardTint?: string;
  description: string;
  descriptionLanguage?: string;
  longDescription?: string;
  minimumAge?: number;
  expansions?: string[];
  playersMin: number | null;
  playersMax: number | null;
  /** BGG playingtime: the typical play time in minutes. */
  minutes: number | null;
  minMinutes: number | null;
  maxMinutes: number | null;
  weight: number | null;
  bggId?: number;
  /**
   * Set when the game's facts were checked against BGG. fields lists the
   * values scripts/bgg-fill.mjs filled in from BGG because the catalog export
   * left them empty; scripts/import-catalog.mjs keeps those values until the
   * export gives one of its own.
   */
  bggMetadata?: boolean | { fields: BggFillField[] };
  publishedYear?: number | null;
  publishers?: string[];
  designers?: string[];
  artists?: string[];
  themes?: string[];
  bggRating?: number | null;
  bestWith: string | null;
  playerInteraction: InteractionScore | null;
  mechanics: string[];
  gameTypes: string[];
  upcoming?: boolean;
  descriptionStatus?: 'draft' | 'missing' | 'complete';
  catalogMetadata?: {
    sourceRow: number;
    sourceTitle: string;
    importedAt: string;
    preliminary: boolean;
    editionMatch: string;
  };
  metadataStatus: string;
  placeholderTheme?: string;
  cover?: string;
  coverAlt?: string;
  coverVariants?: CoverVariant[];
  hero?: string;
  heroAlt?: string;
  /**
   * BGG mechanics of an imported game with no catalog mechanic. They appear in
   * the game's details, never as filter tags.
   */
  otherMechanics?: string[];
  /** Set for imported games whose banner is the cover, because BGG has no banner. */
  heroFromCover?: boolean;
  /**
   * For games that show a BGG cover: the cover whose colours accent and tint
   * are. Set also when the cover gave no colours and the defaults were kept,
   * so that each cover is only analysed once.
   */
  coverThemeSource?: string;
  /** The BGG thumbnail of an imported cover, analysed for its colours. */
  coverThumbnail?: string;
  bannerVideo?: { youtubeId: string };
  bannerLogo?: { src: string; alt: string };
  gallery?: (string | GameGalleryEntry)[];
}

/** Facts scripts/bgg-fill.mjs may fill from BGG when the catalog lacks them. */
export const bggFillFields = [
  'playersMin',
  'playersMax',
  'bestWith',
  'minutes',
  'minMinutes',
  'maxMinutes',
  'weight',
  'bggRating',
  'publishedYear',
  'designers',
  'artists',
  'publishers',
  'themes',
] as const;
export type BggFillField = (typeof bggFillFields)[number];

/** Fields that only the detail views and the print catalog need. */
export const gameDetailFields = [
  'description',
  'publishers',
  'designers',
  'artists',
  'themes',
  'gallery',
  'heroAlt',
] as const;
export type GameDetailField = (typeof gameDetailFields)[number];
/** The catalog card, filter and search data, loaded at startup. */
export type GameSummary = Omit<Game, GameDetailField | 'longDescription'> &
  Partial<Pick<Game, 'longDescription'>>;

export interface CoverVariant {
  src: string;
  width: number;
}

export interface GameGalleryEntry {
  src: string;
  previewSrc?: string;
  videoSrc?: string;
  title?: string;
  alt?: string;
}

export type GameImageKind = 'cover' | 'scene' | 'detail';

export interface GalleryImage {
  src?: string;
  previewSrc?: string;
  videoSrc?: string;
  placeholderSrc: string;
  placeholderTint?: string;
  alt?: string;
  kind: GameImageKind;
  gameId: string;
  gameTitle: string;
  title: string;
}

export type DetailTab = 'about' | 'images';
