import type { CSSProperties, ReactNode } from 'react';
import { useLanguage } from '../../i18n/LanguageContext';
import type { Translate } from '../../i18n/translations';
import type { Game } from '../../types/game';
import {
  getCarouselStill,
  getCoverImage,
  getHeroImage,
} from '../../utils/gameImages';
import {
  bottomRowSlots,
  coverLinkText,
  coverParagraphs,
  coverSlots,
  type ResolvedCoverSlot,
} from '../../utils/printCover';
import type { QrMatrix } from '../../utils/qrCode';
import { staticCover } from '../../utils/coverSettings';
import BggBadge from '../BggBadge/BggBadge';
import GameImage from '../GameImage/GameImage';
import styles from './PrintCover.module.css';

export type CoverSlotEntry = ResolvedCoverSlot<Game>;

/** An outlined die, drawn like the cover's hexagons with its top up. */
export function DiceIcon({ className }: { className?: string }) {
  const r = 10;
  const w = (r * Math.sqrt(3)) / 2;
  const left = { x: 12 - w, y: 12 - r / 2 };
  const pip = (x: number, y: number) => (
    <circle key={`${x},${y}`} cx={x} cy={y} r={1.05} />
  );
  // Points on a side face, from its top corner along the two edges.
  const leftFace = (u: number, v: number) =>
    pip(left.x + u * w, left.y + (u * r) / 2 + v * r);
  const rightFace = (u: number, v: number) =>
    pip(12 + u * w, 12 - (u * r) / 2 + v * r);
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth={1.4}
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path
          d={`M12 ${12 - r}L${12 + w} ${12 - r / 2}V${12 + r / 2}L12 ${
            12 + r
          }L${12 - w} ${12 + r / 2}V${12 - r / 2}Z`}
        />
        <path
          d={`M${12 - w} ${12 - r / 2}L12 12L${12 + w} ${12 - r / 2}M12 12V${12 + r}`}
        />
      </g>
      <g fill="currentColor">
        {pip(12, 12 - r / 2)}
        {leftFace(0.3, 0.25)}
        {leftFace(0.7, 0.25)}
        {leftFace(0.3, 0.68)}
        {leftFace(0.7, 0.68)}
        {rightFace(0.25, 0.22)}
        {rightFace(0.5, 0.47)}
        {rightFace(0.75, 0.72)}
      </g>
    </svg>
  );
}

export function slotImage(entry: CoverSlotEntry, t: Translate) {
  return entry.image === 'banner'
    ? getCarouselStill(getHeroImage(entry.game, t))
    : getCoverImage(entry.game, t);
}

function Hexagon({
  index,
  entry,
  children,
}: {
  index: number;
  entry: CoverSlotEntry;
  children?: ReactNode;
}) {
  const { t } = useLanguage();
  const { x, y } = coverSlots[index];
  return (
    <div
      className={styles.hex}
      style={{ '--x': x, '--y': y } as CSSProperties}
      data-slot={index}
    >
      <div className={styles.hexImage}>
        <GameImage image={slotImage(entry, t)} loading="eager" />
      </div>
      {children}
    </div>
  );
}

interface FrontCoverProps {
  slots: readonly CoverSlotEntry[];
  title: string;
  subtitle: string;
  className?: string;
  /** Replaces a hexagon's content, for example with a button. */
  renderSlot?: (index: number) => ReactNode;
}

export function FrontCover({
  slots,
  title,
  subtitle,
  className = '',
  renderSlot,
}: FrontCoverProps) {
  return (
    <section className={`${styles.page} ${styles.front} ${className}`}>
      <div className={styles.canvas}>
        {slots.map((entry, index) => (
          <Hexagon key={index} index={index} entry={entry}>
            {renderSlot?.(index)}
          </Hexagon>
        ))}
        <div className={styles.frontTitle}>
          <DiceIcon className={styles.dice} />
          {title.trim() && <h1>{title}</h1>}
          {subtitle.trim() && <p>{subtitle}</p>}
        </div>
      </div>
    </section>
  );
}

/**
 * A finished cover image: the small version on screen, the full one on
 * paper. Both load at once, so the print waits for the full one.
 */
export function StaticCover({
  side,
  className = '',
}: {
  side: 'front' | 'back';
  className?: string;
}) {
  const { t } = useLanguage();
  const image = staticCover[side];
  return (
    <section
      className={`${styles.page} ${side === 'front' ? styles.front : ''} ${className}`}
    >
      <div className={`${styles.canvas} ${styles.static}`}>
        <img
          className={styles.screenImage}
          src={image.screen}
          alt={t(side === 'front' ? 'coverFrontAlt' : 'coverBackAlt')}
          width={800}
          height={1131}
          decoding="async"
        />
        <img
          className={styles.printImage}
          src={image.print}
          alt=""
          width={2481}
          height={3508}
          decoding="async"
        />
      </div>
    </section>
  );
}

/** A QR code on white, drawn as vectors so that it prints sharp. */
export function CoverQr({
  qr,
  url,
  label,
}: {
  qr: QrMatrix;
  url: URL;
  label: string;
}) {
  const { t } = useLanguage();
  return (
    <div className={styles.qr}>
      <svg
        className={styles.qrCode}
        viewBox={`0 0 ${qr.size} ${qr.size}`}
        role="img"
        aria-label={t('coverQrAlt', coverLinkText(url))}
        shapeRendering="crispEdges"
      >
        <path d={qr.path} fill="#000" />
      </svg>
      {label.trim() && <p>{label}</p>}
    </div>
  );
}

interface BackCoverProps {
  slots: readonly CoverSlotEntry[];
  title: string;
  body: string;
  link?: URL;
  nameLine: string;
  /** The QR code and its label, when shown. */
  qr?: ReactNode;
  className?: string;
}

export function BackCover({
  slots,
  title,
  body,
  link,
  nameLine,
  qr,
  className = '',
}: BackCoverProps) {
  const { t } = useLanguage();
  return (
    <section className={`${styles.page} ${styles.back} ${className}`}>
      <div className={styles.canvas}>
        {slots.length > 0 &&
          bottomRowSlots.map((index) => (
            <Hexagon key={index} index={index} entry={slots[index]} />
          ))}
        <div className={styles.fade} />
        <div className={styles.backContent}>
          <DiceIcon className={styles.dice} />
          {title.trim() && <h2>{title}</h2>}
          <div className={styles.backBody}>
            {coverParagraphs(body).map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </div>
          {link && (
            <p className={styles.explore}>
              <strong>{t('coverExplore')}</strong>
              <a href={link.href}>{coverLinkText(link)}</a>
            </p>
          )}
          {qr}
          {nameLine.trim() && <p className={styles.nameLine}>{nameLine}</p>}
          <BggBadge className={styles.badge} />
        </div>
      </div>
    </section>
  );
}
