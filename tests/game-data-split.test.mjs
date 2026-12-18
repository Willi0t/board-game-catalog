import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import games from '../src/games.json' with { type: 'json' };

const code = buildSync({
  entryPoints: ['src/data/gameRecords.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
}).outputFiles[0].text;
const { splitGameRecords, toGameSummary, hasDetails } = await import(
  `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`
);
const detailFields = [
  'description',
  'publishers',
  'designers',
  'artists',
  'themes',
  'gallery',
  'heroAlt',
];

test('the startup summaries and the lazy details together restore every game', () => {
  const { summaries, details } = splitGameRecords(games);
  assert.equal(summaries.length, games.length);
  for (const [index, game] of games.entries()) {
    const summary = summaries[index];
    for (const field of detailFields) assert.ok(!(field in summary), field);
    assert.deepEqual({ ...summary, ...details[game.id] }, game);
    assert.deepEqual(
      Object.keys(details[game.id]).sort(),
      detailFields.filter((field) => field in game).sort(),
    );
    assert.equal(toGameSummary(summary).id, game.id);
    assert.equal(hasDetails(summary), false);
    assert.equal(hasDetails(game), true);
  }
});

test('summaries keep the fields the cards, filters and search use', () => {
  const [summary] = splitGameRecords(games).summaries;
  for (const field of [
    'title',
    'edition',
    'category',
    'mechanics',
    'gameTypes',
    'cover',
    'coverVariants',
    'coverAlt',
    'hero',
    'expansions',
    'playersMin',
    'playersMax',
    'minutes',
    'minMinutes',
    'maxMinutes',
    'bggRating',
    'upcoming',
    'catalogMetadata',
  ])
    assert.ok(field in summary || !(field in games[0]), field);
});

test('invalid summaries are rejected', () => {
  const [summary] = splitGameRecords(games).summaries;
  assert.throws(() => toGameSummary({ ...summary, playerInteraction: 9 }));
  assert.throws(() => toGameSummary({ ...summary, descriptionStatus: 'x' }));
  assert.throws(() => toGameSummary({ ...summary, minutes: 0 }));
  assert.throws(() =>
    toGameSummary({ ...summary, bggMetadata: { fields: ['description'] } }),
  );
  assert.throws(() =>
    toGameSummary({ ...summary, bggMetadata: { fields: [] } }),
  );
  assert.deepEqual(
    toGameSummary({ ...summary, bggMetadata: { fields: ['weight'] } })
      .bggMetadata,
    { fields: ['weight'] },
  );
  assert.throws(() =>
    toGameSummary({ ...summary, minMinutes: 90, maxMinutes: 30 }),
  );
});
