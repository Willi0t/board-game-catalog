import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transpileModule, ModuleKind } from 'typescript';
import {
  mergeCatalog,
  normalizeGameTypes,
} from '../scripts/import-catalog.mjs';
import matches from '../scripts/catalog-matches.json' with { type: 'json' };
import source from './fixtures/catalog-source.json' with { type: 'json' };
import games from '../src/games.json' with { type: 'json' };

const code = transpileModule(
  fs.readFileSync('src/utils/filterGames.ts', 'utf8'),
  { compilerOptions: { module: ModuleKind.ESNext } },
).outputText;
const { default: filterGames } = await import(
  `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`
);

test('82 explicit unique matches, exact approved fields and 30 upcoming games', () => {
  assert.equal(source.games.length, 82);
  assert.equal(new Set(games.map((game) => game.id)).size, games.length);
  assert.equal(new Set(matches.map((match) => match.id)).size, 82);
  for (const row of source.games) {
    const match = matches.find(
      (match) =>
        match.sourceRow === row.sourceRow && match.sourceTitle === row.title,
    );
    assert(match, row.title);
    const entries = games.filter((game) => game.id === match.id);
    assert.equal(entries.length, 1, row.title);
    const game = entries[0];
    const fromBgg = game.bggMetadata?.fields ?? [];
    for (const field of [
      'playersMin',
      'playersMax',
      'bestWith',
      'weight',
      'playerInteraction',
      'mechanics',
      'gameTypes',
      'upcoming',
    ])
      if (fromBgg.includes(field)) {
        // Filled from BGG only where the export is empty.
        assert.equal(row[field], null, `${row.title}: ${field}`);
        assert.notEqual(game[field], null, `${row.title}: ${field}`);
      } else
        assert.deepEqual(game[field], row[field], `${row.title}: ${field}`);
    assert.deepEqual(game.expansions ?? [], row.expansions);
    if (row.bggRating !== undefined && !fromBgg.includes('bggRating'))
      assert.equal(game.bggRating ?? null, row.bggRating);
    if (row.description !== undefined)
      assert.equal(game.description, row.description);
    if (row.minutes !== undefined) assert.equal(game.minutes, row.minutes);
    if (match.displayTitle) assert.equal(game.title, match.displayTitle);
    if (match.displayEdition !== undefined)
      assert.equal(game.edition, match.displayEdition);
    assert.equal(game.catalogMetadata.sourceTitle, row.title);
    assert.equal(game.catalogMetadata.sourceRow, row.sourceRow);
  }
  assert.equal(games.filter((game) => game.upcoming === true).length, 30);
  assert.equal(
    games.find((game) => game.id === 'terraforming').upcoming,
    false,
  );
  assert.equal(
    games.find((game) => game.title === 'Fate of the Fellowship').bestWith,
    '1–3',
  );
  assert.equal(
    games.find((game) => game.title === 'Parlay').catalogMetadata.editionMatch,
    'provisional',
  );
  assert.equal(
    games.filter((game) => game.gameTypes.includes('Solo')).length,
    1,
  );
  assert(
    games.every(
      (game) =>
        !Object.hasOwn(game, 'notes') && !Object.hasOwn(game, 'notering'),
    ),
  );
});

