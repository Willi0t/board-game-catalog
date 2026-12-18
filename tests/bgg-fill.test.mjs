import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  MIN_RATING_VOTES,
  MIN_WEIGHT_VOTES,
  applyBgg,
  fetchThings,
  formatTable,
  isMissing,
  readToken,
  retryDelay,
  run,
} from '../scripts/bgg-fill.mjs';
import {
  BggResponseError,
  MIN_BEST_WITH_VOTES,
} from '../netlify/functions/catalog-bgg.mjs';

const value = (number) =>
  number === undefined ? undefined : { '@_value': String(number) };
const link = (type, name) => ({ '@_type': type, '@_value': name });
/** A parsed BGG thing, as bggRequest returns it. */
function thing(id, facts = {}) {
  const {
    playing,
    min,
    max,
    players = [],
    year,
    weight,
    weights = 0,
    rating,
    ratings = 0,
    poll,
    designers = [],
    artists = [],
  } = facts;
  return {
    '@_id': String(id),
    playingtime: value(playing),
    minplaytime: value(min),
    maxplaytime: value(max),
    minplayers: value(players[0]),
    maxplayers: value(players[1]),
    yearpublished: value(year),
    link: [
      ...designers.map((name) => link('boardgamedesigner', name)),
      ...artists.map((name) => link('boardgameartist', name)),
    ],
    poll: poll && [
      {
        '@_name': 'suggested_numplayers',
        '@_totalvotes': String(poll.voters),
        results: Object.entries(poll.best).map(([count, best]) => ({
          '@_numplayers': count,
          result: [
            { '@_value': 'Best', '@_numvotes': String(best) },
            { '@_value': 'Recommended', '@_numvotes': '1' },
            { '@_value': 'Not Recommended', '@_numvotes': '1' },
          ],
        })),
      },
    ],
    statistics: {
      ratings: {
        average: value(rating),
        usersrated: value(ratings),
        averageweight: value(weight),
        numweights: value(weights),
      },
    },
  };
}

const unknown = {
  playersMin: null,
  playersMax: null,
  bestWith: null,
  minutes: null,
  minMinutes: null,
  maxMinutes: null,
  weight: null,
};

test('the token is read from .env.local without exposing it', () => {
  assert.equal(readToken('A=1\nBGG_API_TOKEN="secret"\n'), 'secret');
  assert.equal(readToken('export BGG_API_TOKEN=abc  '), 'abc');
  assert.equal(readToken('BGG_API_TOKEN=\n'), undefined);
});

test('requests go in groups of 20 with statistics, pauses and retries on 202 and 429', async () => {
  const ids = Array.from({ length: 45 }, (_, index) => index + 1);
  const calls = [];
  const waits = [];
  const failures = [202, 429];
  const logs = [];
  const result = await fetchThings(ids, 'secret-token', {
    log: (line) => logs.push(line),
    wait: async (ms) => waits.push(ms),
    request: async (endpoint, params, token) => {
      assert.equal(endpoint, 'thing');
      assert.equal(params.stats, '1');
      assert.equal(token, 'secret-token');
      calls.push(params.id.split(',').length);
      if (failures.length) throw new BggResponseError(failures.shift(), '1');
      return params.id.split(',').map((id) => thing(id, { playing: 60 }));
    },
  });
  assert.deepEqual(calls, [20, 20, 20, 20, 5]);
  assert.deepEqual(waits, [3000, 6000, 2100, 2100]);
  assert.equal(result.size, 45);
  assert.equal(result.get(1)['@_id'], '1');
  assert(logs.every((line) => !line.includes('secret-token')));
  await assert.rejects(
    fetchThings([1], 'secret-token', {
      log() {},
      wait: async () => {},
      request: async () => {
        throw new BggResponseError(401);
      },
    }),
    (error) => !error.message.includes('secret-token'),
  );
  assert.equal(retryDelay(0, '20'), 20000);
  assert.equal(retryDelay(3, null), 12000);
});

test('existing values are never overwritten and curated fields stay untouched', () => {
  const games = [
    {
      id: 'kept',
      bggId: 1,
      bggMetadata: true,
      playersMin: 2,
      playersMax: 4,
      bestWith: '3',
      minutes: 60,
      minMinutes: null,
      maxMinutes: 75,
      weight: 2,
      publishedYear: 2020,
      designers: ['Local'],
      description: '',
      mechanics: [],
      gameTypes: [],
      playerInteraction: null,
    },
    { id: 'local', ...unknown },
  ];
  const before = structuredClone(games);
  const things = new Map([
    [
      1,
      thing(1, {
        playing: 45,
        min: 30,
        max: 120,
        players: [1, 5],
        year: 2019,
        weight: 3.456,
        weights: 50,
        rating: 7.04,
        ratings: 500,
        poll: { voters: 50, best: { 2: 40 } },
        designers: ['BGG designer'],
        artists: ['BGG artist'],
      }),
    ],
  ]);
  const { games: result, rows } = applyBgg(games, things);
  assert.deepEqual(games, before);
  assert.deepEqual(result[0], {
    ...games[0],
    bggRating: 7,
    minMinutes: 30,
    artists: ['BGG artist'],
    bggMetadata: { fields: ['minMinutes', 'bggRating', 'artists'] },
  });
  // New keys go beside their neighbours; the rest keep their order.
  assert.deepEqual(Object.keys(result[0]), [
    'id',
    'bggId',
    'bggRating',
    'bggMetadata',
    'playersMin',
    'playersMax',
    'bestWith',
    'minutes',
    'minMinutes',
    'maxMinutes',
    'weight',
    'publishedYear',
    'designers',
    'artists',
    'description',
    'mechanics',
    'gameTypes',
    'playerInteraction',
  ]);
  assert.equal(result[1], games[1]);
  assert.deepEqual(rows[0].filled, ['minMinutes', 'bggRating', 'artists']);
});

