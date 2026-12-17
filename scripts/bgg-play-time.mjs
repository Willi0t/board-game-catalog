// Fills unknown play times in src/games.json from BoardGameGeek.
// Usage: node scripts/bgg-play-time.mjs [spel-id] [--write]
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { format, resolveConfig } from 'prettier';
import {
  BggResponseError,
  bggRequest,
  playTime,
} from '../netlify/functions/catalog-bgg.mjs';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
export const playTimeFields = ['minutes', 'minMinutes', 'maxMinutes'];
// BGG's thing endpoint accepts at most 20 ids per request.
export const batchSize = 20;
// The same pacing as catalog-bgg: 2.1 s between requests, and growing pauses
// (3, 6, 12 s, or longer if BGG asks for it) while BGG queues or throttles.
export const requestInterval = 2100;
const retryStatuses = new Set([202, 429, 503]);
const maxAttempts = 5;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The token from .env.local. The value is never logged. */
export function readToken(text) {
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?BGG_API_TOKEN\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    const value = match[1].replace(/^(['"])(.*)\1$/, '$2').trim();
    if (value) return value;
  }
  return undefined;
}

export function retryDelay(attempt, retryAfter, now = Date.now()) {
  const fallback = Math.min(3000 * 2 ** attempt, 12000);
  if (!retryAfter) return fallback;
  const requested = /^\d+$/.test(retryAfter)
    ? Number(retryAfter) * 1000
    : Date.parse(retryAfter) - now;
  return Number.isFinite(requested)
    ? Math.min(Math.max(requested, fallback), 60000)
    : fallback;
}

/** BGG's play times by BGG id; games BGG does not return are left out. */
export async function fetchPlayTimes(
  ids,
  token,
  { request = bggRequest, wait = sleep, log = console.log } = {},
) {
  const unique = [...new Set(ids)];
  const result = new Map();
  for (let start = 0; start < unique.length; start += batchSize) {
    const batch = unique.slice(start, start + batchSize);
    if (start > 0) await wait(requestInterval);
    log(
      `Hämtar ${start + 1}–${start + batch.length} av ${unique.length} från BGG …`,
    );
    for (let attempt = 0; ; attempt++) {
      try {
        const items = await request('thing', { id: batch.join(',') }, token);
        for (const item of items) {
          const id = Number(item['@_id']);
          if (batch.includes(id)) result.set(id, playTime(item));
        }
        break;
      } catch (error) {
        if (
          !(error instanceof BggResponseError) ||
          !retryStatuses.has(error.status) ||
          attempt >= maxAttempts - 1
        )
          throw new Error(
            error instanceof BggResponseError
              ? `BGG svarade ${error.status}. Ingen ändring gjord.`
              : `Kunde inte nå BGG (${error.message}). Ingen ändring gjord.`,
            { cause: error },
          );
        const delay = retryDelay(attempt, error.retryAfter);
        log(
          `BGG svarade ${error.status}; försöker igen om ${Math.round(delay / 1000)} s.`,
        );
        await wait(delay);
      }
    }
  }
  return result;
}

function withFields(game, values) {
  const entries = Object.entries(game).filter(
    ([key]) => !playTimeFields.includes(key) || key === 'minutes',
  );
  const index = entries.findIndex(([key]) => key === 'minutes');
  const times = playTimeFields.map((field) => [field, values[field]]);
  if (index === -1) return { ...game, ...values };
  entries.splice(index, 1, ...times);
  return Object.fromEntries(entries);
}

/**
 * Fills only values that are unknown today. Existing values are never
 * overwritten, and a range BGG would leave reversed is not applied.
 */
export function applyPlayTimes(games, playTimes, onlyId) {
  const rows = [];
  const updated = games.map((game) => {
    if (!game.bggId || (onlyId && game.id !== onlyId)) return game;
    const current = Object.fromEntries(
      playTimeFields.map((field) => [field, game[field] ?? null]),
    );
    const bgg = playTimes.get(game.bggId) ?? {};
    const next = { ...current };
    for (const field of playTimeFields)
      if (next[field] == null && bgg[field] != null) next[field] = bgg[field];
    if (
      next.minMinutes != null &&
      next.maxMinutes != null &&
      next.minMinutes > next.maxMinutes
    ) {
      next.minMinutes = current.minMinutes;
      next.maxMinutes = current.maxMinutes;
    }
    const filled = playTimeFields.filter(
      (field) => next[field] !== current[field],
    );
    rows.push({ game, current, bgg, next, filled });
    const complete = playTimeFields.every((field) => field in game);
    return filled.length || !complete ? withFields(game, next) : game;
  });
  return { games: updated, rows };
}

function describe({ minutes, minMinutes, maxMinutes }) {
  const range =
    minMinutes == null && maxMinutes == null
      ? '–'
      : `${minMinutes ?? '?'}–${maxMinutes ?? '?'}`;
  return `${minutes ?? '–'} (${range})`;
}

export function formatTable(rows) {
  const header = ['id', 'titel', 'nuvarande', 'BGG', 'fylls i'];
  const lines = rows.map(({ game, current, bgg, filled }) => [
    game.id,
    game.title,
    describe(current),
    describe(bgg),
    filled.join(', ') || '–',
  ]);
  const widths = header.map((_, column) =>
    Math.max(...[header, ...lines].map((line) => line[column].length)),
  );
  return [header, widths.map((width) => '-'.repeat(width)), ...lines]
    .map((line) =>
      line
        .map((cell, column) => cell.padEnd(widths[column]))
        .join('  ')
        .trimEnd(),
    )
    .join('\n');
}

export async function run(args, options = {}) {
  const root = options.root ?? projectRoot;
  const log = options.log ?? console.log;
  const ids = args.filter((arg) => !arg.startsWith('--'));
  if (
    ids.length > 1 ||
    args.some((arg) => arg.startsWith('--') && arg !== '--write') ||
    args.filter((arg) => arg === '--write').length > 1
  )
    throw new Error(
      'Användning: node scripts/bgg-play-time.mjs [spel-id] [--write]',
    );
  const filename = path.join(root, 'src/games.json');
  const original = await fs.readFile(filename, 'utf8');
  const games = JSON.parse(original);
  const [onlyId] = ids;
  if (onlyId) {
    const matches = games.filter((game) => game.id === onlyId);
    if (matches.length !== 1)
      throw new Error(
        `Spel-id ${onlyId} saknas eller är inte unikt. Ingen ändring gjord.`,
      );
    if (!matches[0].bggId)
      throw new Error(`${onlyId} saknar bggId. Ingen ändring gjord.`);
  }
  const token =
    options.token ??
    readToken(
      await fs.readFile(path.join(root, '.env.local'), 'utf8').catch(() => ''),
    );
  if (!token)
    throw new Error('BGG_API_TOKEN saknas i .env.local. Ingen ändring gjord.');
  const wanted = games.filter(
    (game) => game.bggId && (!onlyId || game.id === onlyId),
  );
  const playTimes = await fetchPlayTimes(
    wanted.map((game) => game.bggId),
    token,
    { ...options, log },
  );
  const result = applyPlayTimes(games, playTimes, onlyId);
  log(formatTable(result.rows));
  const filled = result.rows.filter((row) => row.filled.length);
  const missing = result.rows.filter((row) =>
    playTimeFields.every((field) => row.next[field] == null),
  );
  log(
    `\n${filled.length} spel får nya värden; ${missing.length} saknar fortfarande speltid${missing.length ? ': ' + missing.map((row) => row.game.id).join(', ') : ''}.`,
  );
  if (!args.includes('--write')) {
    log('Förslag; ingen fil ändrad. Lägg till --write för att spara.');
    return result;
  }
  const content = await format(JSON.stringify(result.games), {
    ...(await resolveConfig(filename)),
    parser: 'json',
    endOfLine: original.includes('\r\n') ? 'crlf' : 'lf',
  });
  if ((await fs.readFile(filename, 'utf8')) !== original)
    throw new Error(
      'Speldata ändrades under hämtningen. Kör igen; ingen ändring gjord.',
    );
  if (content !== original) await fs.writeFile(filename, content);
  log('Sparat speltider i src/games.json.');
  return result;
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
