import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../netlify/functions/catalog-bgg.mjs';

import games from '../src/games.json' with { type: 'json' };

test('catalog BGG lookup requires configuration and accepts only a unique title match', async (t) => {
  // Simulate an existing catalog entry whose BGG ID has not been confirmed yet.
  const game = games.find((item) => item.id === 'wonders');
  const confirmedId = game.bggId;
  delete game.bggId;
  t.after(() => {
    game.bggId = confirmedId;
  });
  const request = new Request('http://localhost/api/catalog-bgg?game=wonders');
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
        ? '<items><item id="1"><name value="7 Wonders" /></item></items>'
        : '<items><item id="1"><yearpublished value="1977"/><link type="boardgamedesigner" id="4" value="Peter Olotka"/><minplayers value="3"/><maxplayers value="5"/><playingtime value="60"/><minplaytime value="45"/><maxplaytime value="75"/><statistics><ratings><average value="7.5"/><averageweight value="2.58"/></ratings></statistics></item></items>',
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
    minMinutes: 45,
    maxMinutes: 75,
    bggRating: 7.5,
    weight: 2.58,
  });
  assert.deepEqual(calls, ['/xmlapi2/search', '/xmlapi2/thing']);
  fetchMock.mock.mockImplementation(
    async () =>
      new Response(
        '<items><item id="1"><name value="7 Wonders"/></item><item id="2"><name value="7 Wonders"/></item></items>',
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

test('confirmed IDs bypass title search and missing BGG fields stay absent', async (t) => {
  const { handleCatalogBgg } =
    await import('../netlify/functions/catalog-bgg.mjs');
  const env = {
    BGG_API_TOKEN: 'fixture',
    BGG_BADGE_URL: 'https://example.test/badge',
  };
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    const id = url.searchParams.get('id');
    calls.push([url.pathname, id]);
    return new Response(
      `<items><item id="${id}"><playingtime value="120"/><minplaytime value="0"/><link type="boardgamemechanic" value="Dice Rolling"/><yearpublished value="0"/></item></items>`,
    );
  });
  for (const [game, id] of [
    ['burgundy', 363622],
    ['terraforming', 167791],
  ]) {
    const result = await handleCatalogBgg(
      new Request('http://localhost/api/catalog-bgg?game=' + game),
      env,
    );
    assert.deepEqual((await result.json()).game, {
      id,
      minutes: 120,
      mechanics: ['Dice Rolling'],
    });
    assert.deepEqual(calls.shift(), ['/xmlapi2/thing', String(id)]);
  }
});

test('owned collection route filters private details, unowned games and duplicates', async (t) => {
  const { handleCatalogBgg } =
    await import('../netlify/functions/catalog-bgg.mjs');
  const env = {
    BGG_API_TOKEN: 'fixture-token',
    BGG_BADGE_URL: 'https://example.test/badge',
  };
  const request = (query) =>
    handleCatalogBgg(
      new Request('https://example.test/api/catalog-bgg?' + query),
      env,
    );
  const calls = [];
  const mock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push([
      url.pathname,
      url.searchParams.get('own'),
      url.searchParams.get('username'),
      options.headers.Authorization === 'Bearer fixture-token',
    ]);
    return new Response(
      '<items><item objectid="10"><name sortindex="1">Owned</name><status own="1"/><comment>Private</comment></item><item objectid="10"><name>Owned</name><status own="1"/></item><item objectid="20"><status own="0"/></item></items>',
    );
  });
  assert.equal((await request('username=')).status, 400);
  assert.equal((await request('ids=1,2,x')).status, 400);
  const result = await request('username=some%20user');
  assert.deepEqual(await result.json(), {
    badge: env.BGG_BADGE_URL,
    games: [{ bggId: 10, title: 'Owned' }],
  });
  assert.deepEqual(calls, [['/xmlapi2/collection', '1', 'some user', true]]);
  mock.mock.mockImplementation(async (url) => {
    assert.equal(url.searchParams.get('id'), '10,11');
    return new Response(
      '<items><item id="10"><name type="primary" value="Owned"/><description>Text</description><image>https://example.test/cover</image><minplayers value="2"/></item></items>',
    );
  });
  assert.deepEqual(await (await request('ids=10,11')).json(), {
    badge: env.BGG_BADGE_URL,
    games: [
      {
        bggId: 10,
        title: 'Owned',
        description: 'Text',
        cover: 'https://example.test/cover',
        playersMin: 2,
      },
    ],
  });
  mock.mock.mockImplementation(async () => new Response(null, { status: 202 }));
  assert.equal((await request('username=queued')).status, 429);
  mock.mock.mockImplementation(
    async () =>
      new Response(
        '<errors><error><message>Unknown user</message></error></errors>',
      ),
  );
  assert.equal((await request('username=missing')).status, 404);
});

