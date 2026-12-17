import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSync } from 'esbuild';

const load = (contents) =>
  import(
    `data:text/javascript;base64,${Buffer.from(
      buildSync({
        stdin: { contents, resolveDir: process.cwd(), loader: 'ts' },
        bundle: true,
        format: 'esm',
        platform: 'node',
        write: false,
      }).outputFiles[0].text,
    ).toString('base64')}`
  );
const { fetchOwned, fetchShared, createLoadRunner, loadingLine, messages } =
  await load(
    "export * from './src/utils/fetchOwned.ts'; export * from './src/utils/bggLoading.ts'; export { messages } from './src/i18n/en.ts';",
  );
const t = (key, ...values) =>
  messages[key].replace(/\{(\d+)\}/g, (_, index) => values[index]);
const line = (step) => loadingLine(step, t, 'en');
const noWait = async (ms, signal) => signal.throwIfAborted();

function storage(entries = {}) {
  const items = new Map(Object.entries(entries));
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, String(value)),
  };
}

const theme = { accent: '#123456', tint: '#f0f4f8' };
const thumbnail = (id) => `https://cf.geekdo-images.com/${id}.jpg`;

/** BGG behind the app's functions: statuses to answer first, then games. */
function mockBgg(t, count, { failures = [], onTheme } = {}) {
  const calls = { collection: 0, details: 0, themes: [] };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const parsed = new URL(url, 'http://localhost');
    const params = parsed.searchParams;
    if (parsed.pathname === '/api/cover-theme') {
      const id = Number(params.get('bggId'));
      calls.themes.push(id);
      await onTheme?.(id, options.signal);
      return Response.json({ bggId: id, coverTheme: theme });
    }
    calls[params.has('username') ? 'collection' : 'details']++;
    const status = failures.shift();
    if (status) return Response.json({ error: 'bgg-try-again' }, { status });
    const ids = params.has('username')
      ? Array.from({ length: count }, (_, index) => index + 1)
      : params.get('ids').split(',').map(Number);
    return Response.json({
      games: ids.map((bggId) => ({
        bggId,
        title: `Game ${bggId}`,
        thumbnail: thumbnail(bggId),
      })),
    });
  });
  return calls;
}

function lines(steps) {
  return steps.map(line).filter((text, i, all) => text !== all[i - 1]);
}

test('an import names each phase and counts colours only as they arrive', async (t) => {
  globalThis.localStorage = storage();
  t.after(() => delete globalThis.localStorage);
  // BGG queues the collection once (its 202 reaches the app as 429).
  const calls = mockBgg(t, 25, { failures: [429] });
  const steps = [];
  const { games } = await fetchOwned(
    'user',
    new AbortController().signal,
    (step) => steps.push(step),
    noWait,
  );
  assert.equal(games.length, 25);
  assert(games.every((game) => game.coverTheme?.accent === theme.accent));
  const shown = lines(steps);
  assert.deepEqual(shown.slice(0, 6), [
    'Loading the collection from BGG …',
    'BGG is preparing the collection. Retrying in 3 s …',
    'BGG is preparing the collection. Retrying in 2 s …',
    'BGG is preparing the collection. Retrying in 1 s …',
    'Loading the collection from BGG …',
    'Loading game details from BGG …',
  ]);
  // Two groups of details, with no count while they load.
  assert.equal(calls.details, 2);
  assert(!shown.slice(0, 6).some((text) => /\d+ of \d+/.test(text)));
  // Then one colour request per game, the count growing only as each
  // answer arrives, and the line naming the game started last.
  const colors = steps.filter((step) => step.phase === 'colors');
  assert.equal(calls.themes.length, 25);
  const increases = colors.filter(
    (step, i) => step.done > (colors[i - 1]?.done ?? 0),
  );
  assert.equal(increases.length, 25);
  assert(colors.every((step) => step.done <= step.total && step.total === 25));
  assert.equal(line(colors[0]), 'Loading Game 1 · 0 of 25');
  assert.equal(shown.at(-1), 'Loading Game 25 · 25 of 25');
});

