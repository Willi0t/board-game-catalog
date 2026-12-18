// Fills unknown catalog facts in src/games.json from BoardGameGeek.
// Usage: node scripts/bgg-fill.mjs [spel-id] [--write]
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { format, resolveConfig } from 'prettier';
import {
  BggResponseError,
  MIN_BEST_WITH_VOTES,
  bestWithPoll,
  bggRequest,
  thingMetadata,
} from '../netlify/functions/catalog-bgg.mjs';
import { bggFillFields } from '../src/types/game.ts';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
export const playTimeFields = ['minutes', 'minMinutes', 'maxMinutes'];
// Fewer weight votes than this leave the weight unknown.
export const MIN_WEIGHT_VOTES = 5;
// Fewer ratings than this leave the BGG rating unknown.
export const MIN_RATING_VOTES = 10;
// Rounded like the values already in the catalog.
const weightDigits = 2;
const ratingDigits = 1;
// Where a field the game does not have yet is placed among its keys.
const keyOrder = [
  'bggId',
  'bggRating',
  'playersMin',
  'playersMax',
  'bestWith',
  'weight',
  'minutes',
  'minMinutes',
  'maxMinutes',
  'publishedYear',
  'publishers',
  'designers',
  'artists',
  'themes',
];
const ranges = [
  ['playersMin', 'playersMax'],
  ['minMinutes', 'maxMinutes'],
];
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

