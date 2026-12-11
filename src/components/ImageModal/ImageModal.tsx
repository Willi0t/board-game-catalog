import { useLanguage } from '../../i18n/LanguageContext';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import useMediaQuery from '../../hooks/useMediaQuery';
import Icon from '../Icon/Icon';
import { getCarouselStill } from '../../utils/gameImages';
import GameImage from '../GameImage/GameImage';
import VideoBadge from '../VideoBadge/VideoBadge';
import useModalDialog from '../../hooks/useModalDialog';
import type { GalleryImage } from '../../types/game';
import styles from './ImageModal.module.css';
import { getCarouselNeighbors } from '../../utils/carouselNeighbors';

interface ImageModalProps {
  modal: GalleryImage;
  images?: readonly GalleryImage[];
  onClose: () => void;
  openerRef: RefObject<HTMLElement | null>;
  fallbackRef: RefObject<HTMLElement | null>;
}

function playActiveVideo(video: HTMLVideoElement | null) {
  if (!video) return;
  video.currentTime = 0;
  if (video.autoplay) void video.play().catch(() => {});
  return () => video.pause();
}

function CarouselAnimation({ src }: { src: string }) {
  const [ready, setReady] = useState(false);
  const [playbackSrc, setPlaybackSrc] = useState<string>();
  useEffect(() => {
    const request = new AbortController();
    let url: string | undefined;
    async function load() {
      try {
        const response = await fetch(src, { signal: request.signal });
        if (!response.ok) return;
        const file = await response.blob();
        if (request.signal.aborted) return;
        // A fresh object URL starts from frame one, independent of the grid.
        url = URL.createObjectURL(file);
        setPlaybackSrc(url);
      } catch {
        // The still remains visible if loading fails or playback is canceled.
      }
    }
    void load();
    return () => {
      request.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [src]);
  return (
    <img
      className={styles.animation}
      src={playbackSrc}
      alt=""
      aria-hidden="true"
      data-animation-ready={ready}
      onLoad={async ({ currentTarget: image }) => {
        try {
          await image.decode();
          if (image.isConnected) setReady(true);
        } catch {
          // Keep the poster visible if the animation cannot be decoded.
        }
      }}
    />
  );
}

export default function ImageModal({
  modal,
  images = [modal],
  onClose,
  openerRef,
  fallbackRef,
}: ImageModalProps) {
  const { t } = useLanguage();
  const dialogProps = useModalDialog({ onClose, openerRef, fallbackRef });
  const slides = images.length ? images : [modal];
  // Unbounded keys keep each image mounted as it moves between layers, including wraparound.
  const [{ cursor, activation }, setPosition] = useState(() => ({
    cursor: Math.max(0, slides.indexOf(modal)),
    activation: 0,
  }));
  const index = ((cursor % slides.length) + slides.length) % slides.length;
  const active = slides[index];
  const activeStill = getCarouselStill(active);
  const [moving, setMoving] = useState(false);
  const canNavigate = slides.length > 1;
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const animationSrc =
    !moving &&
    !reducedMotion &&
    !active.videoSrc &&
    active.src !== activeStill.src
      ? active.src
      : undefined;
  const compact = useMediaQuery('(max-width: 800px)');
  const stageRef = useRef<HTMLDivElement>(null);
  const motion = useRef<{
    busy: boolean;
    queue: number[];
    animations: Animation[];
  }>({ busy: false, queue: [], animations: [] });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    const controller = motion.current;
    return () => {
      mounted.current = false;
      controller.animations.forEach((animation) => animation.cancel());
    };
  }, []);
  useEffect(() => {
    if (reducedMotion)
      motion.current.animations.forEach((animation) => animation.finish());
  }, [reducedMotion]);
  const visibleOffsets = new Set([
    0,
    ...getCarouselNeighbors(slides.length, index)
      .filter((neighbor) => !compact || Math.abs(neighbor.offset) === 1)
      .map((neighbor) => neighbor.offset),
  ]);
  const slideIndex = (i: number) =>
    ((i % slides.length) + slides.length) % slides.length;
  const position = (offset: number, center: number) => {
    const depth = Math.abs(offset);
    const side = Math.sign(offset);
    const overlap = compact ? 0.45 : 0.3;
    // Start at the center image's edge, then stack each scaled neighbor behind it.
    const width = (step: number) =>
      `var(--motif-${slideIndex(center + side * step)}, 100%)`;
    const distance = [`0.5 * ${width(0)}`];
    for (let step = 1; step <= depth; step++) {
      const neighborScale = step === 1 ? 0.84 : 0.64;
      const fraction = (step === depth ? 0.5 : 1) - overlap;
      distance.push(`${neighborScale * fraction} * ${width(step)}`);
    }
    const x = depth
      ? `calc(-50% + ${side} * (${distance.join(' + ')}))`
      : '-50%';
    const y = depth === 1 ? (compact ? 8 : 4) : depth === 0 ? 0 : -4;
    const scale = depth === 0 ? 1 : depth === 1 ? 0.84 : 0.64;
    return {
      transform: `translate(${x}, ${-50 + y}%) scale(${scale})`,
      zIndex: 4 - depth,
      opacity: !visibleOffsets.has(offset)
        ? 0
        : depth === 0
          ? 1
          : depth === 1
            ? 0.8
            : depth === 2 && !compact
              ? 0.48
              : 0,
    };
  };
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const navigate = (step: number) => {
    const controller = motion.current;
    if (controller.busy) {
      controller.queue.push(step);
      return;
    }
    const move = (direction: number) => {
      if (!mounted.current) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const total =
          direction + controller.queue.reduce((sum, item) => sum + item, 0);
        controller.queue = [];
        controller.busy = false;
        setMoving(false);
        setPosition(({ cursor, activation }) => ({
          cursor: cursor + total,
          activation: activation + 1,
        }));
        return;
      }
      controller.busy = true;
      // Move stills between layers. Resume playback once the new center settles.
      flushSync(() => setMoving(true));
      const layers = Array.from(
        stageRef.current?.querySelectorAll<HTMLElement>(
          '[data-slide-offset]',
        ) ?? [],
      );
      const current = Number(
        layers.find((layer) => layer.dataset.slideOffset === '0')?.dataset
          .imageIndex,
      );
      controller.animations = layers.map((layer) => {
        const offset = Number(layer.dataset.slideOffset);
        return layer.animate(
          [
            position(offset, current),
            position(offset - direction, current + direction),
          ],
          {
            duration: 280,
            easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)',
            fill: 'forwards',
          },
        );
      });
      void Promise.all(
        controller.animations.map((animation) => animation.finished),
      )
        .then(() => {
          if (!mounted.current) return;
          const next = controller.queue.shift();
          flushSync(() => {
            setPosition(({ cursor, activation }) => ({
              cursor: cursor + direction,
              activation: activation + 1,
            }));
            if (next === undefined) setMoving(false);
          });
          controller.animations.forEach((animation) => animation.cancel());
          controller.animations = [];
          controller.busy = false;
          if (next !== undefined) move(next);
        })
        .catch(() => {});
    };
    move(step);
  };
  return (
    <dialog
      {...dialogProps}
      className={styles['modal-backdrop']}
      aria-modal="true"
      aria-label={active.title}
      onKeyDown={(event) => {
        if (event.target instanceof HTMLVideoElement) return;
        if (!canNavigate || !['ArrowLeft', 'ArrowRight'].includes(event.key))
          return;
        event.preventDefault();
        event.stopPropagation();
        navigate(event.key === 'ArrowLeft' ? -1 : 1);
      }}
    >
      <div className={styles.modal}>
        <button
          className={styles.close}
          onClick={onClose}
          aria-label={t('closeImage')}
        >
          <Icon name="close" />
        </button>
        <div
          ref={stageRef}
          className={styles.stage}
          onLoadCapture={(event) => {
            const img = event.target;
            if (
              !(img instanceof HTMLImageElement) ||
              !img.naturalHeight ||
              img.hasAttribute('data-animation-ready')
            )
              return;
            const i =
              img.closest<HTMLElement>('[data-image-index]')?.dataset
                .imageIndex;
            if (i !== undefined) {
              // This is the painted width after object-fit: contain, before scale.
              event.currentTarget.style.setProperty(
                `--motif-${i}`,
                `min(100%, var(--slide-height) * ${img.naturalWidth / img.naturalHeight})`,
              );
            }
          }}
          onTouchStart={(event) => {
            swiped.current = false;
            const touch = event.touches[0];
            swipeStart.current =
              canNavigate &&
              event.touches.length === 1 &&
              !(event.target as Element).closest('video')
                ? { x: touch.clientX, y: touch.clientY }
                : null;
          }}
          onTouchCancel={() => {
            swipeStart.current = null;
          }}
          onTouchEnd={(event) => {
            const start = swipeStart.current;
            swipeStart.current = null;
            if (!start) return;
            const touch = event.changedTouches[0];
            const dx = touch.clientX - start.x;
            if (
              Math.abs(dx) >= 45 &&
              Math.abs(dx) > Math.abs(touch.clientY - start.y)
            ) {
              swiped.current = true;
              navigate(dx < 0 ? 1 : -1);
            }
          }}
          onClickCapture={(event) => {
            if (swiped.current && event.detail > 0) {
              event.stopPropagation();
              swiped.current = false;
            }
          }}
          onPointerDown={() => {
            swiped.current = false;
          }}
          role="group"
          aria-label={canNavigate ? t('browseImages') : t('image')}
        >
          {(canNavigate ? [-3, -2, -1, 0, 1, 2, 3] : [0]).map((offset) => {
            const target = slideIndex(index + offset);
            return (
              <button
                key={cursor + offset}
                className={styles.slide}
                data-slide-offset={offset}
                data-image-index={target}
                data-depth={
                  visibleOffsets.has(offset) && offset !== 0
                    ? Math.abs(offset)
                    : undefined
                }
                style={position(offset, index)}
                tabIndex={offset !== 0 && visibleOffsets.has(offset) ? 0 : -1}
                disabled={offset === 0 || !visibleOffsets.has(offset)}
                aria-hidden={!visibleOffsets.has(offset)}
                aria-label={
                  !visibleOffsets.has(offset)
                    ? undefined
                    : offset === 0
                      ? slides[target].title
                      : t(
                          offset < 0 ? 'showPreviousImage' : 'showNextImage',
                          slides[target].title,
                        )
                }
                onClick={() => {
                  for (let step = 0; step < Math.abs(offset); step++)
                    navigate(Math.sign(offset));
                }}
              >
                <GameImage
                  image={getCarouselStill(slides[target])}
                  className={styles.image}
                  placeholderLabel={t('placeholderImage')}
                />
                {offset === 0 && animationSrc && (
                  <CarouselAnimation key={activation} src={animationSrc} />
                )}
                {slides[target].videoSrc && <VideoBadge />}
              </button>
            );
          })}
          <div className={styles.mainImage} aria-label={t('currentImage')}>
            {!moving && active.videoSrc && (
              <video
                key={`${cursor}:${active.videoSrc}`}
                className={styles.video}
                src={active.videoSrc}
                poster={activeStill.src}
                style={{ width: `var(--motif-${index}, 100%)` }}
                ref={playActiveVideo}
                controls
                autoPlay={!reducedMotion}
                loop
                muted
                playsInline
                preload="metadata"
                aria-label={active.alt || active.title}
              >
                {t('videoUnsupported')}{' '}
                <a href={active.videoSrc}>{t('downloadVideo')}</a>
              </video>
            )}
            {canNavigate && (
              <>
                <button
                  className={styles.previousButton}
                  onClick={() => navigate(-1)}
                  aria-label={t('previousImage')}
                >
                  <Icon name="chevron" className={styles.previous} size={18} />
                </button>
                <button
                  className={styles.nextButton}
                  onClick={() => navigate(1)}
                  aria-label={t('nextImage')}
                >
                  <Icon name="chevron" size={18} />
                </button>
              </>
            )}
          </div>
        </div>
        <div className={styles.caption} aria-live="polite" aria-atomic="true">
          <p>{active.title}</p>
          <span>
            {index + 1} {t('of')} {slides.length}
          </span>
        </div>
      </div>
    </dialog>
  );
}
