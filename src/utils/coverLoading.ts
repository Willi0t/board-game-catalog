import type { GameSummary } from '../types/game';

export const priorityCoverCount = 2;

// Explicit source sizes for eager covers mirror the catalog grid and card borders.
export const coverSizes = [
  '(max-width: 650px) calc((100vw - 78px) / 3)',
  '(max-width: 900px) calc((100vw - 68px) / 2)',
  '(max-width: 1150px) calc((100vw - 262px) * 0.29 - 15.5px)',
  '(min-width: 1500px) calc((min(100vw - 226px, 1500px) - 124px) * 0.145 - 20.25px)',
  'calc((100vw - 341px) * 0.58 / 3 - 18.67px)',
].join(', ');

export function getCoverSrcSet(game: GameSummary) {
  return game.coverVariants
    ?.map(({ src, width }) => `${src} ${width}w`)
    .join(', ');
}
