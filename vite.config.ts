import { defineConfig, loadEnv } from 'vite';
import games from './src/data/games';
import { coverSizes, getCoverSrcSet } from './src/utils/coverLoading';
import filterGames from './src/utils/filterGames';

export default defineConfig({
  server: { host: '0.0.0.0', allowedHosts: ['terminal.local'] },
  plugins: [
    {
      name: 'catalog-bgg-dev',
      apply: 'serve',
      configureServer(server) {
        const settings = loadEnv(
          server.config.mode,
          server.config.envDir,
          'BGG_',
        );
        const functionModule = new URL(
          './netlify/functions/catalog-bgg.mjs',
          import.meta.url,
        ).href;
        server.middlewares.use(async (req, res, next) => {
          const url = new URL(req.url ?? '/', 'http://localhost');
          if (url.pathname !== '/api/catalog-bgg') return next();
          try {
            const { handleCatalogBgg } = await import(functionModule);
            const response: Response = await handleCatalogBgg(
              new Request(url, { method: req.method }),
              settings,
            );
            res.statusCode = response.status;
            response.headers.forEach((value, key) => res.setHeader(key, value));
            res.end(await response.text());
          } catch {
            res.statusCode = 502;
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify({ error: 'unavailable' }));
          }
        });
      },
    },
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
