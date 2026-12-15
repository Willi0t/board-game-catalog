import { useEffect, useRef, useState, type RefObject } from 'react';
import useMediaQuery from '../../hooks/useMediaQuery';
import { useLanguage } from '../../i18n/LanguageContext';
import Icon from '../Icon/Icon';
import GameCard from '../GameCard/GameCard';

import { priorityCoverCount } from '../../utils/coverLoading';
import type { Game } from '../../types/game';
import styles from './GameCollection.module.css';

interface GameCollectionProps {
  games: Game[];
  selectedGame: Game | undefined;
  favorites: string[];
  sort: string;
  onSortChange?: (sort: string) => void;
  onSelectGame: (game: Game, trigger: HTMLButtonElement) => void;
  onOpenDetails: (game: Game, trigger: HTMLButtonElement) => void;
  onReset: (trigger: HTMLButtonElement) => void;
  isPickerResult?: boolean;
  printOpener?: RefObject<HTMLButtonElement | null>;
  onOpenPrint?: () => void;
}
export default function GameCollection({
  games,
  selectedGame,
  favorites,
  sort,
  onSortChange,
  onSelectGame,
  onOpenDetails,
  onReset,
  isPickerResult = false,
  printOpener,
  onOpenPrint,
}: GameCollectionProps) {
  const { t } = useLanguage();
  const grid = useRef<HTMLDivElement>(null);
  const mobile = useMediaQuery('(max-width: 650px)');
  const narrow = useMediaQuery('(max-width: 1150px)');
  const wide = useMediaQuery('(min-width: 1500px)');
  const firstRowSize = wide ? 4 : narrow && !mobile ? 2 : 3;
  const [nearbyCovers, setNearbyCovers] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  useEffect(() => {
    if (!grid.current || typeof IntersectionObserver === 'undefined') return;
    const pending = grid.current.querySelectorAll<HTMLElement>(
      '[data-deferred-cover]',
    );
    if (!pending.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const approaching: string[] = [];
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const id = (entry.target as HTMLElement).dataset.deferredCover;
          if (id) approaching.push(id);
          observer.unobserve(entry.target);
        }
        if (approaching.length) {
          setNearbyCovers((previous) => new Set([...previous, ...approaching]));
        }
      },
      { rootMargin: '120px 0px' },
    );
    pending.forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, [games, firstRowSize]);
  const canObserve = typeof IntersectionObserver !== 'undefined';
  return (
    <section className={styles['collection']} aria-label={t('collection')}>
      <div className={styles['collection-heading']}>
        <p>
          <strong>{games.length}</strong> {t('gamesToDiscover')}
        </p>
        <div className={styles.actions}>
          {onOpenPrint && (
            <button
              type="button"
              ref={printOpener}
              aria-haspopup="dialog"
              onClick={onOpenPrint}
            >
              Skriv ut katalog
            </button>
          )}
          {onSortChange && (
            <select
              value={sort}
              aria-label={t('sortGames')}
              onChange={(e) => onSortChange(e.target.value)}
            >
              <option value="bggRating">{t('sortBggRating')}</option>
              <option value="default">{t('sortDefault')}</option>
              <option value="name">{t('sortName')}</option>
              <option value="time">{t('shortestTime')}</option>
            </select>
          )}
        </div>
      </div>
      {games.length ? (
        <div ref={grid} className={styles['game-grid']}>
          {games.map((game, index) => (
            <GameCard
              key={game.id}
              game={game}
              coverLoad={
                index < priorityCoverCount
                  ? 'high'
                  : index < firstRowSize
                    ? 'eager'
                    : !canObserve || nearbyCovers.has(game.id)
                      ? 'lazy'
                      : 'deferred'
              }
              isSelected={selectedGame?.id === game.id}
              isFavorite={favorites.includes(game.id)}
              onSelectGame={onSelectGame}
              onOpenDetails={onOpenDetails}
            />
          ))}
        </div>
      ) : (
        <div className={styles['empty']}>
          <Icon name="search" size={34} />
          <h2>{isPickerResult ? t('noGuideMatches') : t('noGamesFound')}</h2>
          <p>{t('tryOtherFilters')}</p>
          <button onClick={(event) => onReset(event.currentTarget)}>
            {isPickerResult ? t('editChoices') : t('showAllGames')}
          </button>
        </div>
      )}
    </section>
  );
}
