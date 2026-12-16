import { useLanguage } from '../../i18n/LanguageContext';
import styles from './BggRating.module.css';

function ratingColor(value: number) {
  if (value >= 8) return styles.green;
  if (value >= 7) return styles.blue;
  if (value >= 6) return styles.amber;
  return styles.red;
}

export default function BggRating({
  value,
  inline = false,
}: {
  value?: number | null;
  inline?: boolean;
}) {
  const { language } = useLanguage();
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 1 ||
    value > 10
  ) {
    return null;
  }

  const score = value.toLocaleString(language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const badge = (
    <span
      className={`${styles.badge} ${ratingColor(value)} ${inline ? styles.inline : ''}`}
    >
      {inline && 'BGG '}
      {score} / 10
    </span>
  );

  return inline ? (
    badge
  ) : (
    <div>
      <dt>BGG</dt>
      <dd>{badge}</dd>
    </div>
  );
}
