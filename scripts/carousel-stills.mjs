import { writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import games from '../src/games.json' with { type: 'json' };

const sources = new Set();
for (const game of games) {
  for (const entry of [game.cover, ...(game.gallery ?? [])]) {
    const src = typeof entry === 'string' ? entry : entry?.src;
    const preview = typeof entry === 'object' && entry.previewSrc;
    if (!preview && src && /\.(gif|webp|png)$/i.test(src)) sources.add(src);
  }
}

const stills = {};
for (const src of [...sources].sort()) {
  const input = fileURLToPath(new URL(`../public${src}`, import.meta.url));
  const { pages } = await sharp(input).metadata();
  if ((pages ?? 1) < 2) continue;
  const preview = ['-poster.webp', '-preview.webp']
    .map((suffix) => src.replace(/\.[^.]+$/, suffix))
    .find((path) => existsSync(new URL(`../public${path}`, import.meta.url)));
  if (preview) {
    stills[src] = preview;
    continue;
  }
  const still = src.replace(/\.[^.]+$/, '-carousel-still.webp');
  const output = fileURLToPath(new URL(`../public${still}`, import.meta.url));
  await sharp(input, { page: 0, pages: 1 })
    .resize({
      width: 900,
      height: 900,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: 82 })
    .toFile(output);
  stills[src] = still;
}
await writeFile(
  new URL('../src/data/carousel-stills.json', import.meta.url),
  `${JSON.stringify(stills, null, 2)}\n`,
);
