import { useLanguage } from '../../i18n/LanguageContext';
import type { GameSummary } from '../../types/game';
import { useShowsStatus } from '../../hooks/useOwnedCollection';
import styles from './GameStatus.module.css';

export default function GameStatus({ game }: { game: GameSummary }) {
  const { t } = useLanguage();
  if (!useShowsStatus(game)) return null;
  return (
    <span
      className={`${styles.status} ${game.upcoming ? styles.upcoming : styles.owned}`}
    >
      {game.upcoming ? t('upcoming') : t('owned')}
    </span>
  );
}
