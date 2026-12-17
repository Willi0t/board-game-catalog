import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  applyPlayTimes,
  fetchPlayTimes,
  readToken,
  retryDelay,
  run,
} from '../scripts/bgg-play-time.mjs';
import { BggResponseError } from '../netlify/functions/catalog-bgg.mjs';

const item = (id, playing, min, max) => ({
  '@_id': String(id),
  ...(playing === undefined ? {} : { playingtime: { '@_value': playing } }),
  ...(min === undefined ? {} : { minplaytime: { '@_value': min } }),
  ...(max === undefined ? {} : { maxplaytime: { '@_value': max } }),
});

test('the token is read from .env.local without exposing it', () => {
  assert.equal(readToken('A=1\nBGG_API_TOKEN="secret"\n'), 'secret');
  assert.equal(readToken('export BGG_API_TOKEN=abc  '), 'abc');
  assert.equal(readToken('BGG_API_TOKEN=\n'), undefined);
});

test('requests go in groups of 20 with pauses and retries on 202 and 429', async () => {
  const ids = Array.from({ length: 45 }, (_, index) => index + 1);
  const calls = [];
  const waits = [];
  const failures = [202, 429];
  const logs = [];
  const result = await fetchPlayTimes(ids, 'secret-token', {
    log: (line) => logs.push(line),
    wait: async (ms) => waits.push(ms),
    request: async (endpoint, params, token) => {
      assert.equal(endpoint, 'thing');
      assert.equal(token, 'secret-token');
      calls.push(params.id.split(',').length);
      if (failures.length) throw new BggResponseError(failures.shift(), '1');
      return params.id.split(',').map((id) => item(id, 60, 30, 90));
    },
  });
  assert.deepEqual(calls, [20, 20, 20, 20, 5]);
  assert.deepEqual(waits, [3000, 6000, 2100, 2100]);
  assert.equal(result.size, 45);
  assert.deepEqual(result.get(1), {
    minutes: 60,
    minMinutes: 30,
    maxMinutes: 90,
  });
  assert(logs.every((line) => !line.includes('secret-token')));
  await assert.rejects(
    fetchPlayTimes([1], 'secret-token', {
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

test('only unknown values are filled; zero or missing BGG values stay null', () => {
  const games = [
    {
      id: 'kept',
      bggId: 1,
      minutes: 60,
      minMinutes: null,
      maxMinutes: 75,
      weight: 2,
    },
    { id: 'zero', bggId: 2, minutes: null, minMinutes: null, maxMinutes: null },
    {
      id: 'reversed',
      bggId: 3,
      minutes: null,
      minMinutes: 90,
      maxMinutes: null,
    },
    {
      id: 'other',
      bggId: 4,
      minutes: null,
      minMinutes: null,
      maxMinutes: null,
    },
    { id: 'local', minutes: null, minMinutes: null, maxMinutes: null },
  ];
  const before = structuredClone(games);
  const playTimes = new Map([
    [1, { minutes: 45, minMinutes: 30, maxMinutes: 120 }],
    [2, { minutes: undefined, minMinutes: undefined, maxMinutes: 40 }],
    [3, { minutes: 60, minMinutes: 30, maxMinutes: 60 }],
  ]);
  const { games: result, rows } = applyPlayTimes(games, playTimes);
  assert.deepEqual(games, before);
  assert.deepEqual(result[0], { ...games[0], minMinutes: 30 });
  assert.deepEqual(Object.keys(result[0]), Object.keys(games[0]));
  assert.deepEqual(result[1], { ...games[1], maxMinutes: 40 });
  // The existing minimum stays; BGG's smaller maximum would reverse the range.
  assert.deepEqual(result[2], { ...games[2], minutes: 60 });
  assert.equal(result[3], games[3]);
  assert.equal(result[4], games[4]);
  assert.deepEqual(
    rows.map((row) => row.filled),
    [['minMinutes'], ['maxMinutes'], ['minutes'], []],
  );
  assert.equal(applyPlayTimes(games, playTimes, 'zero').rows.length, 1);
});

test('--write changes only the play-time values in games.json', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'play-time-'));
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
    "mechanics": ["Dice", "Cards"]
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
    request: async () => [item(1, 45, 30, 60), item(2, 90, 0)],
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
      .replace('"maxMinutes": null', '"maxMinutes": 60'),
  );
  await assert.rejects(run(['missing'], options), /missing saknas/);
  await assert.rejects(
    run([], { ...options, token: undefined }),
    /BGG_API_TOKEN saknas/,
  );
});
