import { defineConfig } from 'vite';
import games from './src/data/games';
import { coverSizes, getCoverSrcSet } from './src/utils/coverLoading';
import filterGames from './src/utils/filterGames';

export default defineConfig({
  server: { host: '0.0.0.0', allowedHosts: ['terminal.local'] },
  plugins: [
    {
      name: 'preload-mobile-catalog-cover',
      apply: 'build',
      transformIndexHtml() {
        // The middle card in the initial mobile row was the measured LCP.
        const [, mobileLcpGame] = filterGames(games);
        const srcSet = mobileLcpGame && getCoverSrcSet(mobileLcpGame);
        if (!srcSet) return [];
        return [
          {
            tag: 'link',
            injectTo: 'head',
            attrs: {
              rel: 'preload',
              as: 'image',
              media: '(max-width: 650px)',
              imagesrcset: srcSet,
              imagesizes: coverSizes,
              fetchpriority: 'high',
            },
          },
        ];
      },
    },
  ],
});
