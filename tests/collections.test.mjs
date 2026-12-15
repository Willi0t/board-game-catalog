import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseFragment,
  shareFragment,
  resolveCollection,
} from '../src/utils/collections.ts';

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

import { prepareOwnedCollection } from '../src/utils/ownedGames.ts';
import games from '../src/games.json' with { type: 'json' };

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