test('weights, ratings and best counts under their vote thresholds stay null', () => {
  const games = [
    { id: 'few', bggId: 1, ...unknown, bggRating: null },
    { id: 'enough', bggId: 2, ...unknown, bggRating: null },
  ];
  const things = new Map([
    [
      1,
      thing(1, {
        players: [1, 4],
        weight: 2.5,
        weights: MIN_WEIGHT_VOTES - 1,
        rating: 8,
        ratings: MIN_RATING_VOTES - 1,
        poll: { voters: MIN_BEST_WITH_VOTES - 1, best: { 2: 5 } },
      }),
    ],
    [
      2,
      thing(2, {
        players: [1, 4],
        weight: 2.456,
        weights: MIN_WEIGHT_VOTES,
        rating: 7.96,
        ratings: MIN_RATING_VOTES,
        poll: { voters: MIN_BEST_WITH_VOTES, best: { 2: 6, 3: 6 } },
      }),
    ],
  ]);
  const { games: result, rows } = applyBgg(games, things);
  assert.deepEqual(
    [result[0].weight, result[0].bggRating, result[0].bestWith],
    [null, null, null],
  );
  assert.deepEqual(result[0].bggMetadata, {
    fields: ['playersMin', 'playersMax'],
  });
  const status = Object.fromEntries(
    rows[0].entries.map((entry) => [entry.field, entry.status]),
  );
  assert.equal(status.weight, 'below-threshold');
  assert.equal(status.bggRating, 'below-threshold');
  assert.equal(status.bestWith, 'below-threshold');
  assert.equal(status.minutes, 'no-data');
  assert.deepEqual(
    [result[1].weight, result[1].bggRating, result[1].bestWith],
    [2.46, 8, '2–3'],
  );
  assert.match(formatTable(rows), /under tröskeln \(4 av 5 röster\)/);
});

test('an explicit null publishedYear is kept; only a missing year is filled', () => {
  assert.equal(isMissing({ publishedYear: null }, 'publishedYear'), false);
  assert.equal(isMissing({}, 'publishedYear'), true);
  assert.equal(isMissing({ artists: [] }, 'artists'), true);
  assert.equal(isMissing({ bestWith: '' }, 'bestWith'), true);
  const games = [
    { id: 'empty', bggId: 1, ...unknown, publishedYear: null },
    { id: 'absent', bggId: 2, ...unknown },
  ];
  const things = new Map([
    [1, thing(1, { year: 2001 })],
    [2, thing(2, { year: 2002 })],
  ]);
  const { games: result } = applyBgg(games, things);
  assert.equal(result[0], games[0]);
  assert.equal(result[1].publishedYear, 2002);
  assert.deepEqual(result[1].bggMetadata, { fields: ['publishedYear'] });
});

test('reversed ranges are not applied and games missing on BGG are reported', () => {
  const games = [
    { id: 'reversed', bggId: 1, ...unknown, minMinutes: 90, playersMax: 2 },
    { id: 'gone', bggId: 2, ...unknown },
  ];
  const things = new Map([
    [1, thing(1, { playing: 60, min: 30, max: 60, players: [3, 5] })],
  ]);
  const { games: result, rows } = applyBgg(games, things);
  assert.deepEqual(result[0], {
    ...games[0],
    minutes: 60,
    bggMetadata: { fields: ['minutes'] },
  });
  const status = (row, field) =>
    row.entries.find((entry) => entry.field === field).status;
  assert.equal(status(rows[0], 'maxMinutes'), 'reversed');
  assert.equal(status(rows[0], 'playersMin'), 'reversed');
  assert.equal(result[1], games[1]);
  assert.equal(status(rows[1], 'weight'), 'not-on-bgg');
  assert.equal(applyBgg(games, things, 'gone').rows.length, 1);
});

test('--write changes only the unknown values in games.json', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'bgg-fill-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'src'));
  await fs.copyFile('.prettierrc.json', path.join(root, '.prettierrc.json'));
  const source = `[
  {
    "id": "a",
    "bggId": 1,
    "title": "A",
    "minutes": null,
    "minMinutes": null,
    "maxMinutes": null,
    "mechanics": ["Dice", "Cards"],
    "bggMetadata": true
  },
  {
    "id": "b",
    "bggId": 2,
    "title": "B",
    "minutes": 60,
    "minMinutes": null,
    "maxMinutes": null,
    "mechanics": []
  }
]
`;
  const filename = path.join(root, 'src/games.json');
  await fs.writeFile(filename, source);
  const options = {
    root,
    token: 'fixture',
    log() {},
    wait: async () => {},
    request: async () => [
      thing(1, { playing: 45, min: 30, max: 60 }),
      thing(2, { playing: 90 }),
    ],
  };
  await run([], options);
  assert.equal(await fs.readFile(filename, 'utf8'), source);
  await run(['b', '--write'], options);
  assert.equal(await fs.readFile(filename, 'utf8'), source);
  await run(['--write'], options);
  assert.equal(
    await fs.readFile(filename, 'utf8'),
    source
      .replace('"minutes": null', '"minutes": 45')
      .replace('"minMinutes": null', '"minMinutes": 30')
      .replace('"maxMinutes": null', '"maxMinutes": 60')
      .replace(
        '"bggMetadata": true',
        '"bggMetadata": { "fields": ["minutes", "minMinutes", "maxMinutes"] }',
      ),
  );
  await assert.rejects(run(['missing'], options), /missing saknas/);
  await assert.rejects(
    run([], { ...options, token: undefined }),
    /BGG_API_TOKEN saknas/,
  );
});