test('Shallow Regrets stays absent after import and search; Deep Regrets is preserved', () => {
  const imported = mergeCatalog(games, source);
  assert(!matches.some((match) => match.id === 'shallow-regrets'));
  for (const catalog of [games, imported]) {
    assert(!catalog.some((game) => game.id === 'shallow-regrets'));
    assert.deepEqual(filterGames(catalog, { query: 'Shallow Regrets' }), []);
    const deep = catalog.find(
      (game) => game.id === 'deep-regrets-deeper-regrets',
    );
    assert.equal(deep.title, 'Deep Regrets');
    assert.deepEqual(deep.expansions, ['Deeper Regrets']);
  }
  assert.throws(() =>
    mergeCatalog(games, {
      ...source,
      games: source.games.map((row) =>
        row.sourceRow === 70 ? { ...row, title: 'Shallow Regrets' } : row,
      ),
    }),
  );
  assert.deepEqual(
    matches
      .filter((match) => match.sourceRow >= 70)
      .map((match) => [match.sourceRow, match.id]),
    [
      [70, 'nexus-card-game'],
      [71, 'tend-hive-cellar'],
      [72, 'san-juan'],
      [73, 'annulet'],
      [74, 'brass-birmingham'],
      [75, 'brass-lancashire'],
      [76, 'atlanteum'],
      [77, 'kelp-shark-vs-octopus'],
      [78, 'unstable-unicorns-control'],
      [79, 'here-to-slay-dungeons-molten-overgrown'],
      [80, 'here-to-slay-dungeons-submerged-deep-freeze'],
      [81, 'here-to-slay'],
      [82, 'the-curious-little-bookshop'],
      [83, 'lifted-spirits'],
    ],
  );
});

test('re-import is idempotent and preserves local identity, art and descriptions', () => {
  assert.deepEqual(mergeCatalog(games, source), games);
  const existing = {
    ...games.find((game) => game.id === 'burgundy'),
    description: 'Local draft',
    cover: '/images/local.webp',
    accent: '#123456',
    tint: '#abcdef',
    placeholderTheme: 'planet-gold',
  };
  const imported = mergeCatalog([existing], source).find(
    (game) => game.id === 'burgundy',
  );
  for (const field of [
    'id',
    'description',
    'cover',
    'accent',
    'tint',
    'placeholderTheme',
    'edition',
  ])
    assert.deepEqual(imported[field], existing[field]);
  assert.throws(() =>
    mergeCatalog([], {
      ...source,
      games: source.games.map((row, index) =>
        index === 0 ? { ...row, title: 'Unexpected title' } : row,
      ),
    }),
  );
  assert.notEqual(
    matches.find((match) => match.sourceTitle === '7 Wonders').id,
    matches.find((match) => match.sourceTitle === '7 Wonders Duel').id,
  );
  assert.equal(games.filter((game) => game.id.startsWith('nemesis')).length, 2);
  assert.equal(
    games.filter((game) => game.id.startsWith('ascension')).length,
    2,
  );
});

test('re-import replaces expansion lists and removes cleared lists', () => {
  const existing = games.map((game) =>
    game.id === 'clank' || game.id === 'terraforming'
      ? { ...game, expansions: ['Old expansion'] }
      : game,
  );
  assert.deepEqual(mergeCatalog(existing, source), games);
});

test('Star Wars keeps its complete title, empty edition and stable identity on re-import', () => {
  const game = games.find((game) => game.id === 'starwars');
  assert.equal(game.title, 'Star Wars: The Deckbuilding Game');
  assert.equal(game.edition, '');
  const imported = mergeCatalog(games, source).find(
    (game) => game.id === 'starwars',
  );
  assert.deepEqual(imported, game);
});

test('zero interaction survives, unknown times sort last and never match time filters', () => {
  assert.equal(games.filter((game) => game.playerInteraction === 0).length, 2);
  const unknown = {
    ...games[0],
    id: 'unknown',
    minutes: null,
    playersMin: null,
    playersMax: null,
  };
  const long = { ...games[0], id: 'long', minutes: 90 };
  const short = { ...games[0], id: 'short', minutes: 30 };
  const fixture = Object.freeze([unknown, long, short]);
  assert.deepEqual(
    filterGames(fixture, { sort: 'time' }).map((game) => game.id),
    ['short', 'long', 'unknown'],
  );
  assert.deepEqual(
    filterGames(fixture, { duration: '60' }).map((game) => game.id),
    ['short'],
  );
  assert(!filterGames(fixture, { players: '2' }).includes(unknown));
  assert.deepEqual(
    fixture.map((game) => game.id),
    ['unknown', 'long', 'short'],
  );
});

