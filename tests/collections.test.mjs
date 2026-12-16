import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';

// Bundle the modules, since their own imports omit the .ts extension.
const load = (entry) =>
  import(
    `data:text/javascript;base64,${Buffer.from(
      buildSync({
        entryPoints: [entry],
        bundle: true,
        format: 'esm',
        platform: 'node',
        write: false,
      }).outputFiles[0].text,
    ).toString('base64')}`
  );
const {
  parseFragment,
  readSaved,
  shareFragment,
  resolveCollection,
  storageKey,
} = await load('src/utils/collections.ts');

test('collection links preserve Unicode and include only snapshot fields', () => {
  const data = {
    name: 'Åsas kväll #1 & 2',
    gameIds: ['a', 'b'],
    id: 'private',
  };
  const hash = shareFragment(data);
  data.gameIds.pop();
  assert.deepEqual(parseFragment(hash), {
    name: data.name,
    gameIds: ['a', 'b'],
  });
  assert.ok(!hash.includes('private'));
});
test('invalid links never become editable collections', () => {
  for (const bad of [
    '%',
    'null',
    '{}',
    '{"name":" ","gameIds":["a"]}',
    '{"name":"X","gameIds":[1]}',
  ])
    assert.equal(parseFragment('#samling=' + bad), null);
});
test('removed IDs are reported and repeated games are shown once', () => {
  const item = { id: 'a' };
  const data = parseFragment(
    shareFragment({ name: 'Test', gameIds: ['gone', 'a', 'a'] }),
  );
  assert.deepEqual(resolveCollection(data, [item, { id: 'b' }]), {
    name: 'Test',
    games: [item],
    missing: 1,
  });
});

test('collections saved or shared with a BGG badge still open', (t) => {
  const legacy = {
    id: 'old',
    name: 'Äldre import',
    gameIds: ['a'],
    bggOnly: true,
    importedGames: [{ id: 'a' }],
    badge: 'https://example.test/powered-by-bgg.svg',
  };
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => (key === storageKey ? JSON.stringify([legacy]) : null),
    },
  });
  t.after(() =>
    original
      ? Object.defineProperty(globalThis, 'localStorage', original)
      : delete globalThis.localStorage,
  );
  const [saved] = readSaved();
  assert.deepEqual(resolveCollection(saved, []), {
    bggOnly: true,
    name: legacy.name,
    // Every game in a BGG collection is owned.
    games: [{ id: 'a', upcoming: false }],
    missing: 0,
  });
  const link = '#samling=' + encodeURIComponent(JSON.stringify(legacy));
  assert.deepEqual(parseFragment(link), {
    bggOnly: true,
    name: legacy.name,
    gameIds: ['a'],
  });
});

const { prepareOwnedCollection } = await load('src/utils/ownedGames.ts');
const { default: games } = await import('../src/games.json', {
  with: { type: 'json' },
});

test('owned game adapter matches confirmed IDs, preserves artwork and supports external games', () => {
  const local = games.find((game) => game.id === 'burgundy');
  const remote = {
    ...local,
    hero: 'external',
    minutes: 100,
    weight: 1,
    description: 'external',
  };
  const other = { ...remote, bggId: 999999 };
  const result = prepareOwnedCollection('Mina', [remote, other, other], games);
  assert.deepEqual(result.collection.gameIds, ['burgundy', 'bgg-999999']);
  assert.equal(result.games[0].hero, local.hero);
  assert.equal(result.games[0].description, local.description);
  assert.equal(result.games[0].weight, local.weight);
  assert.equal(result.games[0].minutes, 100);
  assert.equal(result.games[1].hero, 'external');
  assert.equal(resolveCollection(result.collection, result.games).missing, 0);
});

