import { useLanguage } from '../../i18n/LanguageContext';
import type { GameSummary } from '../../types/game';
import GameStatus from '../GameStatus/GameStatus';
import styles from './GameMetadata.module.css';

export default function GameMetadata({
  game,
  showStatus = true,
}: {
  game: GameSummary;
  showStatus?: boolean;
}) {
  const { t, tagLabel } = useLanguage();
  return (
    <div className={styles.metadata}>
      {showStatus && <GameStatus game={game} />}
      {(
        [
          // BGG mechanics without a catalog tag follow, under their own names.
          [t('mechanic'), [...game.mechanics, ...(game.otherMechanics ?? [])]],
          [t('gameType'), game.gameTypes],
        ] as const
      ).map(
        ([label, tags]) =>
          tags.length > 0 && (
            <section key={label}>
              <h3 className={styles.heading}>{label}</h3>
              <ul className={styles.chips}>
                {tags.map((tag) => (
                  <li key={tag}>{tagLabel(tag)}</li>
                ))}
              </ul>
            </section>
          ),
      )}
      {game.catalogMetadata &&
        (game.catalogMetadata.preliminary ||
          game.catalogMetadata.editionMatch === 'provisional') && (
          <div className={styles.quality}>
            {game.catalogMetadata.preliminary && <p>{t('preliminary')}</p>}
            {game.catalogMetadata.editionMatch === 'provisional' && (
              <p>{t('parlayCaveat')}</p>
            )}
          </div>
        )}
    </div>
  );
}