test('a shared link starts with the details, never the collection', async (t) => {
  globalThis.localStorage = storage();
  t.after(() => delete globalThis.localStorage);
  const calls = mockBgg(t, 0, { failures: [undefined, 429] });
  const steps = [];
  await fetchShared(
    Array.from({ length: 30 }, (_, index) => index + 1),
    new AbortController().signal,
    (step) => steps.push(step),
    noWait,
  );
  assert.equal(calls.collection, 0);
  assert.equal(steps[0].phase, 'details');
  assert(steps.every((step) => step.phase !== 'collection'));
  const shown = lines(steps);
  assert.equal(shown[0], 'Loading game details from BGG …');
  // BGG throttling the second group counts down too.
  assert(shown.includes('BGG needs more time. Retrying in 3 s …'));
  assert.equal(shown.at(-1), 'Loading Game 30 · 30 of 30');
});

test('games whose colours this browser has count as done at once', async (t) => {
  const cached = Object.fromEntries(
    [1, 2, 3, 4].map((id) => [id, { thumbnail: thumbnail(id), theme }]),
  );
  globalThis.localStorage = storage({
    'spelhyllan.coverThemes.v1': JSON.stringify(cached),
  });
  t.after(() => delete globalThis.localStorage);
  const calls = mockBgg(t, 0);
  const steps = [];
  const { games } = await fetchShared(
    [1, 2, 3, 4, 5, 6],
    new AbortController().signal,
    (step) => steps.push(step),
    noWait,
  );
  assert.deepEqual(calls.themes.sort(), [5, 6]);
  const colors = steps.filter((step) => step.phase === 'colors');
  assert.equal(colors[0].done, 4);
  assert.equal(colors.at(-1).done, 6);
  assert(games.every((game) => game.coverTheme?.tint === theme.tint));
  // All cached: done at once, without naming a game being fetched.
  const again = [];
  await fetchShared(
    [1, 2],
    new AbortController().signal,
    (step) => again.push(step),
    noWait,
  );
  assert.equal(line(again.at(-1)), 'Loading cover colours · 2 of 2');
});

test('changing collection while one loads stops it and silences it', async () => {
  const runner = createLoadRunner();
  const reports = [];
  const first = runner.start(
    (signal, report) =>
      new Promise((resolve, reject) => {
        report({ phase: 'details' });
        signal.addEventListener('abort', () => {
          report({ phase: 'details', retryIn: 3 });
          reject(signal.reason);
        });
      }),
    (step) => reports.push(['first', step]),
  );
  // Opening another load (an import, or a new link) stops the first.
  const second = runner.start(
    (signal) =>
      new Promise((resolve, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason)),
      ),
    (step) => reports.push(['second', step]),
  );
  assert(first.signal.aborted);
  await assert.rejects(first.result);
  assert.deepEqual(reports, [['first', { phase: 'details' }]]);
  // Choosing a collection stops whatever still loads.
  runner.stop();
  assert(second.signal.aborted);
  await assert.rejects(second.result);
  // A load's own stop never stops a newer one.
  const third = runner.start(
    () => new Promise(() => {}),
    () => {},
  );
  first.stop();
  assert(!third.signal.aborted);
  runner.stop();
});

test('an aborted import asks BGG for nothing more', async (t) => {
  globalThis.localStorage = storage();
  t.after(() => delete globalThis.localStorage);
  const controller = new AbortController();
  const calls = mockBgg(t, 10, {
    onTheme: (id, signal) =>
      new Promise((resolve, reject) => {
        if (id === 2) controller.abort();
        signal.aborted ? reject(signal.reason) : setTimeout(resolve, 5);
      }),
  });
  await assert.rejects(fetchOwned('user', controller.signal, () => {}, noWait));
  const asked = calls.themes.length;
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(calls.themes.length, asked);
  assert(asked <= 3, `asked ${asked}`);
});
