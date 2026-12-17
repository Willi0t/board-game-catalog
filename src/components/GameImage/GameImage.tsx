import { useLanguage } from '../../i18n/LanguageContext';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import type { GalleryImage } from '../../types/game';
import styles from './GameImage.module.css';
import { ImageSkeleton } from '../ImageSkeleton/ImageSkeleton';
import { layoutCoverTitle } from '../../utils/coverTitle';
import { getBannerCrop, getBannerMask } from '../../utils/bannerMask';
import { bannerImageAspect } from '../../constants/banner';

interface GameImageProps {
  image: GalleryImage;
  className?: string;
  loading?: 'lazy' | 'eager';
  deferred?: boolean;
  fetchPriority?: 'high' | 'low' | 'auto';
  srcSet?: string;
  sizes?: string;
  blurredBackdrop?: boolean;
  /** Crop a cover to the catalog's banner ratio, then show it like any banner. */
  cropToBanner?: boolean;
  bannerControls?: ReactNode;
  placeholderLabel?: string;
  label?: string;
  labelClassName?: string;
  onReady?: () => void;
  onUnavailable?: () => void;
}

function ResolvedGameImage({
  image,
  className = '',
  loading,
  deferred = false,
  fetchPriority,
  srcSet,
  sizes,
  blurredBackdrop = false,
  cropToBanner = false,
  bannerControls,
  placeholderLabel,
  label,
  labelClassName = '',
  onReady,
  onUnavailable,
}: GameImageProps) {
  const { t } = useLanguage();
  const [stage, setStage] = useState<'image' | 'placeholder' | 'unavailable'>(
    image.src && image.src !== image.placeholderSrc ? 'image' : 'placeholder',
  );
  const [useOriginal, setUseOriginal] = useState(false);
  const isPlaceholder = stage !== 'image';
  const cropsCover = blurredBackdrop && cropToBanner && !isPlaceholder;
  const responsiveSources = !isPlaceholder && !useOriginal ? srcSet : undefined;
  const visualRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const readyImageRef = useRef<HTMLImageElement>(null);
  const sourceKey = stage === 'image' && useOriginal ? 'original' : stage;
  const [readySource, setReadySource] = useState<string>();
  const ready = readySource === sourceKey;
  const [mask, setMask] = useState<string>();
  const [cropSize, setCropSize] = useState<{ width: number; height: number }>();
  const updateMask = useCallback(() => {
    const visual = visualRef.current;
    const img = imageRef.current;
    if (!blurredBackdrop || stage !== 'image' || !visual || !img) return;
    if (cropToBanner) {
      const crop = getBannerCrop(
        visual.clientWidth,
        visual.clientHeight,
        bannerImageAspect,
      );
      setCropSize(crop && { width: crop.width, height: crop.height });
      setMask(crop?.mask);
      return;
    }
    setMask(
      getBannerMask(
        visual.clientWidth,
        visual.clientHeight,
        img.naturalWidth,
        img.naturalHeight,
      ),
    );
  }, [blurredBackdrop, cropToBanner, stage]);
  const markReady = useCallback(
    (img: HTMLImageElement) => {
      if (img !== imageRef.current || !img.naturalWidth) return;
      if (readyImageRef.current === img) return;
      readyImageRef.current = img;
      updateMask();
      setReadySource(sourceKey);
      onReady?.();
    },
    [onReady, sourceKey, updateMask],
  );
  const attachImage = useCallback(
    (img: HTMLImageElement | null) => {
      imageRef.current = img;
      if (img?.complete) markReady(img);
    },
    [markReady],
  );
  useEffect(() => {
    if (!blurredBackdrop || !visualRef.current) return;
    const observer = new ResizeObserver(updateMask);
    observer.observe(visualRef.current);
    return () => observer.disconnect();
  }, [blurredBackdrop, updateMask]);
  const titleLayout = layoutCoverTitle(image.gameTitle);
  const placeholderStyle: CSSProperties & { '--placeholder-tint': string } = {
    '--placeholder-tint': image.placeholderTint ?? 'var(--tint, #eadce2)',
  };
  const visibleLabel = isPlaceholder
    ? (placeholderLabel ?? t('placeholderImage'))
    : label;
  const alt = isPlaceholder
    ? t('placeholderFor', image.title, image.gameTitle)
    : image.alt || t('imageFor', image.title, image.gameTitle);
  return (
    <div
      className={`${styles.frame} ${blurredBackdrop ? styles.bannerFrame : ''} ${className}`}
      style={placeholderStyle}
      data-placeholder={isPlaceholder}
      data-image-kind={image.kind}
      data-banner-fit={cropsCover ? 'crop' : undefined}
    >
      {blurredBackdrop && !isPlaceholder && (
        <img
          className={styles.backdrop}
          src={image.src}
          alt=""
          aria-hidden="true"
          loading={loading}
        />
      )}
      {blurredBackdrop && bannerControls}
      <div
        ref={visualRef}
        className={`${styles.visual} ${blurredBackdrop ? styles.bannerVisual : ''}`}
      >
        {deferred ? (
          <ImageSkeleton
            variant={blurredBackdrop ? 'banner' : 'image'}
            animated={false}
          />
        ) : stage === 'unavailable' ? (
          <div className={styles.unavailable} role="img" aria-label={alt}>
            <span>{t('imageMissing')}</span>
            <span>{image.gameTitle}</span>
          </div>
        ) : (
          <>
            <img
              key={sourceKey}
              ref={attachImage}
              data-image-ready={ready}
              className={
                blurredBackdrop
                  ? `${styles.foreground} ${cropsCover ? styles.coverCrop : ''}`
                  : undefined
              }
              style={
                blurredBackdrop && !isPlaceholder
                  ? {
                      maskImage: mask,
                      WebkitMaskImage: mask,
                      ...(cropsCover && {
                        aspectRatio: bannerImageAspect,
                        width: cropSize?.width,
                        height: cropSize?.height,
                      }),
                    }
                  : undefined
              }
              sizes={responsiveSources ? sizes : undefined}
              srcSet={responsiveSources}
              src={stage === 'image' ? image.src : image.placeholderSrc}
              alt={alt}
              loading={loading}
              fetchPriority={fetchPriority}
              onLoad={(event) => markReady(event.currentTarget)}
              onError={() => {
                if (responsiveSources) setUseOriginal(true);
                else if (stage === 'image') setStage('placeholder');
                else {
                  setStage('unavailable');
                  onUnavailable?.();
                }
              }}
            />
            {!ready && (
              <ImageSkeleton variant={blurredBackdrop ? 'banner' : 'image'} />
            )}
            {ready && isPlaceholder && image.kind === 'cover' && (
              <svg
                className={styles.title}
                viewBox="0 0 600 760"
                preserveAspectRatio="xMidYMid meet"
                aria-hidden="true"
              >
                <text
                  x="300"
                  y={titleLayout.firstY}
                  textAnchor="middle"
                  fontFamily="Georgia,serif"
                  fontSize={titleLayout.fontSize}
                  fill="#31312f"
                >
                  {titleLayout.lines.map((line, index) => (
                    <tspan
                      key={index}
                      x="300"
                      dy={index === 0 ? 0 : titleLayout.lineHeight}
                    >
                      {line}
                    </tspan>
                  ))}
                </text>
              </svg>
            )}
          </>
        )}
      </div>
      {visibleLabel && (
        <span className={labelClassName || styles.badge}>{visibleLabel}</span>
      )}
    </div>
  );
}

export default function GameImage(props: GameImageProps) {
  const { image } = props;
  // Remount only the loader state when the game or either source changes.
  return (
    <ResolvedGameImage
      key={JSON.stringify([
        image.gameId,
        image.gameTitle,
        image.kind,
        image.src,
        image.placeholderSrc,
        props.srcSet,
      ])}
      {...props}
    />
  );
}