test('print diagnostics preserve upstream status and Retry-After without credentials', async (t) => {
  const { handleCatalogBgg } =
    await import('../netlify/functions/catalog-bgg.mjs');
  const env = {
    BGG_API_TOKEN: 'test-only-secret',
    BGG_BADGE_URL: 'https://example.test/mark',
  };
  const request = new Request(
    'https://example.test/api/catalog-bgg?game=burgundy',
  );
  const logs = [];
  t.mock.method(console, 'info', (line) => logs.push(JSON.parse(line)));
  const mock = t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(null, { status: 429, headers: { 'Retry-After': '12' } }),
  );
  const response = await handleCatalogBgg(request, env);
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('Retry-After'), '12');
  assert.deepEqual(logs[0], {
    gameId: 'burgundy',
    endpoint: 'thing',
    status: 429,
    ms: logs[0].ms,
    retryAfter: '12',
    failure: 'http',
  });
  assert.ok(logs[0].ms >= 0);
  mock.mock.mockImplementation(async () => new Response('<items>'));
  assert.equal(
    (await (await handleCatalogBgg(request, env)).json()).error,
    'invalid-xml',
  );
  assert.equal(logs[1].status, 200);
  assert.equal(logs[1].failure, 'invalid-xml');
  mock.mock.mockImplementation(async () => {
    throw new DOMException('timeout', 'TimeoutError');
  });
  assert.equal(
    (await (await handleCatalogBgg(request, env)).json()).error,
    'timeout',
  );
  assert.equal(logs[2].status, null);
  assert.equal(logs[2].failure, 'timeout');
  assert.ok(!JSON.stringify(logs).includes(env.BGG_API_TOKEN));
});

test('the public badge is available before a BGG request', async () => {
  const { handleCatalogBgg } =
    await import('../netlify/functions/catalog-bgg.mjs');
  const request = new Request('https://example.test/api/catalog-bgg?badge=1');
  const badge = 'https://example.test/powered-by-bgg.svg';
  const response = await handleCatalogBgg(request, { BGG_BADGE_URL: badge });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { badge });
  const unconfigured = await handleCatalogBgg(request, {});
  assert.deepEqual(await unconfigured.json(), { badge: null });
});

test('best player count follows the BGG community poll', async (t) => {
  const { handleCatalogBgg, MIN_BEST_WITH_VOTES } =
    await import('../netlify/functions/catalog-bgg.mjs');
  const row = (players, best, recommended, not) =>
    `<results numplayers="${players}"><result value="Best" numvotes="${best}"/><result value="Recommended" numvotes="${recommended}"/><result value="Not Recommended" numvotes="${not}"/></results>`;
  const item = (id, min, max, voters, rows) =>
    `<item id="${id}"><name type="primary" value="Game ${id}"/><minplayers value="${min}"/><maxplayers value="${max}"/><poll name="suggested_playerage" totalvotes="40"><results><result value="10" numvotes="40"/></results></poll><poll name="suggested_numplayers" totalvotes="${voters}">${rows.join('')}</poll></item>`;
  const xml = `<items>${[
    item(1, 2, 5, 50, [
      row(2, 2, 20, 28),
      row(3, 10, 30, 10),
      row(4, 40, 9, 1),
      row(5, 12, 25, 13),
      row('5+', 1, 4, 45),
    ]),
    item(2, 1, 4, 30, [
      row(1, 0, 5, 25),
      row(2, 18, 10, 2),
      row(3, 20, 8, 2),
      row(4, 6, 14, 10),
    ]),
    item(3, 2, 4, MIN_BEST_WITH_VOTES - 1, [row(2, 9, 0, 0), row(3, 9, 0, 0)]),
    item(4, 2, 4, 60, [
      row(2, 5, 20, 35),
      row(3, 40, 15, 5),
      row(4, 25, 30, 5),
      row('4+', 50, 5, 5),
    ]),
    item(5, 2, 2, 12, [row(2, 12, 0, 0)]),
    item(6, 1, 4, 20, [
      row(1, 12, 5, 3),
      row(2, 5, 10, 5),
      row(3, 11, 6, 3),
      row(4, 2, 8, 10),
    ]),
    item(7, 2, 4, 40, [row(2, 10, 20, 10), row(3, 15, 15, 10)]),
  ].join('')}</items>`;
  t.mock.method(globalThis, 'fetch', async () => new Response(xml));
  const reply = await handleCatalogBgg(
    new Request('https://example.test/api/catalog-bgg?ids=1,2,3,4,5,6,7,8,9'),
    { BGG_API_TOKEN: 'fixture', BGG_BADGE_URL: 'https://example.test/badge' },
  );
  const { games } = await reply.json();
  assert.deepEqual(
    games.map((game) => [game.bggId, game.bestWith]),
    [
      [1, '4'],
      [2, '2–3'],
      [3, undefined],
      [4, '3'],
      [5, '2'],
      [6, '1, 3'],
      [7, undefined],
    ],
  );
});