test('simultaneous filters, favorites, tag search and unknown availability', () => {
  const result = filterGames(games, {
    mechanic: 'Deckbuilding',
    gameType: 'Competitive',
    availability: 'owned',
    players: '2',
    query: 'deckbuilding',
  });
  assert(result.length > 0);
  assert(
    result.every(
      (game) =>
        game.mechanics.includes('Deckbuilding') &&
        game.gameTypes.includes('Competitive') &&
        game.upcoming === false &&
        game.playersMin <= 2 &&
        game.playersMax >= 2,
    ),
  );
  assert.equal(filterGames(games, { availability: 'upcoming' }).length, 30);
  assert.equal(filterGames(games, { availability: 'owned' }).length, 52);
  assert.deepEqual(
    filterGames(games, {
      libraryView: 'favorites',
      favorites: ['burgundy', 'agricola'],
      availability: 'owned',
    }).map((game) => game.id),
    ['burgundy'],
  );
  const short = filterGames(games, { duration: '30' });
  assert(short.length > 0);
  assert.deepEqual(
    short.map((game) => game.id).sort(),
    games
      .filter((game) => game.minutes != null && game.minutes <= 30)
      .map((game) => game.id)
      .sort(),
  );
  assert.equal(filterGames(games, { query: 'no-such-game' }).length, 0);
});

test('Party aliases normalize without duplicates or removing existing types', () => {
  assert.deepEqual(
    normalizeGameTypes([
      'Competitive',
      'party',
      'paty',
      'Party',
      'Racing',
      'Team-based',
    ]),
    ['Competitive', 'Party', 'Racing', 'Team-based'],
  );
  const party = filterGames(games, { gameType: 'Party' });
  assert.deepEqual(party.map((game) => game.id).sort(), [
    'battlesticks',
    'here-to-slay',
    'magical-athleete',
    'shug',
    'unstable-unicorns-control',
  ]);
  assert.deepEqual(games.find((game) => game.id === 'love-letter').gameTypes, [
    'Competitive',
    'Social',
  ]);
});

test('Terraforming Mars updates the stable entry with approved facts and medium interaction', () => {
  const entries = games.filter((game) => game.id === 'terraforming');
  assert.equal(entries.length, 1);
  const game = entries[0];
  assert.equal(game.title, 'Terraforming Mars');
  assert.equal(game.playersMin, 1);
  assert.equal(game.playersMax, 5);
  assert.equal(game.bestWith, '3');
  assert.equal(game.weight, 3.27);
  assert.equal(game.playerInteraction, 3);
  assert.deepEqual(game.mechanics, [
    'Engine building',
    'Hand management',
    'Tile placement',
  ]);
  assert.deepEqual(game.gameTypes, ['Competitive']);
  assert.equal(game.upcoming, false);
  assert(
    filterGames(games, { availability: 'owned', players: '5' }).includes(game),
  );
  const hitman = games.find((game) => game.id === 'hitman-the-board-game');
  assert.equal(hitman.upcoming, false);
  assert(filterGames(games, { availability: 'owned' }).includes(hitman));
  assert(!filterGames(games, { availability: 'upcoming' }).includes(hitman));
});

