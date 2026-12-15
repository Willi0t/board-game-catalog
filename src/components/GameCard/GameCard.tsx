import { useLanguage } from '../../i18n/LanguageContext';
import type { CSSProperties } from 'react';
import GameExpansions from '../GameExpansions/GameExpansions';
import GameStatus from '../GameStatus/GameStatus';
import Icon from '../Icon/Icon';
import GameImage from '../GameImage/GameImage';
import { getCoverImage } from '../../utils/gameImages';

import type { Game } from '../../types/game';
import styles from './GameCard.module.css';

interface GameCardProps {
  game: Game;
  isSelected: boolean;
  isFavorite: boolean;
  coverLoad?: 'high' | 'eager' | 'lazy' | 'deferred';
  onSelectGame: (game: Game, trigger: HTMLButtonElement) => void;
  onOpenDetails: (game: Game, trigger: HTMLButtonElement) => void;
}
// Explicit source sizes for eager covers mirror the catalog grid and card borders.
const coverSizes = [
  '(max-width: 650px) calc((100vw - 78px) / 3)',
  '(max-width: 900px) calc((100vw - 68px) / 2)',
  '(max-width: 1150px) calc((100vw - 262px) * 0.29 - 15.5px)',
  '(min-width: 1500px) calc((min(100vw - 226px, 1500px) - 124px) * 0.145 - 20.25px)',
  'calc((100vw - 341px) * 0.58 / 3 - 18.67px)',
].join(', ');

export default function GameCard({
  game,
  isSelected,
  isFavorite,
  coverLoad = 'lazy',
  onSelectGame,
  onOpenDetails,
}: GameCardProps) {
  const eagerCover = coverLoad === 'high' || coverLoad === 'eager';
  const { t, tagLabel } = useLanguage();
  const coverStyle: (CSSProperties & { '--card-tint': string }) | undefined =
    game.cardTint ? { '--card-tint': game.cardTint } : undefined;

  return (
    <button
      className={`${styles['game-card']} ${isSelected ? styles.selected : ''}`}
      onClick={(event) => onSelectGame(game, event.currentTarget)}
      onDoubleClick={(event) => onOpenDetails(game, event.currentTarget)}
      aria-pressed={isSelected}
      data-deferred-cover={coverLoad === 'deferred' ? game.id : undefined}
    >
      <div
        className={styles['cover-wrap']}
        data-tinted={game.cardTint ? true : undefined}
        style={coverStyle}
      >
        <GameImage
          image={getCoverImage(game, t)}
          className={styles.image}
          deferred={coverLoad === 'deferred'}
          loading={eagerCover ? 'eager' : 'lazy'}
          fetchPriority={
            coverLoad === 'high'
              ? 'high'
              : coverLoad === 'lazy'
                ? 'low'
                : undefined
          }
          srcSet={game.coverVariants
            ?.map(({ src, width }) => `${src} ${width}w`)
            .join(', ')}
          sizes={eagerCover ? coverSizes : `auto, ${coverSizes}`}
        />
        {game.upcoming === true && (
          <span className={styles.status}>
            <GameStatus game={game} />
          </span>
        )}
        {isFavorite && (
          <span className={styles['card-heart']}>
            <Icon name="heart" size={14} />
          </span>
        )}
        <span className={styles['selected-indicator']}>
          {t('selectedGame')} <Icon name="arrow" size={14} />
        </span>
      </div>
      <h2>{game.title}</h2>
      <p>
        {[game.gameTypes[0], ...game.mechanics.slice(0, 2)]
          .filter(Boolean)
          .map(tagLabel)
          .join(' · ')}
      </p>
      <GameExpansions expansions={game.expansions} compact />
    </button>
  );
}
