import { useLanguage } from '../../i18n/LanguageContext';
import type { Game } from '../../types/game';
import BggRating from '../BggRating/BggRating';
import { formatPlayTime } from '../../utils/playTime';
import styles from './GameFacts.module.css';

function difficultyColor(weight: number) {
  const position = Math.min(5, Math.max(1, weight));
  const [from, to, progress] =
    position <= 3
      ? ['#286529', '#7a5c00', (position - 1) / 2]
      : ['#7a5c00', '#a62223', (position - 3) / 2];
  return `color-mix(in srgb, ${from}, ${to} ${progress * 100}%)`;
}

export default function GameFacts({
  game,
  ratingInTitle = false,
  printLayout = false,
}: {
  game: Game;
  /** The detail view shows the BGG rating beside its title. */
  ratingInTitle?: boolean;
  printLayout?: boolean;
}) {
  const { t, language } = useLanguage();
  const compact = ratingInTitle || printLayout;
  const players =
    game.playersMin == null || game.playersMax == null
      ? t('unknown')
      : game.playersMin === game.playersMax
        ? String(game.playersMin)
        : `${game.playersMin}–${game.playersMax}`;
  const formatCredits = (values?: string[]) =>
    values
      ?.map((value) => value.trim())
      .filter(Boolean)
      .slice(0, compact ? 2 : undefined)
      .join(', ');
  const info = [
    [t('publisher'), formatCredits(game.publishers)],
    [t('designer'), formatCredits(game.designers)],
    [t('illustrator'), formatCredits(game.artists)],
  ].filter(([, value]) => value);
  const themes = game.themes
    ?.map((value) => value.trim())
    .filter(Boolean)
    .join(', ');
  return (
    <div className={printLayout ? styles.printFacts : styles.panel}>
      <dl className={`${styles.facts} ${styles.factGrid}`}>
        <div>
          <dt>{t('bestWith')}</dt>
          <dd>{game.bestWith ?? t('unknown')}</dd>
        </div>
        <div>
          <dt>{t(printLayout ? 'complexity' : 'difficulty')}</dt>
          <dd>
            {game.weight == null ? (
              t('unknown')
            ) : (
              <span
                className={styles.difficulty}
                style={{ color: difficultyColor(game.weight) }}
              >
                {game.weight.toLocaleString(language, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
                /5
              </span>
            )}
          </dd>
        </div>
        <div>
          <dt>{t('playerInteraction')}</dt>
          <dd>
            {game.playerInteraction == null ? (
              t('unknown')
            ) : (
              <>
                {game.playerInteraction}/5
                <span className={styles.scale} aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((step) => (
                    <span
                      key={step}
                      className={
                        step <= (game.playerInteraction ?? 0)
                          ? styles.filled
                          : ''
                      }
                    />
                  ))}
                </span>
              </>
            )}
          </dd>
        </div>
        {/* The print card shows these in its title row. */}
        {!printLayout && (
          <>
            <div>
              <dt>{t('players')}</dt>
              <dd>{players}</dd>
            </div>
            <div>
              <dt>{t('playTime')}</dt>
              <dd>{formatPlayTime(game, t, language) ?? t('unknown')}</dd>
            </div>
            <div>
              <dt>{t('publicationYear')}</dt>
              <dd>{game.publishedYear ?? t('unknown')}</dd>
            </div>
          </>
        )}
        {!printLayout && game.minimumAge != null && (
          <div>
            <dt>{t('age')}</dt>
            <dd>{t('minimumAge', game.minimumAge)}</dd>
          </div>
        )}
        {!compact && <BggRating value={game.bggRating} />}
      </dl>
      {(info.length > 0 || themes) && (
        <div className={styles.publication}>
          <dl className={styles.facts} aria-label={t('publicationInfo')}>
            {info.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
            {themes && (
              <div className={compact ? styles.themes : undefined}>
                <dt>{t('theme')}</dt>
                <dd>{themes}</dd>
              </div>
            )}
          </dl>
        </div>
      )}
    </div>
  );
}
