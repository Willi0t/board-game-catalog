import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';

// Bundle the module, since its own imports omit the .ts extension.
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
  catalogSelectionKey,
  chosenGames,
  readExcludedGames,
  saveExcludedGames,
  withGamesChosen,
  withOnlyGamesChosen,
} = await load('src/utils/catalogSelection.ts');

function memoryStorage() {
  const items = new Map();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key),
  };
}

const ids = (games) => games.map((game) => game.id);
const games = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }));

test('every game is chosen by default', () => {
  globalThis.localStorage = memoryStorage();
  const excluded = readExcludedGames('default');
  assert.deepEqual(excluded, []);
  assert.deepEqual(ids(chosenGames(games, excluded)), ids(games));
});

test('deselected games are saved per collection', () => {
  globalThis.localStorage = memoryStorage();
  const owner = withGamesChosen(games, [], ['b', 'd'], false);
  const saved = withGamesChosen(games, [], ['a'], false);
  assert.equal(saveExcludedGames('default', owner), true);
  assert.equal(saveExcludedGames('1-2-3', saved), true);
  assert.deepEqual(readExcludedGames('default'), ['b', 'd']);
  assert.deepEqual(readExcludedGames('1-2-3'), ['a']);
  assert.deepEqual(readExcludedGames('other'), []);
  assert.deepEqual(ids(chosenGames(games, readExcludedGames('default'))), [
    'a',
    'c',
    'e',
  ]);
  // Choosing every game again forgets the collection.
  assert.equal(
    saveExcludedGames('1-2-3', withGamesChosen(games, saved, ['a'], true)),
    true,
  );
  assert.deepEqual(
    Object.keys(JSON.parse(localStorage.getItem(catalogSelectionKey))),
    ['default'],
  );
});

test('games added to a collection later are chosen', () => {
  globalThis.localStorage = memoryStorage();
  saveExcludedGames('default', ['b']);
  const grown = [...games, { id: 'f' }, { id: 'g' }];
  assert.deepEqual(ids(chosenGames(grown, readExcludedGames('default'))), [
    'a',
    'c',
    'd',
    'e',
    'f',
    'g',
  ]);
});

test('games no longer in the collection are ignored and dropped', () => {
  globalThis.localStorage = memoryStorage();
  saveExcludedGames('default', ['b', 'gone']);
  const excluded = readExcludedGames('default');
  assert.deepEqual(ids(chosenGames(games, excluded)), ['a', 'c', 'd', 'e']);
  // The next change keeps only games of the collection.
  assert.deepEqual(withGamesChosen(games, excluded, ['c'], false), ['b', 'c']);
});

test('the current view can be chosen at once', () => {
  // The view may hold games from outside the collection, which are not kept.
  const excluded = withOnlyGamesChosen(games, ['c', 'a', 'x']);
  assert.deepEqual(excluded, ['b', 'd', 'e']);
  assert.deepEqual(ids(chosenGames(games, excluded)), ['a', 'c']);
});

test('choosing all or none applies to the games shown by a search', () => {
  const none = withGamesChosen(games, ['e'], ['a', 'b'], false);
  assert.deepEqual(none, ['a', 'b', 'e']);
  assert.deepEqual(withGamesChosen(games, none, ['b', 'e'], true), ['a']);
});

test('unreadable or blocked storage is reported, not thrown', () => {
  globalThis.localStorage = memoryStorage();
  localStorage.setItem(catalogSelectionKey, '{not json');
  assert.equal(readExcludedGames('default'), undefined);
  localStorage.setItem(catalogSelectionKey, '{"default":["a",3,""]}');
  assert.deepEqual(readExcludedGames('default'), ['a']);
  globalThis.localStorage = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
  };
  assert.equal(readExcludedGames('default'), undefined);
  assert.equal(saveExcludedGames('default', ['a']), false);
});