test('source numbering inserts game 12 on row 13 and identities survive reordered input', () => {
  assert.equal(source.source.range, 'A1:I75');
  assert.equal(source.games[11].title, 'Terraforming Mars');
  assert.equal(source.games[11].sourceRow, 13);
  assert.equal(source.games[12].title, 'Solar Titans');
  for (let index = 0; index < source.games.length; index++)
    assert.equal(source.games[index].sourceRow, index + 2);
  assert.deepEqual(
    mergeCatalog(games, { ...source, games: [...source.games].reverse() }),
    games,
  );
  assert.throws(() =>
    mergeCatalog(games, {
      ...source,
      games: source.games.map((row) =>
        row.title === 'Terraforming Mars' ? { ...row, sourceRow: 14 } : row,
      ),
    }),
  );
  const local = games.find((game) => game.id === 'terraforming');
  const retained = {
    ...local,
    description: 'Behåll mitt utkast',
    cover: '/images/local.webp',
    hero: '/images/scene.png',
    placeholderTheme: 'planet-gold',
    accent: '#123456',
    tint: '#abcdef',
  };
  const updated = mergeCatalog([retained], source).find(
    (game) => game.id === 'terraforming',
  );
  for (const key of [
    'id',
    'description',
    'cover',
    'hero',
    'placeholderTheme',
    'accent',
    'tint',
  ])
    assert.deepEqual(updated[key], retained[key]);
});

const socialIds = [
  'the-crew-mission-deep-sea',
  'deep-regrets-deeper-regrets',
  'wonders',
  'love-letter',
  'puerto-rico',
  'scarface',
  'libertalia-winds-of-galecrest',
  'final-titan',
  'high-society',
  'parlay',
  'vaalbara',
  'excalibur',
  'citadels',
  'catan-base',
  'cosmic',
  'fate-of-the-fellowship',
  'azul-mini',
  'magical-athleete',
  'goats-and-goblins',
  'inis',
  'spirit-island',
  'an-infamous-traffic-second-edition',
  'shug',
  'avalon-the-riven-veil',
  'decko-pistachio',
  'gang-wars',
  'davos',
  'the-old-king-s-crown',
  'detectives-vs-criminals',
];

test('Social is canonical on exactly the approved identities and survives re-import', () => {
  assert.deepEqual(
    normalizeGameTypes(['Competitive', 'social', 'Social', 'party', 'paty']),
    ['Competitive', 'Social', 'Party'],
  );
  const social = filterGames(games, { gameType: 'Social' });
  assert.deepEqual(social.map((game) => game.id).sort(), [...socialIds].sort());
  for (const game of games) {
    assert.equal(new Set(game.gameTypes).size, game.gameTypes.length);
    assert(!game.gameTypes.includes('social'));
  }
  assert.deepEqual(mergeCatalog(games, source), games);
});

test('empty Sheets interaction preserves the locally approved Terraforming Mars score', () => {
  const emptySource = {
    ...source,
    games: source.games.map((row) =>
      row.title === 'Terraforming Mars'
        ? { ...row, playerInteraction: null }
        : row,
    ),
  };
  assert.deepEqual(mergeCatalog(games, emptySource), games);
});

test('empty Sheets play times keep known values; real Sheets values win', () => {
  const fields = ['minutes', 'minMinutes', 'maxMinutes'];
  assert(games.some((game) => game.minutes != null && game.minMinutes != null));
  const empty = (value) => ({
    ...source,
    games: source.games.map((row) => ({
      ...row,
      minutes: value,
      minMinutes: value,
      maxMinutes: value,
    })),
  });
  for (const value of [undefined, null, ''])
    assert.deepEqual(mergeCatalog(games, empty(value)), games, String(value));
  const sanJuan = source.games.find((row) => row.title === 'San Juan');
  const updated = {
    ...source,
    games: source.games.map((row) =>
      row === sanJuan
        ? { ...row, minutes: 50, minMinutes: 40, maxMinutes: 70 }
        : row,
    ),
  };
  const merged = mergeCatalog(games, updated);
  const game = merged.find((entry) => entry.id === 'san-juan');
  assert.deepEqual(
    fields.map((field) => game[field]),
    [50, 40, 70],
  );
  const placeholder = {
    ...games[0],
    id: 'legacy',
    metadataStatus: 'placeholder',
    minutes: 45,
    minMinutes: 30,
    maxMinutes: 60,
  };
  const reset = mergeCatalog([...games, placeholder], source).at(-1);
  assert.deepEqual(
    fields.map((field) => reset[field]),
    [null, null, null],
  );
});

