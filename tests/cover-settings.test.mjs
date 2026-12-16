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
  coverSettingsKey,
  coverStorageKey,
  parseCoverSettings,
  readCoverSettings,
  resolveCoverSlots,
  saveCoverSettings,
  withCoverQr,
  withCoverSlot,
  withCoverText,
} = await load('src/utils/coverSettings.ts');

function memoryStorage() {
  const items = new Map();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key),
  };
}

const games = Array.from({ length: 16 }, (_, index) => ({
  id: `game-${index}`,
  cover: `/covers/${index}.webp`,
  ...(index % 2 === 0 && { hero: `/heroes/${index}.webp` }),
}));

test('settings are kept per collection, and shared links keep none', () => {
  assert.equal(coverSettingsKey(''), 'default');
  assert.equal(coverSettingsKey('1-2-3'), '1-2-3');
  assert.equal(coverSettingsKey('shared'), null);
});

test('settings are saved and read back for each collection', () => {
  globalThis.localStorage = memoryStorage();
  const owner = { title: 'Min hylla', slots: [null, { gameId: 'game-3' }] };
  const saved = { backBody: 'Ett.\n\nTvå.', nameLine: 'Kalle · 2026' };
  assert.equal(saveCoverSettings('default', owner), true);
  assert.equal(saveCoverSettings('abc', saved), true);
  assert.deepEqual(readCoverSettings('default'), owner);
  assert.deepEqual(readCoverSettings('abc'), saved);
  assert.deepEqual(readCoverSettings('other'), {});
  // Back to the defaults: nothing is kept for the collection.
  assert.equal(saveCoverSettings('abc', {}), true);
  assert.deepEqual(
    Object.keys(JSON.parse(localStorage.getItem(coverStorageKey))),
    ['default'],
  );
});

test('unreadable or blocked storage is reported, not thrown', () => {
  globalThis.localStorage = memoryStorage();
  localStorage.setItem(coverStorageKey, '{not json');
  assert.equal(readCoverSettings('default'), undefined);
  globalThis.localStorage = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
  };
  assert.equal(readCoverSettings('default'), undefined);
  assert.equal(saveCoverSettings('default', { title: 'x' }), false);
});

test('only well-formed settings are read', () => {
  assert.deepEqual(
    parseCoverSettings({
      title: 'Titel',
      subtitle: 3,
      slots: [{ gameId: 'a', image: 'poster' }, 'b', { image: 'cover' }],
      unknown: true,
    }),
    { title: 'Titel', slots: [{ gameId: 'a' }, null, { image: 'cover' }] },
  );
  assert.deepEqual(parseCoverSettings([]), {});
  assert.deepEqual(parseCoverSettings({ slots: [null, {}] }), {});
});

test('texts equal to the default are not stored', () => {
  const changed = withCoverText({}, 'title', 'Egen', 'Spelhyllan');
  assert.deepEqual(changed, { title: 'Egen' });
  assert.deepEqual(
    withCoverText(changed, 'title', 'Spelhyllan', 'Spelhyllan'),
    {},
  );
  // An emptied text is a choice too.
  assert.deepEqual(withCoverText({}, 'subtitle', '', 'X'), { subtitle: '' });
});

test('a slot can be set and returned to its default', () => {
  const one = withCoverSlot({}, 2, { gameId: 'game-9' });
  assert.deepEqual(one, { slots: [null, null, { gameId: 'game-9' }] });
  const two = withCoverSlot(one, 0, { image: 'cover' });
  assert.deepEqual(two.slots, [{ image: 'cover' }, null, { gameId: 'game-9' }]);
  assert.deepEqual(withCoverSlot(withCoverSlot(two, 2, null), 0, null), {});
});

test('chosen games and images are applied to the default slots', () => {
  const { slots, missing } = resolveCoverSlots(games, {
    slots: [{ gameId: 'game-15' }, { image: 'cover' }, { image: 'cover' }],
  });
  assert.deepEqual(missing, []);
  assert.equal(slots[0].game.id, 'game-15');
  assert.equal(slots[0].custom, true);
  // game-1 has no banner, so choosing its cover changes nothing.
  assert.deepEqual([slots[1].image, slots[1].custom], ['cover', false]);
  assert.deepEqual([slots[2].image, slots[2].custom], ['cover', true]);
  assert.deepEqual([slots[4].game.id, slots[4].image], ['game-4', 'banner']);
});

test('a chosen game missing from the selection falls back to the default', () => {
  const { slots, missing } = resolveCoverSlots(games.slice(0, 5), {
    slots: [{ gameId: 'game-15' }, null, null, { gameId: 'game-1' }],
  });
  assert.deepEqual(missing, [0]);
  assert.equal(slots[0].game.id, 'game-0');
  assert.equal(slots[0].custom, false);
  assert.equal(slots[3].game.id, 'game-1');
});

test('the QR code is shown unless it was turned off', () => {
  const off = withCoverQr({ qrLabel: 'Skanna' }, false);
  assert.deepEqual(off, { qrLabel: 'Skanna', qr: false });
  assert.deepEqual(withCoverQr(off, true), { qrLabel: 'Skanna' });
  assert.deepEqual(
    parseCoverSettings({ qr: 'no', qrUrl: 'https://example.org/' }),
    { qrUrl: 'https://example.org/' },
  );
  assert.deepEqual(parseCoverSettings({ qr: false }), { qr: false });
});
