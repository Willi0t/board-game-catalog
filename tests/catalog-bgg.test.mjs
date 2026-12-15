import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../netlify/functions/catalog-bgg.mjs';

test('catalog BGG lookup requires configuration and accepts only a unique title match', async (t) => {
  const request = new Request('http://localhost/api/catalog-bgg?game=cosmic');
  delete process.env.BGG_API_TOKEN;
  assert.equal((await handler(request)).status, 503);
  assert.equal(
    (
      await handler(
        new Request('http://localhost/api/catalog-bgg?game=not-real'),
      )
    ).status,
    404,
  );
  process.env.BGG_API_TOKEN = 'fixture-token';
  process.env.BGG_BADGE_URL = 'https://example.test/attribution.png';
  const calls = [];
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.origin, 'https://boardgamegeek.com');
    assert.equal(options.headers.Authorization, 'Bearer fixture-token');
    calls.push(url.pathname);
    return new Response(
      url.pathname.endsWith('/search')
        ? '<items><item id="1"><name value="Cosmic Encounter" /></item></items>'
        : '<items><item id="1"><yearpublished value="1977"/><link type="boardgamedesigner" id="4" value="Peter Olotka"/><minplayers value="3"/><maxplayers value="5"/><playingtime value="60"/><statistics><ratings><average value="7.5"/><averageweight value="2.58"/></ratings></statistics></item></items>',
    );
  });
  const reply = await handler(request);
  assert.equal(reply.status, 200);
  assert.deepEqual((await reply.json()).game, {
    id: 1,
    publishedYear: 1977,
    designers: ['Peter Olotka'],
    playersMin: 3,
    playersMax: 5,
    minutes: 60,
    bggRating: 7.5,
    weight: 2.58,
  });
  assert.deepEqual(calls, ['/xmlapi2/search', '/xmlapi2/thing']);
  fetchMock.mock.mockImplementation(
    async () =>
      new Response(
        '<items><item id="1"><name value="Cosmic Encounter"/></item><item id="2"><name value="Cosmic Encounter"/></item></items>',
      ),
  );
  assert.deepEqual(await (await handler(request)).json(), {
    game: null,
    reason: 'ambiguous',
  });
  fetchMock.mock.mockImplementation(
    async () => new Response(null, { status: 401 }),
  );
  const unauthorized = await handler(request);
  assert.equal(unauthorized.status, 503);
  assert.deepEqual(await unauthorized.json(), { error: 'bgg-authorization' });

  fetchMock.mock.mockImplementation(
    async () => new Response(null, { status: 429 }),
  );
  const throttled = await handler(request);
  assert.equal(throttled.status, 429);
  assert.deepEqual(await throttled.json(), { error: 'bgg-try-again' });
});
