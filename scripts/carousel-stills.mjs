import { writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import games from '../src/games.json' with { type: 'json' };

const sources = new Map();
const videos = new Set();
for (const game of games) {
  for (const entry of [game.cover, ...(game.gallery ?? [])]) {
    const src = typeof entry === 'string' ? entry : entry?.src;
    const preview = typeof entry === 'object' ? entry.previewSrc : undefined;
    if (src && /\.(gif|webp|png)$/i.test(src))
      sources.set(src, preview ?? sources.get(src));
    if (typeof entry === 'object' && entry.videoSrc) videos.add(entry.videoSrc);
  }
}

const stills = {};
for (const video of [...videos].sort()) {
  const still = video.replace(/\.[^.]+$/, '-carousel-still.webp');
  if (existsSync(new URL(`../public${still}`, import.meta.url)))
    stills[video] = still;
}
for (const src of [...sources.keys()].sort()) {
  const input = fileURLToPath(new URL(`../public${src}`, import.meta.url));
  const { pages } = await sharp(input).metadata();
  if ((pages ?? 1) < 2) continue;
  const preview =
    sources.get(src) ??
    ['-poster.webp', '-preview.webp']
      .map((suffix) => src.replace(/\.[^.]+$/, suffix))
      .find((path) => existsSync(new URL(`../public${path}`, import.meta.url)));
  if (preview) {
    // Compare at a common size so compression and minor resizing can differ.
    const sample = (path) =>
      sharp(path, { page: 0, pages: 1 })
        .resize(64, 64, { fit: 'fill' })
        .ensureAlpha()
        .raw()
        .toBuffer();
    const [first, candidate] = await Promise.all([
      sample(input),
      sample(fileURLToPath(new URL(`../public${preview}`, import.meta.url))),
    ]);
    const meanDifference =
      first.reduce(
        (sum, channel, index) => sum + Math.abs(channel - candidate[index]),
        0,
      ) / first.length;
    if (meanDifference < 1) {
      if (!sources.get(src)) stills[src] = preview;
      continue;
    }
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
