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
  bottomRowSlots,
  coverLinkText,
  coverNeighbours,
  coverOwnerName,
  coverParagraphs,
  coverSlotCount,
  coverSlots,
  defaultCoverGames,
  defaultCoverSlots,
  parseCoverUrl,
} = await load('src/utils/printCover.ts');

const games = (count) =>
  Array.from({ length: count }, (_, index) => ({ id: `game-${index}` }));

function assertNoTouchingDuplicates(chosen) {
  for (let slot = 0; slot < coverSlotCount; slot++)
    for (const other of coverNeighbours(slot))
      assert.notEqual(
        chosen[slot].id,
        chosen[other].id,
        `slots ${slot} and ${other} touch and show ${chosen[slot].id}`,
      );
}

test('the cover has rows of 4, 3, 3 and 4 hexagons', () => {
  assert.equal(coverSlots.length, coverSlotCount);
  assert.deepEqual(
    [0, 1, 2, 3].map((row) => coverSlots.filter((s) => s.row === row).length),
    [4, 3, 3, 4],
  );
  assert.deepEqual(
    bottomRowSlots.map((slot) => coverSlots[slot].row),
    [3, 3, 3, 3],
  );
});

test('hexagons touch their neighbours in the same and the next row', () => {
  for (let slot = 0; slot < coverSlotCount; slot++)
    for (const other of coverNeighbours(slot))
      assert.ok(coverNeighbours(other).includes(slot));
  // In a row of four, inner hexagons touch two in their row and two below.
  assert.deepEqual(
    [...coverNeighbours(1)].sort((a, b) => a - b),
    [0, 2, 4, 5],
  );
  // The two middle rows are apart, with the title between them.
  assert.ok(coverNeighbours(5).every((slot) => coverSlots[slot].row !== 2));
});

test('the default cover takes the first 14 games in order', () => {
  const selection = games(20);
  assert.deepEqual(defaultCoverGames(selection), selection.slice(0, 14));
  assert.deepEqual(defaultCoverGames(games(14)), games(14));
});

test('a smaller selection is repeated without touching duplicates', () => {
  for (let count = 3; count < coverSlotCount; count++) {
    const selection = games(count);
    const chosen = defaultCoverGames(selection);
    assert.equal(chosen.length, coverSlotCount, `${count} games`);
    assertNoTouchingDuplicates(chosen);
    // Every game is on the cover, and no game is used much more than others.
    const uses = new Map();
    for (const game of chosen) uses.set(game.id, (uses.get(game.id) ?? 0) + 1);
    assert.equal(uses.size, count, `${count} games`);
    assert.ok(
      Math.max(...uses.values()) - Math.min(...uses.values()) <= 3,
      `${count} games: ${[...uses.values()]}`,
    );
  }
});

test('one or two games still fill the cover, and no games give no cover', () => {
  assert.deepEqual(
    defaultCoverGames(games(1)).map((game) => game.id),
    Array(14).fill('game-0'),
  );
  assert.equal(defaultCoverGames(games(2)).length, 14);
  assert.deepEqual(defaultCoverGames([]), []);
});

test('hexagons show the banner when a game has one, otherwise the cover', () => {
  const slots = defaultCoverSlots([
    { id: 'a', hero: '/a-hero.webp', cover: '/a.webp' },
    { id: 'b', cover: '/b.webp' },
    // Imported BGG games use their cover as the banner.
    { id: 'c', hero: '/c.jpg', cover: '/c.jpg', heroFromCover: true },
  ]);
  assert.deepEqual(
    slots.slice(0, 3).map(({ game, image }) => [game.id, image]),
    [
      ['a', 'banner'],
      ['b', 'cover'],
      ['c', 'cover'],
    ],
  );
});

test('the name line names the owner, the collection or the BGG user', () => {
  const owner = 'Williams samling';
  assert.equal(coverOwnerName(null, owner), owner);
  assert.equal(coverOwnerName({ name: 'Spelkväll' }, owner), 'Spelkväll');
  assert.equal(
    coverOwnerName(
      { name: 'Renamed import', bggOnly: false, bggUser: 'wsinclair' },
      owner,
    ),
    'wsinclair',
  );
  // Imports saved before the user name was kept were named after the user.
  assert.equal(
    coverOwnerName({ name: 'wsinclair', bggOnly: true }, owner),
    'wsinclair',
  );
});

test('only http and https addresses are used for the link', () => {
  assert.equal(
    parseCoverUrl(' https://example.org/a ')?.href,
    'https://example.org/a',
  );
  assert.ok(parseCoverUrl('http://localhost:5173/'));
  assert.equal(parseCoverUrl('javascript:alert(1)'), undefined);
  assert.equal(parseCoverUrl('example.org'), undefined);
  assert.equal(
    coverLinkText(new URL('https://example.org/#samling=x')),
    'example.org',
  );
  assert.equal(
    coverLinkText(new URL('https://example.org/catalog/?a=1')),
    'example.org/catalog',
  );
});

test('blank lines separate the paragraphs of the back cover', () => {
  assert.deepEqual(coverParagraphs('One\ntwo\n\n  \nThree\n\n'), [
    'One\ntwo',
    'Three',
  ]);
});