test('colours are worked out per game from the BGG thumbnail the details name', async (t) => {
  const { handleCatalogBgg } =
    await import('../netlify/functions/catalog-bgg.mjs');
  const { default: coverTheme } =
    await import('../netlify/functions/cover-theme.mjs');
  const { default: jpeg } = await import('jpeg-js');
  const { encode: encodePng } = await import('fast-png');
  const env = {
    BGG_API_TOKEN: 'fixture-token',
    BGG_BADGE_URL: 'https://example.test/badge',
  };
  const solid = (rgba) =>
    Buffer.from(
      Array(16 * 12)
        .fill(rgba)
        .flat(),
    );
  const image = { width: 16, height: 12 };
  const blue = jpeg.encode({ ...image, data: solid([40, 90, 200, 255]) }).data;
  const red = encodePng({ ...image, data: solid([200, 40, 50, 255]) });
  const clear = encodePng({ ...image, data: solid([0, 0, 0, 0]) });
  // Palette and grey PNGs are converted to RGBA like any other.
  const indexed = encodePng({
    ...image,
    data: new Uint8Array(16 * 12),
    depth: 8,
    channels: 1,
    palette: [[40, 160, 60]],
  });
  const grey = encodePng({
    ...image,
    data: new Uint16Array(16 * 12).fill(30000),
    depth: 16,
    channels: 1,
  });
  const thumbnails = {
    blue: new Response(blue),
    red: new Response(red),
    clear: new Response(clear),
    indexed: new Response(indexed),
    grey: new Response(grey),
    broken: new Response('not an image'),
  };
  const fetched = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.hostname === 'boardgamegeek.com')
      return new Response(
        '<items>' +
          [
            'blue',
            'red',
            'clear',
            'broken',
            'offline',
            'elsewhere',
            'indexed',
            'grey',
          ]
            .map(
              (name, index) =>
                `<item id="${index + 1}"><image>https://cf.geekdo-images.com/${name}-original</image><thumbnail>https://${name === 'elsewhere' ? 'example.test' : 'cf.geekdo-images.com'}/${name}</thumbnail></item>`,
            )
            .join('') +
          '<item id="9"/></items>',
      );
    fetched.push(url);
    const name = url.split('/').at(-1);
    if (name === 'offline') throw new TypeError('fetch failed');
    return thumbnails[name];
  });
  const response = await handleCatalogBgg(
    new Request('https://example.test/api/catalog-bgg?ids=1,2,3,4,5,6,7,8,9'),
    env,
  );
  const { games } = await response.json();
  // The details name the thumbnail and wait for none of them.
  assert.equal(fetched.length, 0);
  assert(games.every((game) => !('coverTheme' in game)));
  assert.equal(response.headers.get('cache-control'), 'public, max-age=3600');
  // Thumbnails on other hosts are never named, so they are never fetched.
  assert.equal(games[5].thumbnail, undefined);
  assert.equal(games[8].thumbnail, undefined);
  const replies = {};
  const themes = {};
  for (const game of games) {
    if (!game.thumbnail) {
      // Without a thumbnail the app keeps the default colours.
      themes[game.bggId] = null;
      continue;
    }
    const reply = await coverTheme(
      new Request(
        'https://example.test/api/cover-theme?' +
          new URLSearchParams({
            bggId: String(game.bggId),
            thumbnail: game.thumbnail,
          }),
      ),
    );
    replies[game.bggId] = reply;
    if (reply.ok) themes[game.bggId] = (await reply.json()).coverTheme;
  }
  assert.match(themes[1].accent, /^#[0-9a-f]{6}$/);
  assert.match(themes[2].tint, /^#[0-9a-f]{6}$/);
  assert.notEqual(themes[1].accent, themes[2].accent);
  // Pixels without a usable hue, files that are not images, other hosts and
  // games without a thumbnail keep the default colours.
  assert.equal(themes[3], null);
  assert.equal(themes[4], null);
  assert.equal(themes[6], null);
  assert.equal(themes[9], null);
  // A green palette PNG gets a green accent; grey gets a near-neutral one.
  const [r, g, b] = [1, 3, 5].map((i) =>
    parseInt(themes[7].accent.slice(i, i + 2), 16),
  );
  assert(g > r && g > b);
  assert.match(themes[8].accent, /^#[0-9a-f]{6}$/);
  // Each answer is cached, except a thumbnail that could not be fetched,
  // which is tried again later.
  assert.equal(
    replies[1].headers.get('cache-control'),
    'public, max-age=604800',
  );
  assert.equal(replies[5].status, 503);
  assert.equal(replies[5].headers.get('cache-control'), 'no-store');
  assert(!(5 in themes));
  // Only the small thumbnails are fetched, never the full-size covers.
  assert(fetched.every((url) => !url.endsWith('-original')));
  assert(!fetched.some((url) => url.includes('example.test')));
  // The colour request only fetches BGG thumbnails.
  const elsewhere = await coverTheme(
    new Request(
      'https://example.test/api/cover-theme?bggId=6&thumbnail=https://example.test/elsewhere',
    ),
  );
  assert.equal(elsewhere.status, 400);
});
