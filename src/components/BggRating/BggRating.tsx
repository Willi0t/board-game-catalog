import { useLanguage } from '../../i18n/LanguageContext';
import styles from './BggRating.module.css';

function ratingColor(value: number) {
  if (value >= 8) return styles.green;
  if (value >= 7) return styles.blue;
  if (value >= 6) return styles.amber;
  return styles.red;
}

export default function BggRating({ value }: { value?: number | null }) {
  const { language } = useLanguage();
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 1 ||
    value > 10
  ) {
    return null;
  }

  return (
    <div>
      <dt>BGG</dt>
      <dd>
        <span className={`${styles.badge} ${ratingColor(value)}`}>
          {value.toLocaleString(language, {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
          })}{' '}
          / 10
        </span>
      </dd>
    </div>
  );
}
