import { defineConfig, type HtmlTagDescriptor } from 'vite';
import games from './src/data/games';
import {
  coverSizes,
  getCoverSrcSet,
  priorityCoverCount,
} from './src/utils/coverLoading';
import filterGames from './src/utils/filterGames';

export default defineConfig({
  server: { host: '0.0.0.0', allowedHosts: ['terminal.local'] },
  plugins: [
    {
      name: 'preload-initial-covers',
      apply: 'build',
      transformIndexHtml() {
        return filterGames(games)
          .slice(0, priorityCoverCount)
          .flatMap((game): HtmlTagDescriptor[] => {
            const srcSet = getCoverSrcSet(game);
            if (!srcSet) return [];
            return [
              {
                tag: 'link',
                injectTo: 'head',
                attrs: {
                  rel: 'preload',
                  as: 'image',
                  imagesrcset: srcSet,
                  imagesizes: coverSizes,
                  fetchpriority: 'high',
                },
              },
            ];
          });
      },
    },
  ],
});
