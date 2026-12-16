import test from 'node:test';
import assert from 'node:assert/strict';
import {
  lookupGame,
  retryDelay,
} from '../src/components/PrintCatalog/lookupGame.ts';

test('print retry honors seconds and HTTP dates', () => {
  const now = Date.UTC(2026, 0, 1);
  assert.equal(retryDelay('15', now), 15000);
  assert.equal(retryDelay(new Date(now + 25000).toUTCString(), now), 25000);
  assert.equal(retryDelay('invalid', now), 0);
  assert.equal(retryDelay(null, now), 0);
});

test('rate limit pauses before retry and continues with next game', async (t) => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => {
    now += ms;
    queueMicrotask(fn);
    return 1;
  });
  const calls = [];
  const notices = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push({ url, now });
    return calls.length === 1
      ? new Response(null, { status: 429, headers: { 'Retry-After': '18' } })
      : Response.json({ game: { id: 123 } });
  });
  const signal = new AbortController().signal;
  for (const id of ['one', 'two']) {
    const reply = await lookupGame(id, signal, (limited, seconds) =>
      notices.push({ limited, seconds }),
    );
    assert.equal(reply.status, 200);
  }
  assert.equal(calls.length, 3);
  assert.equal(calls[0].url, calls[1].url);
  assert.equal(calls[1].now - calls[0].now, 18000);
  assert.ok(calls[2].now - calls[1].now >= 2100);
  assert.deepEqual(notices[0], { limited: true, seconds: 18 });
});

test('cancel during a cooldown prevents another request', async (t) => {
  let called = 0;
  const controller = new AbortController();
  const now = Date.now() + 100000;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'fetch', async () => {
    called++;
    return new Response(null, { status: 429 });
  });
  const pending = lookupGame('one', controller.signal, () =>
    controller.abort(),
  );
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(called, 1);
});