/** BGG's things, with statistics, by BGG id; games BGG does not return are left out. */
export async function fetchThings(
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
        const items = await request(
          'thing',
          { id: batch.join(','), stats: '1' },
          token,
        );
        for (const item of items) {
          const id = Number(item['@_id']);
          if (batch.includes(id)) result.set(id, item);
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

/**
 * Whether the catalog lacks a value. publishedYear counts only when the key
 * is absent: an explicit null means the year is meant to stay empty.
 */
export function isMissing(game, field) {
  if (field === 'publishedYear') return !Object.hasOwn(game, field);
  const value = game[field];
  return (
    value == null || value === '' || (Array.isArray(value) && !value.length)
  );
}

function round(value, digits) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function votes(value) {
  const number = Number(value?.['@_value']);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

/**
 * BGG's value for each field. A field with a vote threshold also has its
 * vote count; a value under the threshold is reported but never used.
 * bestWith is counted within the player range the catalog will show.
 */
export function bggValues(item, game) {
  const meta = thingMetadata(item);
  const ratings = item.statistics?.ratings;
  const playersMin = game.playersMin ?? meta.playersMin;
  const playersMax = game.playersMax ?? meta.playersMax;
  const poll = bestWithPoll(item, playersMin, playersMax);
  const values = {};
  for (const field of bggFillFields) values[field] = { value: meta[field] };
  values.bestWith = {
    value: poll.value,
    votes: poll.voters,
    threshold: MIN_BEST_WITH_VOTES,
  };
  values.weight = {
    value: meta.weight && round(meta.weight, weightDigits),
    votes: votes(ratings?.numweights),
    threshold: MIN_WEIGHT_VOTES,
  };
  values.bggRating = {
    value: meta.bggRating && round(meta.bggRating, ratingDigits),
    votes: votes(ratings?.usersrated),
    threshold: MIN_RATING_VOTES,
  };
  return values;
}

function withValues(game, values) {
  const entries = Object.entries(game);
  for (const field of keyOrder) {
    if (!(field in values)) continue;
    const index = entries.findIndex(([key]) => key === field);
    if (index !== -1) {
      entries[index] = [field, values[field]];
      continue;
    }
    const before = keyOrder.slice(0, keyOrder.indexOf(field));
    const after = entries.findLastIndex(([key]) => before.includes(key));
    entries.splice(after === -1 ? entries.length : after + 1, 0, [
      field,
      values[field],
    ]);
  }
  return Object.fromEntries(entries);
}

/** The fields filled from BGG, as recorded in bggMetadata. */
export function bggFields(game) {
  const metadata = game.bggMetadata;
  return typeof metadata === 'object' && metadata !== null
    ? metadata.fields
    : [];
}

/**
 * Fills only values that are unknown today. Existing values are never
 * overwritten, values under their vote threshold are not used, and a range
 * BGG would leave reversed is not applied. The filled fields are added to
 * the game's bggMetadata.
 */
export function applyBgg(games, things, onlyId) {
  const rows = [];
  const updated = games.map((game) => {
    if (!game.bggId || (onlyId && game.id !== onlyId)) return game;
    const item = things.get(game.bggId);
    const bgg = item && bggValues(item, game);
    const entries = [];
    const next = {};
    for (const field of bggFillFields) {
      if (!isMissing(game, field)) continue;
      const current = game[field];
      const offer = bgg?.[field] ?? {};
      const entry = { field, current, ...offer };
      entries.push(entry);
      if (!item) entry.status = 'not-on-bgg';
      else if (offer.value == null || offer.value === '')
        entry.status = !offer.votes
          ? 'no-data'
          : offer.votes < offer.threshold
            ? 'below-threshold'
            : 'no-winner';
      else if (offer.threshold && offer.votes < offer.threshold)
        entry.status = 'below-threshold';
      else {
        entry.status = 'filled';
        next[field] = offer.value;
      }
    }
    for (const [min, max] of ranges) {
      const low = next[min] ?? game[min];
      const high = next[max] ?? game[max];
      if (low == null || high == null || low <= high) continue;
      for (const entry of entries)
        if (
          (entry.field === min || entry.field === max) &&
          entry.field in next
        ) {
          delete next[entry.field];
          entry.status = 'reversed';
        }
    }
    const filled = entries.filter((entry) => entry.status === 'filled');
    rows.push({ game, entries, filled: filled.map((entry) => entry.field) });
    // Play-time keys are always written, as null when unknown.
    const values = Object.fromEntries(
      playTimeFields
        .filter((field) => !(field in game))
        .map((field) => [field, null]),
    );
    Object.assign(values, next);
    if (!Object.keys(values).length) return game;
    const result = withValues(game, values);
    if (filled.length) {
      const recorded = new Set([...bggFields(game), ...Object.keys(next)]);
      result.bggMetadata = {
        fields: bggFillFields.filter((field) => recorded.has(field)),
      };
    }
    return result;
  });
  return { games: updated, rows };
}

function show(value) {
  if (value === undefined) return 'saknas';
  if (Array.isArray(value)) {
    const names = value.slice(0, 2).join('; ');
    return value.length > 2 ? `${names} (+${value.length - 2})` : names;
  }
  return value === null ? 'null' : String(value);
}

const statusText = {
  filled: ({ votes }) => (votes ? `fylls i (${votes} röster)` : 'fylls i'),
  'no-winner': ({ votes }) => `inget antal vinner (${votes} röster)`,
  'below-threshold': ({ votes, threshold }) =>
    `under tröskeln (${votes} av ${threshold} röster)`,
  'no-data': () => 'ingen uppgift på BGG',
  'not-on-bgg': () => 'saknas på BGG',
  reversed: () => 'skulle ge omvänt intervall',
};

export function formatTable(rows) {
  const header = ['spel', 'fält', 'nuvarande', 'BGG', 'status'];
  const lines = rows.flatMap(({ game, entries }) =>
    entries.map((entry) => [
      game.id,
      entry.field,
      show(entry.current),
      entry.value == null ? '–' : show(entry.value),
      statusText[entry.status](entry),
    ]),
  );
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
      'Användning: node scripts/bgg-fill.mjs [spel-id] [--write]',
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
    (game) =>
      game.bggId &&
      (!onlyId || game.id === onlyId) &&
      bggFillFields.some((field) => isMissing(game, field)),
  );
  const things = wanted.length
    ? await fetchThings(
        wanted.map((game) => game.bggId),
        token,
        { ...options, log },
      )
    : new Map();
  const result = applyBgg(games, things, onlyId);
  log(formatTable(result.rows));
  const filled = result.rows.filter((row) => row.filled.length);
  const fieldCount = filled.reduce((sum, row) => sum + row.filled.length, 0);
  const open = result.rows.filter((row) =>
    row.entries.some((entry) => entry.status !== 'filled'),
  );
  log(
    `\n${filled.length} spel får ${fieldCount} nya värden; ${open.length} spel saknar fortfarande uppgifter${open.length ? ': ' + open.map((row) => row.game.id).join(', ') : ''}.`,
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
  log('Sparat i src/games.json.');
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
