import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import gameData from './src/games.json';
import { splitGameRecords, toGameSummary } from './src/data/gameRecords';
import { coverSizes, getCoverSrcSet } from './src/utils/coverLoading';
import filterGames from './src/utils/filterGames';

const games = gameData.map(toGameSummary);
const gameDataPath = fileURLToPath(
  new URL('./src/games.json', import.meta.url),
);
const gameModules = ['virtual:game-summaries', 'virtual:game-details'];

export default defineConfig({
  server: { host: '0.0.0.0', allowedHosts: ['terminal.local'] },
  plugins: [
    {
      // Serve the catalog's card data and its detail data as separate modules,
      // so the details stay out of the startup bundle.
      name: 'game-data',
      resolveId(id) {
        return gameModules.includes(id) ? '\0' + id : undefined;
      },
      load(id) {
        const name = id.slice(1);
        if (id[0] !== '\0' || !gameModules.includes(name)) return;
        this.addWatchFile(gameDataPath);
        const { summaries, details } = splitGameRecords(
          JSON.parse(readFileSync(gameDataPath, 'utf8')),
        );
        const data = name === 'virtual:game-summaries' ? summaries : details;
        return `export default JSON.parse(${JSON.stringify(JSON.stringify(data))});`;
      },
      handleHotUpdate({ file, server }) {
        if (file !== gameDataPath) return;
        for (const name of gameModules) {
          const module = server.moduleGraph.getModuleById('\0' + name);
          if (module) server.moduleGraph.invalidateModule(module);
        }
        server.ws.send({ type: 'full-reload' });
        return [];
      },
    },
    {
      name: 'catalog-bgg-dev',
      apply: 'serve',
      configureServer(server) {
        const settings = loadEnv(
          server.config.mode,
          server.config.envDir,
          'BGG_',
        );
        server.middlewares.use(async (req, res, next) => {
          const url = new URL(req.url ?? '/', 'http://localhost');
          if (url.pathname !== '/api/catalog-bgg') return next();
          try {
            const { handleCatalogBgg } = await server.ssrLoadModule(
              '/netlify/functions/catalog-bgg.mjs',
            );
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