for (const bggOnly of [false, true]) {
  test('owned data preference survives storage, BGG-only = ' + bggOnly, () => {
    const local = {
      ...games[0],
      playerInteraction: 0,
      minimumAge: 0,
      minutes: null,
      designers: [],
      publishers: ['Local'],
    };
    const before = structuredClone(local);
    const remote = {
      bggId: local.bggId,
      title: 'Remote',
      description: 'BGG description',
      cover: 'image',
      minutes: 100,
      playerInteraction: 4,
      minimumAge: 8,
      designers: ['Designer'],
      publishers: ['Remote'],
    };
    const external = { ...remote, bggId: 999998, title: local.title };
    const incomplete = { bggId: games[1].bggId, title: 'Missing' };
    const { collection } = prepareOwnedCollection(
      'Test',
      [remote, external, incomplete],
      [local, games[1]],
      bggOnly,
    );
    const saved = JSON.parse(JSON.stringify(collection));
    const view = resolveCollection(saved, games);
    assert.equal(view.bggOnly, bggOnly);
    assert.equal(parseFragment(shareFragment(saved)).bggOnly, bggOnly);
    const [matched, other, missing] = view.games;
    assert.equal(matched.title, bggOnly ? 'Remote' : local.title);
    assert.equal(
      matched.description,
      bggOnly ? remote.description : local.description,
    );
    assert.equal(matched.cover, bggOnly ? 'image' : local.cover);
    assert.equal(matched.hero, bggOnly ? 'image' : local.hero);
    assert.equal(matched.playerInteraction, bggOnly ? 4 : 0);
    assert.equal(matched.minimumAge, bggOnly ? 8 : 0);
    assert.equal(matched.minutes, 100);
    assert.deepEqual(matched.designers, ['Designer']);
    assert.deepEqual(
      matched.publishers,
      bggOnly ? remote.publishers : local.publishers,
    );
    assert.equal(other.id, 'bgg-999998');
    assert.equal(other.hero, 'image');
    assert.equal(missing.description, bggOnly ? '' : games[1].description);
    assert.equal(missing.cover, bggOnly ? undefined : games[1].cover);
    assert.equal(missing.weight, bggOnly ? null : games[1].weight);
    assert.deepEqual(local, before);
  });
}
test('conflicting edition IDs never pick a local match', () => {
  const first = games[0];
  const {
    games: [game],
  } = prepareOwnedCollection(
    'Test',
    [{ bggId: first.bggId, title: first.title }],
    [first, { ...first, id: 'second' }],
  );
  assert.equal(game.id, 'bgg-' + first.bggId);
  assert.equal(game.cover, undefined);
  assert.equal(game.description, '');
});

test('imported games mark a cover-filled banner only when BGG has no banner', () => {
  const local = games.find((game) => game.id === 'burgundy');
  const {
    games: [matched, coverOnly, withHero, noImage],
  } = prepareOwnedCollection(
    'Test',
    [
      { bggId: local.bggId, title: local.title, cover: 'bgg-cover' },
      { bggId: 999991, title: 'Cover only', cover: 'bgg-cover' },
      { bggId: 999992, title: 'Banner', cover: 'bgg-cover', hero: 'banner' },
      { bggId: 999993, title: 'No image' },
    ],
    games,
  );
  assert.equal(matched.hero, local.hero);
  assert.equal(matched.heroFromCover, undefined);
  assert.equal(coverOnly.hero, 'bgg-cover');
  assert.equal(coverOnly.heroFromCover, true);
  assert.equal(withHero.heroFromCover, undefined);
  assert.equal(noImage.heroFromCover, undefined);
  assert.ok(games.every((game) => game.heroFromCover === undefined));
});

test('imports saved before heroFromCover existed still fill the banner', () => {
  const view = resolveCollection(
    {
      name: 'Old',
      gameIds: ['bgg-1', 'bgg-2'],
      bggOnly: true,
      importedGames: [
        { id: 'bgg-1', cover: 'cover', hero: 'cover' },
        { id: 'bgg-2', cover: 'cover', hero: 'banner' },
      ],
    },
    [],
  );
  assert.equal(view.games[0].heroFromCover, true);
  assert.equal(view.games[1].heroFromCover, undefined);
});

test('local best player count wins over the BGG poll and fills in when missing', () => {
  const withLocal = games.find((game) => game.id === 'burgundy');
  const withoutLocal = games.find((game) => game.bestWith === null);
  const {
    games: [kept, filled],
  } = prepareOwnedCollection(
    'Test',
    [
      { bggId: withLocal.bggId, title: withLocal.title, bestWith: '4' },
      { bggId: withoutLocal.bggId, title: withoutLocal.title, bestWith: '3' },
    ],
    games,
  );
  assert.equal(kept.bestWith, '2–3');
  assert.equal(filled.bestWith, '3');
});

test('BGG tags fill only what the local game lacks, or everything with BGG data only', () => {
  const local = games.find((game) => game.id === 'spirit-island');
  const remote = {
    bggId: local.bggId,
    title: local.title,
    playersMax: 4,
    mechanics: ['Cooperative Game', 'Dice Rolling', 'Modular Board'],
    themes: ['Party Game'],
  };
  const [kept] = prepareOwnedCollection('Test', [remote], games).games;
  assert.deepEqual(kept.gameTypes, local.gameTypes);
  assert.deepEqual(kept.mechanics, local.mechanics);
  assert.equal(kept.otherMechanics, undefined);

  const bare = { ...local, gameTypes: [], mechanics: [] };
  const [filled] = prepareOwnedCollection('Test', [remote], [bare]).games;
  assert.deepEqual(filled.gameTypes, ['Cooperative', 'Party']);
  assert.deepEqual(filled.mechanics, ['Dice rolling']);
  assert.deepEqual(filled.otherMechanics, ['Modular Board']);

  const [bggOnly] = prepareOwnedCollection('Test', [remote], games, true).games;
  assert.deepEqual(bggOnly.gameTypes, ['Cooperative', 'Party']);
  assert.deepEqual(bggOnly.mechanics, ['Dice rolling']);
});

