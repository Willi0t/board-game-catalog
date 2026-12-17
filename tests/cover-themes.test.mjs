import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSync } from 'esbuild';

const code = buildSync({
  entryPoints: ['src/utils/coverThemes.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
}).outputFiles[0].text;
const { fetchCoverThemes, cachedCoverTheme } = await import(
  `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`
);

function storage() {
  const items = new Map();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, String(value)),
  };
}

const theme = (n) => ({ accent: `#00000${n}`, tint: `#fffff${n}` });
const games = (count) =>
  Array.from({ length: count }, (_, index) => ({
    bggId: index + 1,
    title: `Game ${index + 1}`,
    thumbnail: `https://cf.geekdo-images.com/${index + 1}.jpg`,
  }));

test('colours are asked for at most three at a time and counted as they arrive', async (t) => {
  globalThis.localStorage = storage();
  t.after(() => delete globalThis.localStorage);
  let running = 0;
  let most = 0;
  const releases = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    const id = Number(new URL(url, 'http://x').searchParams.get('bggId'));
    running++;
    most = Math.max(most, running);
    await new Promise((resolve) => releases.push(resolve));
    running--;
    if (id === 4)
      return Response.json({ error: 'bgg-try-again' }, { status: 503 });
    return Response.json({
      bggId: id,
      coverTheme: id === 5 ? null : theme(id % 10),
    });
  });
  const reports = [];
  const result = fetchCoverThemes(
    [...games(6), { bggId: 7, title: 'No thumbnail' }],
    new AbortController().signal,
    (progress) => reports.push({ ...progress }),
  );
  // Release one request at a time, letting the next one start.
  while (releases.length || running) {
    await new Promise((resolve) => setImmediate(resolve));
    releases.shift()?.();
  }
  const themes = await result;
  assert.equal(most, 3);
  // The game without a thumbnail needs no request and counts as done.
  assert.equal(reports[0].done, 1);
  assert.equal(reports[0].total, 7);
  // The count only grows when a game's colours have arrived.
  const counts = reports.map((report) => report.done);
  assert.deepEqual(
    counts,
    [...counts].sort((a, b) => a - b),
  );
  assert.equal(counts.at(-1), 7);
  assert.equal(
    reports.filter((report, i) => report.done > (reports[i - 1]?.done ?? 1))
      .length,
    6,
  );
  // The line names the game started last.
  assert.equal(
    reports.find((report) => report.done === 1 && report.title === 'Game 3')
      ?.title,
    'Game 3',
  );
  assert.deepEqual(themes.get(1), theme(1));
  assert.equal(themes.get(5), null);
  assert.equal(themes.get(7), null);
  // A failed request leaves the colours unknown and is not cached.
  assert.equal(themes.get(4), undefined);
  assert.equal(cachedCoverTheme(4, games(6)[3].thumbnail), undefined);
  assert.deepEqual(cachedCoverTheme(1, games(6)[0].thumbnail), theme(1));
  assert.equal(cachedCoverTheme(5, games(6)[4].thumbnail), null);
});

test('games this browser already has colours for count as done at once', async (t) => {
  globalThis.localStorage = storage();
  t.after(() => delete globalThis.localStorage);
  const fetched = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    const id = Number(new URL(url, 'http://x').searchParams.get('bggId'));
    fetched.push(id);
    return Response.json({ bggId: id, coverTheme: theme(id) });
  });
  await fetchCoverThemes(games(2), new AbortController().signal);
  assert.deepEqual(fetched, [1, 2]);
  const reports = [];
  const themes = await fetchCoverThemes(
    [...games(3)],
    new AbortController().signal,
    (progress) => reports.push({ ...progress }),
  );
  assert.deepEqual(fetched, [1, 2, 3]);
  assert.deepEqual(themes.get(2), theme(2));
  assert.equal(reports[0].done, 2);
  assert.equal(reports.at(-1).done, 3);
  // A new thumbnail is a new cover: its colours are asked for again.
  const changed = [
    { ...games(1)[0], thumbnail: 'https://cf.geekdo-images.com/new.jpg' },
  ];
  await fetchCoverThemes(changed, new AbortController().signal);
  assert.deepEqual(fetched, [1, 2, 3, 1]);
});
