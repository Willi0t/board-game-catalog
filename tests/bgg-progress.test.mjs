import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSync } from 'esbuild';

const code = buildSync({
  stdin: {
    contents:
      "export * from './src/utils/fetchOwned.ts'; export * from './src/utils/bggProgress.ts';",
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
}).outputFiles[0].text;
const { fetchOwned, fetchDetails, bggPercent, ImportError } = await import(
  `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`
);

const noWait = async () => {};
const ids = (count) => Array.from({ length: count }, (_, index) => index + 1);

/** A BGG proxy that answers with the given statuses before succeeding. */
function mockBgg(t, owned, failures = []) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    const params = new URL(url, 'http://localhost').searchParams;
    calls.push(params.has('username') ? 'collection' : 'details');
    const status = failures.shift();
    if (status) return Response.json({ error: 'bgg-try-again' }, { status });
    const games = params.has('username')
      ? owned.map((bggId) => ({ bggId, title: `Game ${bggId}` }))
      : params
          .get('ids')
          .split(',')
          .map((id) => ({ bggId: Number(id), title: `Game ${id}` }));
    return Response.json({ games });
  });
  return calls;
}

function assertMonotonic(reports) {
  const percents = reports.map((report) => report.percent);
  percents.forEach((percent, index) =>
    assert(percent >= (percents[index - 1] ?? 0), percents.join(',')),
  );
  // 100 % only on the very last report.
  assert.equal(percents.indexOf(100), percents.length - 1, percents.join(','));
  return percents;
}

for (const count of [0, 1, 20, 21, 85]) {
  test(`import of ${count} games reports 0–10 % then 10–100 %`, async (t) => {
    const calls = mockBgg(t, ids(count));
    const reports = [];
    const { games } = await fetchOwned(
      'user',
      new AbortController().signal,
      (report) => reports.push(report),
      noWait,
    );
    assert.equal(games.length, count);
    assert.equal(calls.length, 1 + Math.ceil(count / 20));
    const percents = assertMonotonic(reports);
    assert.equal(reports[0].step.phase, 'collection');
    assert.equal(percents[0], 0);
    if (count) assert.equal(percents[1], 10);
    const groups = reports
      .filter((report) => report.step.phase === 'details')
      .map(({ step }) => `${step.first}–${step.last}`);
    const expected = ids(Math.ceil(count / 20)).map(
      (group) => `${group * 20 - 19}–${Math.min(group * 20, count)}`,
    );
    assert.deepEqual(
      [...new Set(groups)].filter((g) => g !== '0–0'),
      expected,
    );
  });
}

test('import percentages follow the finished games', () => {
  const step = (done, total) => ({
    phase: 'details',
    done,
    total,
    first: 1,
    last: 1,
  });
  assert.equal(bggPercent('import', { phase: 'collection' }), 0);
  assert.equal(bggPercent('import', step(0, 85)), 10);
  assert.equal(bggPercent('import', step(20, 85)), 31);
  assert.equal(bggPercent('import', step(80, 85)), 94);
  assert.equal(bggPercent('import', step(84, 85)), 98);
  assert.equal(bggPercent('import', step(999, 1000)), 99);
  assert.equal(bggPercent('import', step(85, 85)), 100);
  assert.equal(bggPercent('import', step(0, 0)), 100);
  assert.equal(bggPercent('shared', step(0, 85)), 0);
  assert.equal(bggPercent('shared', step(20, 85)), 23);
  assert.equal(bggPercent('shared', step(85, 85)), 100);
});

test('a shared link goes from 0 to 100 % over the details', async (t) => {
  mockBgg(t, []);
  const reports = [];
  await fetchDetails(
    ids(85),
    new AbortController().signal,
    (report) => reports.push(report),
    noWait,
  );
  const percents = assertMonotonic(reports);
  assert.equal(percents[0], 0);
  assert.deepEqual([...new Set(percents)], [0, 23, 47, 70, 94, 100]);
  assert(reports.every((report) => report.step.phase === 'details'));
});

test('waiting for BGG counts down and keeps the percentage', async (t) => {
  // The collection is queued once (202 becomes 429 at the proxy), and the
  // second group of details is throttled twice.
  const calls = mockBgg(t, ids(30), [429, undefined, undefined, 429, 429]);
  const reports = [];
  await fetchOwned(
    'user',
    new AbortController().signal,
    (report) => reports.push(report),
    noWait,
  );
  assertMonotonic(reports);
  assert.equal(calls.length, 2 + 2 + 2);
  const waits = reports.filter((report) => report.retryIn !== undefined);
  assert.deepEqual(
    waits.map((report) => [report.step.phase, report.percent, report.retryIn]),
    [
      ['collection', 0, 3],
      ['collection', 0, 2],
      ['collection', 0, 1],
      ['details', 70, 3],
      ['details', 70, 2],
      ['details', 70, 1],
      ['details', 70, 6],
      ['details', 70, 5],
      ['details', 70, 4],
      ['details', 70, 3],
      ['details', 70, 2],
      ['details', 70, 1],
    ],
  );
  // After a countdown the next report clears it.
  const index = reports.indexOf(waits[2]);
  assert.equal(reports[index + 1].retryIn, undefined);
});

test('a failed load never reaches 100 %', async (t) => {
  mockBgg(t, ids(5), [undefined, 429, 429, 429, 429, 429]);
  const reports = [];
  await assert.rejects(
    fetchOwned(
      'user',
      new AbortController().signal,
      (report) => reports.push(report),
      noWait,
    ),
    ImportError,
  );
  assert(reports.every((report) => report.percent < 100));
  assert.equal(Math.max(...reports.map((report) => report.percent)), 10);
});
