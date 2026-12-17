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

const {
  prepareOwnedCollection,
  withCoverThemes,
  needsCoverTheme,
  defaultColors,
} = await load('src/utils/ownedGames.ts');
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
  // Local play times win over BGG's once the catalog has them.
  assert.equal(result.games[0].minutes, local.minutes);
  assert.equal(result.games[1].minutes, 100);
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
      minMinutes: 45,
      maxMinutes: null,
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
      minMinutes: 60,
      maxMinutes: 120,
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
    assert.equal(matched.minMinutes, bggOnly ? 60 : 45);
    assert.equal(matched.maxMinutes, 120);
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

test('BGG cover colours apply only where the BGG cover is shown', () => {
  const local = games.find((game) => game.id === 'spirit-island');
  const blue = { accent: '#1d4f8f', tint: '#e4ecf6' };
  const red = { accent: '#9c2f2f', tint: '#f6e4e4' };
  const bggCover = 'https://cf.geekdo-images.com/spirit.jpg';
  const remote = {
    bggId: local.bggId,
    title: local.title,
    cover: bggCover,
    coverTheme: blue,
  };
  const external = {
    bggId: 999999,
    title: 'Elsewhere',
    cover: 'https://cf.geekdo-images.com/elsewhere.jpg',
    coverTheme: red,
  };
  // Catalog games keep their own colours, which belong to their own cover.
  const [kept, other] = prepareOwnedCollection(
    'Test',
    [remote, external],
    games,
  ).games;
  assert.equal(kept.cover, local.cover);
  assert.deepEqual([kept.accent, kept.tint], [local.accent, local.tint]);
  assert.equal(kept.coverThemeSource, undefined);
  assert.deepEqual([other.accent, other.tint], [red.accent, red.tint]);
  assert.equal(other.coverThemeSource, external.cover);

  // With BGG data only the BGG cover is shown, so its colours are used, while
  // a catalog game without its own cover keeps its colours.
  const [bggOnly] = prepareOwnedCollection('Test', [remote], games, true).games;
  assert.equal(bggOnly.cover, bggCover);
  assert.deepEqual([bggOnly.accent, bggOnly.tint], [blue.accent, blue.tint]);
  const coverless = { ...local, cover: undefined };
  const [ownColors] = prepareOwnedCollection(
    'Test',
    [remote],
    [coverless],
    true,
  ).games;
  assert.deepEqual(
    [ownColors.accent, ownColors.tint],
    [local.accent, local.tint],
  );
});

test('covers that give no colours keep the defaults, and each cover is analysed once', () => {
  const remote = (coverTheme, bggId = 999999) => ({
    bggId,
    title: 'Elsewhere',
    cover: `https://cf.geekdo-images.com/${bggId}.jpg`,
    ...(coverTheme === undefined ? {} : { coverTheme }),
  });
  const colors = (game) => ({ accent: game.accent, tint: game.tint });
  const [none, failed, foreign] = prepareOwnedCollection(
    'Test',
    [
      remote(null),
      remote(undefined, 999998),
      remote({ accent: 'red' }, 999997),
    ],
    games,
  ).games;
  for (const game of [none, failed, foreign])
    assert.deepEqual(colors(game), defaultColors);
  // A cover without colours is not analysed again; one that failed to load is.
  assert(!needsCoverTheme(none));
  assert(needsCoverTheme(failed));

  // Imports saved before cover colours existed get them from new details.
  const saved = {
    ...failed,
    accent: defaultColors.accent,
    tint: defaultColors.tint,
  };
  const theme = { accent: '#1d4f8f', tint: '#e4ecf6' };
  const local = games.find((game) => game.id === 'burgundy');
  const [updated, unchanged, kept] = withCoverThemes(
    [saved, { ...saved, bggId: 999996, id: 'bgg-999996' }, local],
    [
      { ...remote(theme, 999998) },
      { ...remote(undefined, 999996), cover: saved.cover },
      {
        ...remote(theme, local.bggId),
        cover: 'https://cf.geekdo-images.com/b.jpg',
      },
    ],
    games,
  );
  assert.deepEqual(colors(updated), theme);
  assert.equal(updated.coverThemeSource, saved.cover);
  assert(!needsCoverTheme(updated));
  // Still unavailable: defaults, tried again later.
  assert.deepEqual(colors(unchanged), defaultColors);
  assert(needsCoverTheme(unchanged));
  // Catalog games and their colours are never overwritten.
  assert.equal(kept, local);
  // Details for another cover than the saved one are not applied.
  const [stale] = withCoverThemes(
    [saved],
    [
      {
        ...remote(theme, 999998),
        cover: 'https://cf.geekdo-images.com/new.jpg',
      },
    ],
    games,
  );
  assert.equal(stale, saved);
});

test('imports keep the BGG user name when they are renamed', () => {
  const games = [{ id: 'bgg-1', title: 'One', mechanics: [], gameTypes: [] }];
  const resolved = resolveCollection(
    {
      name: 'Renamed',
      gameIds: ['bgg-1'],
      bggOnly: true,
      bggUser: 'wsinclair',
      importedGames: games,
    },
    [],
  );
  assert.equal(resolved.name, 'Renamed');
  assert.equal(resolved.bggUser, 'wsinclair');
  assert.equal(
    resolveCollection({ name: 'Mine', gameIds: ['a'] }, [{ id: 'a' }]).bggUser,
    undefined,
  );
});