test('empty Sheets values keep values filled from BGG; real Sheets values win', () => {
  const fields = ['playersMin', 'playersMax', 'bestWith', 'weight'];
  const filled = {
    playersMin: 2,
    playersMax: 5,
    bestWith: '3–4',
    weight: 2.46,
    minutes: 45,
    bggRating: 7.1,
  };
  const existing = games.map((game) =>
    game.id === 'san-juan'
      ? {
          ...game,
          ...filled,
          bggMetadata: {
            fields: [
              'playersMin',
              'playersMax',
              'bestWith',
              'minutes',
              'weight',
              'bggRating',
              'artists',
            ],
          },
        }
      : game,
  );
  const withRow = (change) => ({
    ...source,
    games: source.games.map((row) =>
      row.title === 'San Juan' ? { ...row, ...change } : row,
    ),
  });
  const find = (merged) => merged.find((game) => game.id === 'san-juan');
  for (const value of [null, ''])
    assert.deepEqual(
      mergeCatalog(
        existing,
        withRow({
          ...Object.fromEntries(fields.map((field) => [field, value])),
          minutes: value,
          bggRating: value,
        }),
      ),
      existing,
      String(value),
    );
  // A real Sheets value wins and the field is no longer listed as BGG's.
  const updated = find(
    mergeCatalog(
      existing,
      withRow({
        playersMin: 3,
        playersMax: null,
        bestWith: '4',
        weight: null,
        minutes: 50,
        bggRating: 6.5,
      }),
    ),
  );
  assert.deepEqual(
    [
      updated.playersMin,
      updated.bestWith,
      updated.minutes,
      updated.bggRating,
      updated.playersMax,
      updated.weight,
    ],
    [3, '4', 50, 6.5, 5, 2.46],
  );
  assert.deepEqual(updated.bggMetadata, {
    fields: ['playersMax', 'weight', 'artists'],
  });
  // Once Sheets has every value, the game is still marked as BGG-checked.
  const sheetsOnly = find(
    mergeCatalog(
      existing.map((game) =>
        game.id === 'san-juan'
          ? { ...game, bggMetadata: { fields: ['weight'] } }
          : game,
      ),
      withRow({ weight: 2 }),
    ),
  );
  assert.equal(sheetsOnly.weight, 2);
  assert.equal(sheetsOnly.bggMetadata, true);
  // Without a BGG record an empty Sheets value still clears the field.
  const plain = find(
    mergeCatalog(
      games.map((game) =>
        game.id === 'san-juan' ? { ...game, weight: 2.46 } : game,
      ),
      withRow({ weight: null }),
    ),
  );
  assert.equal(plain.weight, null);
});

test('BGG order ranks matches after filtering and preserves catalog order for ties and missing ratings', () => {
  const base = { ...games[0], title: 'Match', playersMin: 2, playersMax: 4 };
  const fixture = [
    { ...base, id: 'missing', bggRating: null },
    { ...base, id: 'tie-one', bggRating: 7 },
    { ...base, id: 'other-title', title: 'Other', bggRating: 9 },
    { ...base, id: 'tie-two', bggRating: 7 },
    { ...base, id: 'also-missing', bggRating: undefined },
    { ...base, id: 'best-match', bggRating: 8 },
    { ...base, id: 'solo', playersMin: 1, playersMax: 1, bggRating: 10 },
  ];
  const ids = (filters) => filterGames(fixture, filters).map((game) => game.id);
  assert.deepEqual(ids(), [
    'solo',
    'other-title',
    'best-match',
    'tie-one',
    'tie-two',
    'missing',
    'also-missing',
  ]);
  assert.deepEqual(ids({ players: '2', query: 'match' }), [
    'best-match',
    'tie-one',
    'tie-two',
    'missing',
    'also-missing',
  ]);
  assert.deepEqual(
    ids({ sort: 'default' }),
    fixture.map((game) => game.id),
  );
});
