import { englishTexts, type Translate } from '../i18n/translations';
import type {
  Game,
  GameSummary,
  GalleryImage,
  GameImageKind,
  GameGalleryEntry,
} from '../types/game';
import { resolvePlaceholderTheme } from '../constants/placeholderThemes';
import carouselStills from '../data/carousel-stills.json';

const stillBySource: Readonly<Record<string, string | undefined>> =
  carouselStills;

export function getGameImage(
  game: GameSummary,
  kind: GameImageKind,
  src?: string,
  title?: string,
  alt?: string,
  t: Translate = englishTexts.t,
): GalleryImage {
  const theme = resolvePlaceholderTheme(game);
  return {
    src: src?.trim() || undefined,
    alt,
    placeholderSrc:
      game.metadataStatus === 'bgg'
        ? "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='400'%3E%3Crect width='400' height='400' fill='%23eeeae6'/%3E%3C/svg%3E"
        : theme[kind],
    placeholderTint: theme.tint ?? game.tint,
    kind,
    gameId: game.id,
    gameTitle: game.title,
    title:
      title ??
      (kind === 'cover'
        ? t('cover')
        : kind === 'scene'
          ? t('gameSetup')
          : t('components')),
  };
}

export function getCoverImage(game: GameSummary, t?: Translate) {
  return getGameImage(game, 'cover', game.cover, undefined, game.coverAlt, t);
}

export function getHeroImage(game: Game, t?: Translate) {
  return getGameImage(game, 'scene', game.hero, undefined, game.heroAlt, t);
}

export function getGalleryImages(
  game: Game,
  t: Translate = englishTexts.t,
): GalleryImage[] {
  const sources = game.gallery?.filter((entry) =>
    (typeof entry === 'string' ? entry : entry.src).trim(),
  );
  if (!sources?.length)
    return (['scene', 'detail'] as const).map((kind) =>
      getGameImage(game, kind, undefined, undefined, undefined, t),
    );
  return sources.map((entry, index) => {
    const source: GameGalleryEntry =
      typeof entry === 'string' ? { src: entry } : entry;
    return {
      ...getGameImage(
        game,
        index === 0 ? 'scene' : 'detail',
        source.src,
        source.title || t('numberedImage', index + 1),
        source.alt,
        t,
      ),
      previewSrc: source.previewSrc,
      videoSrc: source.videoSrc,
    };
  });
}

export function getDetailGalleryImages(game: Game, t?: Translate) {
  const images = getGalleryImages(game, t);
  const cover = getCoverImage(game, t);
  if (!cover.src) return [cover, ...images];

  const coverSources = new Set([
    cover.src,
    ...(game.coverVariants ?? []).map(({ src }) => src),
  ]);
  return [
    cover,
    ...images.filter(
      (image) => image.videoSrc || !image.src || !coverSources.has(image.src),
    ),
  ];
}

export function getGalleryPreview(image: GalleryImage): GalleryImage {
  return image.previewSrc ? { ...image, src: image.previewSrc } : image;
}

export function getCarouselStill(image: GalleryImage): GalleryImage {
  const still =
    (image.videoSrc && stillBySource[image.videoSrc]) ??
    (image.src && stillBySource[image.src]) ??
    image.previewSrc ??
    image.src;
  return still === image.src ? image : { ...image, src: still };
}
