import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { format, resolveConfig } from 'prettier';
import {
  contrast,
  themeFromPixels as pickTheme,
} from '../src/utils/coverTheme.ts';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));

export { contrast };

// The colour logic lives in src/utils/coverTheme.ts, shared with the BGG
// function. Here a cover without a usable hue stops the analysis.
export function themeFromPixels(pixels) {
  const theme = pickTheme(pixels);
  if (!theme)
    throw new Error(
      'Omslaget saknar synliga pixlar med användbar kulör. Ingen ändring gjord.',
    );
  return theme;
}

export async function suggestTheme(game, root = projectRoot) {
  const cover = game.cover?.trim();
  if (
    !cover ||
    !cover.startsWith('/images/') ||
    cover.includes('\\') ||
    /[?#]/.test(cover)
  )
    throw new Error(
      `${game.id}: saknar ett riktigt lokalt omslag i cover. Ingen ändring gjord.`,
    );
  const publicRoot = await fs.realpath(path.join(root, 'public'));
  let filename;
  try {
    filename = await fs.realpath(path.resolve(publicRoot, `.${cover}`));
  } catch {
    throw new Error(
      `${game.id}: omslaget ${cover} saknas eller går inte att läsa. Ingen ändring gjord.`,
    );
  }
  const relative = path.relative(publicRoot, filename);
  if (
    relative.startsWith('..') ||
    path.isAbsolute(relative) ||
    relative.split(path.sep).includes('placeholders') ||
    !/\.(png|jpe?g|webp)$/i.test(filename)
  )
    throw new Error(
      `${game.id}: cover måste vara ett riktigt PNG-, JPEG- eller WebP-omslag under public/images. Ingen ändring gjord.`,
    );
  try {
    // Buffer input avoids libvips keeping the source file locked on Windows.
    const image = sharp(await fs.readFile(filename), {
      failOn: 'warning',
      limitInputPixels: 40_000_000,
    });
    const metadata = await image.metadata();
    if (!['png', 'jpeg', 'webp'].includes(metadata.format))
      throw new Error('Bildformatet stöds inte');
    const pixels = await image
      .rotate()
      .resize({
        width: 192,
        height: 192,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .toColourspace('srgb')
      .ensureAlpha()
      .raw()
      .toBuffer();
    return themeFromPixels(pixels);
  } catch (error) {
    throw new Error(
      `${game.id}: kunde inte analysera omslaget: ${error.message}. Ingen ändring gjord.`,
      { cause: error },
    );
  }
}

export async function run(args, root = projectRoot) {
  const ids = args.filter((arg) => !arg.startsWith('--'));
  if (
    ids.length !== 1 ||
    args.some((arg) => arg.startsWith('--') && arg !== '--write') ||
    args.filter((arg) => arg === '--write').length > 1
  )
    throw new Error(
      'Användning: node scripts/cover-theme.mjs <spel-id> [--write]',
    );
  const filename = path.join(root, 'src/games.json');
  const original = await fs.readFile(filename, 'utf8');
  const games = JSON.parse(original);
  const matches = games.filter((game) => game.id === ids[0]);
  if (matches.length !== 1)
    throw new Error(
      `Spel-id ${ids[0]} saknas eller är inte unikt. Ingen ändring gjord.`,
    );
  const game = matches[0];
  const colors = await suggestTheme(game, root);
  console.log(
    `${game.title} (${game.id})\naccent: ${colors.accent}\ntint:   ${colors.tint}\nKontrast accent/tint: ${contrast(colors.accent, colors.tint).toFixed(2)}:1; vit text/accent: ${contrast('#ffffff', colors.accent).toFixed(2)}:1`,
  );
  if (args.includes('--write')) {
    Object.assign(game, colors);
    const content = await format(JSON.stringify(games), {
      ...(await resolveConfig(filename)),
      parser: 'json',
      endOfLine: original.includes('\r\n') ? 'crlf' : 'lf',
    });
    if ((await fs.readFile(filename, 'utf8')) !== original)
      throw new Error(
        'Speldata ändrades under analysen. Kör igen; ingen ändring gjord.',
      );
    await fs.writeFile(filename, content);
    console.log('Sparat accent och tint i src/games.json.');
  } else
    console.log('Förslag; ingen fil ändrad. Lägg till --write för att spara.');
  return colors;
}

if (
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url
) {
  try {
    await run(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