test('saved imports with BGG mechanic names get catalog tags when opened', () => {
  const view = resolveCollection(
    {
      name: 'Old import',
      gameIds: ['bgg-1', 'kept'],
      importedGames: [
        {
          id: 'bgg-1',
          mechanics: ['Hand Management', 'Take That'],
          gameTypes: [],
          themes: ['Party Game'],
        },
        { id: 'kept', mechanics: ['Drafting'], gameTypes: ['Cooperative'] },
      ],
    },
    [],
  );
  assert.deepEqual(view.games[0].mechanics, ['Hand management']);
  assert.deepEqual(view.games[0].otherMechanics, ['Take That']);
  assert.deepEqual(view.games[0].gameTypes, ['Competitive', 'Party']);
  assert.deepEqual(view.games[1].mechanics, ['Drafting']);
  assert.deepEqual(view.games[1].gameTypes, ['Cooperative']);
});

const { matchPickerGames, defaultPickerCriteria, suggestPickerChanges } =
  await load('src/utils/gamePicker.ts');

test('every game in a BGG import is owned, whatever the local game says', () => {
  const gangWars = games.find((game) => game.id === 'gang-wars');
  assert.equal(gangWars.upcoming, true);
  for (const bggOnly of [false, true]) {
    const { games: imported, collection } = prepareOwnedCollection(
      'Test',
      [
        { bggId: gangWars.bggId, title: gangWars.title },
        { bggId: 999994, title: 'Only on BGG', playersMin: 2, playersMax: 4 },
      ],
      games,
      bggOnly,
    );
    assert.deepEqual(
      imported.map((game) => game.upcoming),
      [false, false],
    );
    assert.ok(collection.importedGames.every((game) => !game.upcoming));
  }
  assert.equal(gangWars.upcoming, true, 'the catalog itself is unchanged');
});

test('saved and shared BGG collections open as owned; manual ones keep their status', () => {
  const imported = resolveCollection(
    {
      name: 'Saved before',
      gameIds: ['old', 'unset'],
      bggOnly: false,
      importedGames: [
        { id: 'old', upcoming: true, mechanics: [], gameTypes: ['Party'] },
        { id: 'unset', mechanics: [], gameTypes: ['Party'] },
      ],
    },
    [],
  );
  assert.deepEqual(
    imported.games.map((game) => game.upcoming),
    [false, false],
  );
  const catalog = [
    { id: 'a', upcoming: true },
    { id: 'b', upcoming: false },
  ];
  // A BGG link whose games are all in the catalog resolves against it.
  const sharedBgg = resolveCollection(
    { name: 'Shared', gameIds: ['a', 'b'], bggOnly: false },
    catalog,
  );
  assert.deepEqual(
    sharedBgg.games.map((game) => game.upcoming),
    [false, false],
  );
  const manual = resolveCollection(
    { name: 'Manual', gameIds: ['a', 'b'] },
    catalog,
  );
  assert.deepEqual(
    manual.games.map((game) => game.upcoming),
    [true, false],
  );
  assert.equal(catalog[0].upcoming, true);
});

test('the picker finds every imported game for its player count without upcoming games', () => {
  const sample = [
    ...games.filter((game) => game.upcoming === true).slice(0, 6),
    ...games.filter((game) => game.upcoming === false).slice(0, 14),
  ];
  const owned = sample.map((game) => ({
    bggId: game.bggId,
    title: game.title,
  }));
  owned.push({
    bggId: 999995,
    title: 'Only on BGG',
    playersMin: 1,
    playersMax: 6,
  });
  const { games: imported } = prepareOwnedCollection('Test', owned, games);
  assert.ok(
    sample.some((game) => game.upcoming === true),
    'the sample includes games that are not owned in the catalog',
  );
  for (const players of [1, 2, 3, 4, 5, 6]) {
    const criteria = { ...defaultPickerCriteria(), players };
    assert.equal(criteria.includeUpcoming, false);
    const fits = imported.filter(
      (game) =>
        game.playersMin != null &&
        game.playersMax != null &&
        game.playersMin <= players &&
        players <= game.playersMax,
    );
    assert.deepEqual(
      matchPickerGames(imported, criteria).map((game) => game.id),
      fits.map((game) => game.id),
    );
  }
});

test('suggestions never include upcoming games when they do not apply', () => {
  const pool = [
    { ...games[0], id: 'later', playersMin: 2, playersMax: 4, upcoming: true },
    { ...games[0], id: 'six', playersMin: 6, playersMax: 6, upcoming: false },
  ];
  const criteria = { ...defaultPickerCriteria(), players: 2 };
  assert.ok(
    suggestPickerChanges(pool, criteria).some(
      ({ changes }) => changes.includeUpcoming,
    ),
  );
  for (const mode of ['simple', 'advanced'])
    assert.ok(
      suggestPickerChanges(pool, criteria, undefined, mode, false).every(
        ({ changes }) => !changes.includeUpcoming,
      ),
    );
});
